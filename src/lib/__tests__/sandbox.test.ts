import { afterEach, beforeEach, expect, it } from 'vitest';
import * as schema from '../../../db/schema';
import { scopedDatabase } from '../databaseScope';
import { moduleEvaluationQuestions } from '../moduleEvaluation';
import { standardQuestions } from '../questionnaires';
import { reflectionQuestions } from '../reflectionQuestionnaire';
import { sandboxAnswers } from '../sandboxAnswers';
import { sandboxStudents, seedSandbox } from '../sandbox';
import { loadDashboard } from '../projectData';
import { dashboardCard } from '../dashboardCards';
import { validateSurveyAnswers } from '../surveyCollections';
import { testDatabase } from './testDatabase';

let main: Awaited<ReturnType<typeof testDatabase>>;
let sandbox: Awaited<ReturnType<typeof testDatabase>>;
beforeEach(async () => {
    [main, sandbox] = await Promise.all([testDatabase(), testDatabase()]);
});
afterEach(async () => {
    await Promise.all([main.close(), sandbox.close()]);
});

it('sends only the scoped request to the sandbox, even when requests overlap', async () => {
    const { db, run } = scopedDatabase(main.db);
    const names = () =>
        db.query.degrees.findMany().then((rows) => rows.map((r) => r.name));
    const [inSandbox, outside] = await Promise.all([
        run(sandbox.db, async () => {
            await db.insert(schema.degrees).values({ name: 'Proba' });
            // Yield so the other request runs between these statements.
            await new Promise((resolve) => setTimeout(resolve, 10));
            return db.transaction(async (tx) =>
                (await tx.query.degrees.findMany()).map((r) => r.name),
            );
        }),
        (async () => {
            await db.insert(schema.degrees).values({ name: 'Benetakoa' });
            return names();
        })(),
    ]);
    expect(inSandbox).toEqual(['Proba']);
    expect(outside).toEqual(['Benetakoa']);
    expect(await names()).toEqual(['Benetakoa']);
});

it('simulates answers that pass validation for every default questionnaire', () => {
    const peers = [1, 2, 3, 4, 5, 6];
    for (const questions of [
        standardQuestions(),
        moduleEvaluationQuestions(),
        reflectionQuestions(),
    ])
        for (const self of peers) {
            const answers = sandboxAnswers(questions, self, peers);
            expect(() =>
                validateSurveyAnswers(questions, answers, self, peers),
            ).not.toThrow();
            // The same student answers the same way after a reset.
            expect(sandboxAnswers(questions, self, peers)).toEqual(answers);
        }
    // A one-person team has no teammates to rate or describe.
    const alone = sandboxAnswers(moduleEvaluationQuestions(), 1, [1]);
    expect(alone.overall_peers).toEqual({});
    expect(alone.overall_peers_note).toEqual({});
});

it('seeds one project per dashboard status, each opening its own view', async () => {
    const [teacher] = await sandbox.db
        .insert(schema.users)
        .values({ username: 'irakaslea', hashedPassword: 'x', role: 'master' })
        .returning();
    await seedSandbox(sandbox.db, teacher.id);
    const cards = (await loadDashboard(sandbox.db)).map(dashboardCard);
    const byName = Object.fromEntries(cards.map((card) => [card.name, card]));
    expect(
        Object.fromEntries(cards.map((card) => [card.name, card.stage])),
    ).toEqual({
        'Film laburra': 'grouping',
        Podcasta: 'grouping',
        Bideoklipa: 'grouped',
        Iragarkia: 'evaluating',
        'Dokumental laburra': 'evaluated',
        'Irrati-saioa': 'archived',
    });
    expect(byName['Film laburra']).toMatchObject({
        view: 'active',
        href: `/admin/monitor/${byName['Film laburra'].id}`,
        completedStudents: 8,
        totalStudents: sandboxStudents.length,
    });
    // Only a fully answered survey offers to form the teams.
    expect(byName['Film laburra'].surveyComplete).toBe(false);
    expect(byName.Podcasta.surveyComplete).toBe(true);
    expect(byName.Bideoklipa.href).toBe(`/admin/teams/${byName.Bideoklipa.id}`);
    expect(byName.Iragarkia).toMatchObject({
        view: 'evaluation',
        completedStudents: 7,
    });
    // Both evaluations open the survey page; it shows progress or results.
    for (const name of ['Iragarkia', 'Dokumental laburra'])
        expect(byName[name].href).toBe(
            `/admin/surveys/${byName[name].active!.survey.id}`,
        );
    expect(byName['Irrati-saioa'].view).toBe('archived');
    // Nothing reached the main database.
    expect(await main.db.query.projects.findMany()).toEqual([]);
});
