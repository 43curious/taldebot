import { afterEach, beforeEach, expect, it } from 'vitest';
import { testDatabase } from './testDatabase';
import * as schema from '../../../db/schema';
import { initialModuleAssessments } from '../evaluationPreparation';
import type { AssessmentValues } from '../trackingTypes';
import type { Skills } from '../skills';

let fixture: Awaited<ReturnType<typeof testDatabase>>;
beforeEach(async () => {
    fixture = await testDatabase();
});
afterEach(async () => {
    await fixture.close();
});
const partial = (camera: number): AssessmentValues => ({
    skillsNarrative: {},
    skillsTechnical: { camera },
    skillsManagement: {},
    skillsSoft: {},
});

it('selects the earliest project preparation, excluding other modules, later updates, future records and withdrawn data', async () => {
    const { db } = fixture;
    const [project, other] = await db
        .insert(schema.projects)
        .values([
            { name: 'Modulua', projectType: 'balanced' },
            { name: 'Bestea', projectType: 'balanced' },
        ])
        .returning();
    const people = await db
        .insert(schema.studentRecords)
        .values(
            Array.from({ length: 6 }, (_, index) => ({
                name: `Ikaslea ${index}`,
            })),
        )
        .returning();
    const row = (index: number) => ({
        studentId: people[index].id,
        projectId: project.id,
        academicPeriod: '2026-2027',
        source: 'project-survey' as const,
        submittedAt: '2026-09-01T10:00:00Z',
        data: partial(4),
    });
    await db.insert(schema.assessments).values([
        row(0),
        {
            ...row(0),
            submittedAt: '2026-10-01T10:00:00Z',
            data: partial(8),
        },
        {
            ...row(0),
            submittedAt: '2026-09-02T10:00:00Z',
            source: 'independent-update',
            data: partial(10),
        },
        { ...row(1), projectId: other.id },
        { ...row(2), source: 'demo' },
        { ...row(3), submittedAt: '2026-11-01 11:00:00' },
        { ...row(4), withdrawnAt: '2026-09-02T10:00:00Z' },
        { ...row(5), submittedAt: null },
    ]);
    const baselines = await initialModuleAssessments(
        db,
        project.id,
        people.map((p) => p.id),
        '2026-11-01T10:00:00Z',
    );
    expect([...baselines.keys()].sort()).toEqual([people[0].id, people[5].id]);
    expect(baselines.get(people[0].id)).toEqual({
        values: { technical_camera: 4 },
        submittedAt: '2026-09-01T10:00:00Z',
    });
    expect(baselines.get(people[5].id)?.submittedAt).toBeNull();
});

it('reads historical responses through exact project identity links without reviving withdrawn assessments', async () => {
    const { db } = fixture;
    const [project, other] = await db
        .insert(schema.projects)
        .values([
            { name: 'Modulua', projectType: 'balanced' },
            { name: 'Bestea', projectType: 'balanced' },
        ])
        .returning();
    const people = await db
        .insert(schema.studentRecords)
        .values([{ name: 'Ane' }, { name: 'Iker' }, { name: 'Leire' }])
        .returning();
    const participants = await db
        .insert(schema.students)
        .values(
            people.map((person, index) => ({
                id: 100 + index,
                projectId: index === 2 ? other.id : project.id,
                studentRecordId: person.id,
                name: person.name,
            })),
        )
        .returning();
    const data: Skills = {
        skillsNarrative: {
            creativity: 4,
            writing: 4,
            references: 4,
            communication: 4,
        },
        skillsTechnical: { camera: 6, sound: 4, editing: 4 },
        skillsManagement: { planning: 4, production: 4 },
        skillsSoft: {
            leadership: 4,
            listening: 7,
            proactivity: 4,
            teamwork: 4,
            motivation: 4,
            conflict: 4,
        },
    };
    const responses = await db
        .insert(schema.responses)
        .values(
            participants.map((person) => ({
                ...data,
                studentId: person.id,
                projectId: project.id,
                preferWith: [],
                preferAvoid: [],
                comfort: [],
                completedAt: '2026-09-01T10:00:00Z',
            })),
        )
        .returning();
    await db.insert(schema.assessments).values({
        studentId: people[1].id,
        projectId: project.id,
        source: 'legacy-survey',
        data,
        academicPeriod: '2026-2027',
        legacyResponseId: responses[1].id,
        withdrawnAt: '2026-10-01T10:00:00Z',
    });
    const baselines = await initialModuleAssessments(
        db,
        project.id,
        people.map((p) => p.id),
        '2026-11-01T10:00:00Z',
    );
    expect([...baselines.keys()]).toEqual([people[0].id]);
    expect(baselines.get(people[0].id)?.values).toMatchObject({
        technical_camera: 6,
        soft_listening: 7,
    });
});
