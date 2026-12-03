import { expect, it } from 'vitest';
import {
    assessments,
    projects,
    studentRecords,
    users,
} from '../../../db/schema';
import { teachingAccess } from '../access';
import { deleteProject } from '../projectLifecycle';
import { studentProjectAssessments } from '../studentAssessmentHistory';
import { emptyAssessment } from '../studentProfiles';
import { testDatabase } from './testDatabase';

it('selects one comparable assessment per project in project order, including deleted projects', async () => {
    const fixture = await testDatabase();
    const { db } = fixture;
    try {
        const [master, teacher] = await db
            .insert(users)
            .values([
                {
                    username: 'master',
                    hashedPassword: 'unused',
                    role: 'master',
                },
                {
                    username: 'teacher',
                    hashedPassword: 'unused',
                    role: 'admin',
                },
            ])
            .returning();
        const [student, peer] = await db
            .insert(studentRecords)
            .values([{ name: 'Ane', createdBy: teacher.id }, { name: 'Iker' }])
            .returning();
        const [newer, older] = await db
            .insert(projects)
            .values([
                {
                    name: 'Film',
                    projectType: 'balanced',
                    status: 'archived',
                    createdAt: '2026-04-01 10:00:00',
                },
                {
                    name: 'Film',
                    projectType: 'balanced',
                    createdAt: '2026-03-01T10:00:00Z',
                },
            ])
            .returning();
        const record = {
            studentId: student.id,
            source: 'project-survey' as const,
            academicPeriod: '2025-2026',
            projectId: older.id,
        };
        const score = (creativity: number) => ({
            ...emptyAssessment(),
            skillsNarrative: { creativity },
        });
        await db.insert(assessments).values([
            {
                ...record,
                submittedAt: '2026-04-06T09:00:00Z',
                data: score(7),
                questionnaireVersion: 'questionnaire-1/v2',
            },
            { ...record, submittedAt: '2026-04-06 08:00:00', data: score(3) },
            {
                ...record,
                submittedAt: '2026-04-06T10:00:00Z',
                data: score(4),
                withdrawnAt: '2026-04-07T09:00:00Z',
            },
            {
                ...record,
                submittedAt: '2026-04-06T11:00:00Z',
                data: score(5),
                questionnaireVersion: 'unknown-version',
            },
            {
                ...record,
                submittedAt: '2026-04-05T09:00:00Z',
                projectId: newer.id,
                data: score(9),
            },
            {
                ...record,
                submittedAt: '2026-04-09T09:00:00Z',
                projectId: null,
                projectName: 'Film',
                source: 'independent-update',
                data: score(1),
            },
        ]);
        await deleteProject(db, await teachingAccess(db, master), older.id);
        const access = await teachingAccess(db, teacher);
        const history = await studentProjectAssessments(db, access, student.id);
        expect(history).toEqual([
            {
                id: older.id,
                name: 'Film',
                createdAt: older.createdAt,
                values: score(7),
            },
            {
                id: newer.id,
                name: 'Film',
                createdAt: newer.createdAt,
                values: score(9),
            },
        ]);
        await expect(
            studentProjectAssessments(db, access, peer.id),
        ).rejects.toMatchObject({ status: 403 });
    } finally {
        await fixture.close();
    }
});
