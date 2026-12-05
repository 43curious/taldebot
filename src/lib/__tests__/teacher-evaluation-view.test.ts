import { afterEach, beforeEach, expect, it } from 'vitest';
import * as schema from '../../../db/schema';
import { signedInTeacher } from '../access';
import { standardQuestions } from '../questionnaires';
import { seedSandbox } from '../sandbox';
import {
    isRelationshipQuestion,
    teacherVisibleQuestions,
} from '../studentPrivacy';
import { studentSkillProgress } from '../studentSkillProgress';
import { loadSurveyCards } from '../surveyIndex';
import { testDatabase } from './testDatabase';

// The sandbox seed is a whole project: team survey, teams and evaluation.
let s: Awaited<ReturnType<typeof testDatabase>>;
let access: NonNullable<Awaited<ReturnType<typeof signedInTeacher>>>['access'];
beforeEach(async () => {
    s = await testDatabase();
    const [teacher] = await s.db
        .insert(schema.users)
        .values({ username: 'irakaslea', hashedPassword: 'x', role: 'master' })
        .returning();
    await seedSandbox(s.db, teacher.id);
    access = (await signedInTeacher(s.db, teacher.id))!.access;
});
afterEach(() => s.close());

it('keeps students’ relationship answers out of what teachers read', () => {
    const questions = standardQuestions();
    expect(questions.some(isRelationshipQuestion)).toBe(true);
    const visible = teacherVisibleQuestions(questions);
    expect(visible.some(isRelationshipQuestion)).toBe(false);
    expect(visible.filter((q) => q.type === 'skill')).toHaveLength(
        questions.filter((q) => q.type === 'skill').length,
    );
});

it('lists the evaluation for review but not the project’s team survey', async () => {
    const cards = await loadSurveyCards(s.db, access, { all: true });
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.every((card) => card.kind === 'reflection')).toBe(true);
});

it('compares each skill from the team survey with the evaluation', async () => {
    const student = await s.db.query.studentRecords.findFirst();
    const evaluation = (
        await studentSkillProgress(s.db, access, student!.id)
    ).find((row) => row.name === 'Dokumental laburra')!;
    expect(evaluation).toBeDefined();
    expect(evaluation.skills).toHaveLength(15);
    for (const skill of evaluation.skills) {
        expect(skill.initial).not.toBeNull();
        expect(skill.final).not.toBeNull();
        expect(skill.change).toBe(skill.final! - skill.initial!);
    }
});
