import { expect, it } from 'vitest';
import {
    projects,
    students,
    responses,
    studentRecords,
    questionnaires,
    questionnaireVersions,
    surveyCollections,
    surveyParticipants,
    surveyResponses,
    confirmedAssignments,
    teams,
} from '../../../db/schema';
import { eq } from 'drizzle-orm';
import { loadDashboard, loadSurveyProgress, teamMembers } from '../projectData';
import { testDatabase } from './testDatabase';

it('counts each active survey audience and its answers independently, including unanswered surveys', async () => {
    const f = await testDatabase();
    try {
        const people = await f.db
            .insert(studentRecords)
            .values([{ name: 'Ane' }, { name: 'Iker' }, { name: 'Leire' }])
            .returning();
        const [definition] = await f.db
            .insert(questionnaires)
            .values({ name: 'Evaluation', createdAt: '2026-11-15' })
            .returning();
        const [version] = await f.db
            .insert(questionnaireVersions)
            .values({
                questionnaireId: definition.id,
                version: 1,
                questions: [],
                createdAt: '2026-11-15',
            })
            .returning();
        const surveys = await f.db
            .insert(surveyCollections)
            .values(
                ['First', 'Second'].map((name) => ({
                    name,
                    versionId: version.id,
                    className: 'Class',
                    collectionYear: 2,
                    groupIds: [],
                    academicPeriod: '2026-2027',
                    launchedAt: '2026-11-15',
                })),
            )
            .returning();
        const snapshot = {
            className: 'Class',
            year: 2,
            division: null,
            groupIds: [],
            groupNames: [],
        };
        await f.db
            .insert(surveyParticipants)
            .values([
                ...people.map((p) => ({
                    surveyId: surveys[0].id,
                    studentId: p.id,
                    studentName: p.name,
                    snapshot,
                    addedAt: '2026-11-15',
                })),
                {
                    surveyId: surveys[1].id,
                    studentId: people[0].id,
                    studentName: people[0].name,
                    snapshot,
                    addedAt: '2026-11-15',
                },
            ]);
        await f.db
            .insert(surveyResponses)
            .values(
                people
                    .slice(0, 2)
                    .map((p) => ({
                        surveyId: surveys[0].id,
                        studentId: p.id,
                        versionId: version.id,
                        answers: {},
                        submittedAt: '2026-11-15',
                    })),
            );
        const progress = await loadSurveyProgress(
            f.db,
            surveys.map((s) => s.id),
        );
        expect(progress.get(surveys[0].id)).toMatchObject({
            total: 3,
            completed: 2,
        });
        expect(progress.get(surveys[1].id)).toMatchObject({
            total: 1,
            completed: 0,
        });

        const [project] = await f.db
            .insert(projects)
            .values({
                name: 'Film',
                projectType: 'balanced',
                surveySettings: { activeSurveyId: surveys[0].id },
            })
            .returning();
        await f.db
            .update(surveyCollections)
            .set({
                projectId: project.id,
                originProjectId: project.id,
                kind: 'reflection',
            })
            .where(eq(surveyCollections.id, surveys[0].id));
        await f.db
            .insert(teams)
            .values({
                projectId: project.id,
                teamNumber: 1,
                memberIds: [],
                justification: '',
            });
        await f.db.insert(confirmedAssignments).values({
            projectId: project.id,
            originProjectId: project.id,
            projectName: project.name,
            revision: 1,
            algorithmVersion: 'v2',
            allocation: [],
            confirmedAt: '2026-11-15',
        });
        f.clearQueryCount();
        const [card] = await loadDashboard(f.db);
        expect(f.queryCount()).toBe(2);
        expect(card).toMatchObject({
            hasAssignment: true,
            hasSavedTeams: true,
            active: {
                survey: {
                    id: surveys[0].id,
                    kind: 'reflection',
                    closedAt: null,
                },
                total: 3,
                completed: 2,
            },
        });
    } finally {
        await f.close();
    }
});

it('loads dashboard statistics in two queries, including empty projects and nullable absence flags', async () => {
    const fixture = await testDatabase();
    try {
        await fixture.db.insert(projects).values(
            Array.from({ length: 20 }, (_, index) => ({
                name: `Project ${index}`,
                projectType: 'balanced' as const,
            })),
        );
        await fixture.db.insert(students).values([
            {
                projectId: 1,
                name: 'Complete',
                hasCompleted: true,
                isExcluded: null,
            },
            { projectId: 1, name: 'Pending', hasCompleted: false },
            {
                projectId: 1,
                name: 'Absent',
                hasCompleted: true,
                isExcluded: true,
            },
        ]);
        fixture.clearQueryCount();
        const result = await loadDashboard(fixture.db);
        expect(fixture.queryCount()).toBe(2);
        expect(result.find((project) => project.id === 1)).toMatchObject({
            totalStudents: 2,
            completedStudents: 1,
            percentage: 50,
        });
        expect(result.find((project) => project.id === 2)).toMatchObject({
            totalStudents: 0,
            completedStudents: 0,
            percentage: 0,
        });
        const members = teamMembers(
            await fixture.db.select().from(students),
            [],
        );
        expect(members.get(1)?.topSkills).toEqual([]);
    } finally {
        await fixture.close();
    }
});

it('keeps the original first-response policy for legacy duplicates in team summaries', async () => {
    const fixture = await testDatabase();
    try {
        await fixture.db
            .insert(projects)
            .values({ name: 'Film', projectType: 'balanced' });
        await fixture.db.insert(students).values({ projectId: 1, name: 'Ane' });
        const response = {
            projectId: 1,
            studentId: 1,
            skillsNarrative: {
                creativity: 5,
                writing: 5,
                references: 5,
                communication: 5,
            },
            skillsTechnical: { camera: 9, sound: 5, editing: 5 },
            skillsManagement: { planning: 5, production: 5 },
            skillsSoft: {
                leadership: 5,
                listening: 5,
                proactivity: 5,
                teamwork: 5,
                motivation: 5,
                conflict: 5,
            },
            comfort: [],
            preferWith: [],
            preferAvoid: [],
        };
        await fixture.db
            .insert(responses)
            .values([
                response,
                {
                    ...response,
                    skillsTechnical: {
                        ...response.skillsTechnical,
                        camera: 10,
                    },
                },
            ]);
        const members = teamMembers(
            await fixture.db.select().from(students),
            await fixture.db.select().from(responses),
        );
        expect(
            members
                .get(1)
                ?.topSkills.find((skill) => skill.name === 'technical_camera')
                ?.val,
        ).toBe(9);
    } finally {
        await fixture.close();
    }
});
