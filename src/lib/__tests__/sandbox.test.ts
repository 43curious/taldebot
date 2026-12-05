import { afterEach, beforeEach, expect, it } from 'vitest';
import * as schema from '../../../db/schema';
import { scopedDatabase } from '../databaseScope';
import { moduleEvaluationQuestions } from '../moduleEvaluation';
import { standardQuestions } from '../questionnaires';
import { reflectionQuestions } from '../reflectionQuestionnaire';
import { sandboxAnswers } from '../sandboxAnswers';
import { sandboxStudents, seedSandbox } from '../sandbox';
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

it('seeds a class and a project finished from team survey to evaluation', async () => {
    const [teacher] = await sandbox.db
        .insert(schema.users)
        .values({ username: 'irakaslea', hashedPassword: 'x', role: 'master' })
        .returning();
    await seedSandbox(sandbox.db, teacher.id);
    const [project] = await sandbox.db.query.projects.findMany();
    const surveys = await sandbox.db.query.surveyCollections.findMany();
    expect(project.name).toBe('Dokumental laburra');
    expect(surveys.map((survey) => survey.kind)).toEqual([
        'preparation',
        'reflection',
    ]);
    // Every student answered both the team survey and the evaluation.
    for (const survey of surveys)
        expect(
            await sandbox.db.query.surveyResponses.findMany({
                where: (row, { eq }) => eq(row.surveyId, survey.id),
            }),
        ).toHaveLength(sandboxStudents.length);
    expect(await sandbox.db.query.confirmedAssignments.findMany()).toHaveLength(
        1,
    );
    expect(project.surveySettings?.activeSurveyId).toBe(surveys[1].id);
    // Nothing reached the main database.
    expect(await main.db.query.projects.findMany()).toEqual([]);
});
