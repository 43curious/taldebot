import { afterEach, beforeEach, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import Papa from 'papaparse';
import * as schema from '../../../db/schema';
import { testDatabase } from './testDatabase';
import { teachingAccess } from '../access';
import { createProject } from '../projectOperations';
import {
    createManualDraft,
    generateDraft,
    confirmDraft,
    confirmedPairHistory,
} from '../formation';
import { projectSchema } from '../input';
import { standardQuestions } from '../questionnaires';
import {
    launchReflection,
    reviewReflection,
    reviewLegacyReflection,
    reflectionDistributions,
    studentReflections,
} from '../reflections';
import {
    reflectionQuestions,
    reflectionTeam,
} from '../reflectionQuestionnaire';
import {
    validateSurveyAnswers,
    requireSurvey,
    submitCollectionSurvey,
    addSurveyParticipants,
    closeSurvey,
    inviteSurvey,
    surveyRequestContext,
    launchSurvey,
    saveQuestionnaire,
    projectCodePreview,
} from '../surveyCollections';
import { teacherSurveyContext, submitTeacherSurvey } from '../teacherSurvey';
import {
    archiveProject,
    restoreProject,
    deleteProject,
} from '../projectLifecycle';
import { surveyExportRows } from '../surveyExport';
import { reflectionSummary } from '../reflectionSummary';
import { defaultRubric } from '../reflectionRubric';
import {
    moduleEvaluationQuestions,
    moduleEvaluationSummary,
} from '../moduleEvaluation';
import {
    activateProjectEvaluation,
    saveProjectQuestions,
} from '../projectQuestionnaires';
import {
    codeCollectionContext,
    codeSurveyAudience,
} from '../surveyCollections';
import { createTeamEvaluation } from '../teamEvaluation';
import { loadProjectMonitor } from '../projectMonitor';
import { loadReflectionIndex } from '../reflectionIndex';

let f: Awaited<ReturnType<typeof testDatabase>>;
beforeEach(async () => {
    f = await testDatabase();
});
afterEach(async () => {
    await f.close();
});
async function setup() {
    const { db } = f;
    const [master, teacher, other] = await db
        .insert(schema.users)
        .values([
            { username: 'master', role: 'master', hashedPassword: 'unused' },
            {
                username: 'teacher',
                fullName: 'Irakaslea',
                role: 'admin',
                hashedPassword: 'unused',
            },
            { username: 'other', role: 'admin', hashedPassword: 'unused' },
        ])
        .returning();
    const [group] = await db
        .insert(schema.classes)
        .values({ name: '2. maila', year: 2 })
        .returning();
    const people = await db
        .insert(schema.studentRecords)
        .values(
            ['Ane', 'Iker', 'Leire', 'Miren', 'Jon', 'Maialen'].map((name) => ({
                name,
            })),
        )
        .returning();
    await db.insert(schema.enrollments).values(
        people.map((p) => ({
            studentId: p.id,
            classId: group.id,
            className: group.name,
            year: 2,
            academicPeriod: '2026-2027',
            source: 'test',
        })),
    );
    await db
        .insert(schema.teacherResponsibilities)
        .values({ userId: teacher.id, classId: group.id });
    const masterAccess = await teachingAccess(db, master);
    const project = await createProject(
        db,
        projectSchema.parse({
            name: 'Dokumentala',
            projectType: 'balanced',
            numTeams: 2,
            academicPeriod: '2026-2027',
            adminEmail: 'teacher@example.com',
            studentsJson: JSON.stringify(
                people.map((p) => ({ name: p.name, studentRecordId: p.id })),
            ),
        }),
        masterAccess,
    );
    const access = await teachingAccess(db, teacher);
    const allocation = [
        {
            teamNumber: 1,
            studentIds: people.slice(0, 3).map((p) => p.id),
            justification: '',
        },
        {
            teamNumber: 2,
            studentIds: people.slice(3).map((p) => p.id),
            justification: '',
        },
    ];
    const draft = await createManualDraft(
        db,
        access,
        project.id,
        'v2',
        2,
        allocation,
    );
    const confirm = () => confirmDraft(db, access, project.id, draft.id);
    return {
        db,
        master,
        teacher,
        other,
        masterAccess,
        access,
        group,
        people,
        project,
        draft,
        confirm,
        allocation,
    };
}
const answers = (extra: Record<string, unknown> = {}) => ({
    self_responsibility: null,
    self_contribution: null,
    self_listening: null,
    self_initiative: null,
    peer_responsibility: {},
    peer_contribution: {},
    peer_listening: {},
    peer_initiative: {},
    team_overall: 5,
    team_workload: 2,
    team_communication: 'cannot_assess',
    team_decisions: 'did_not_participate',
    team_participation: null,
    activity_collaboration: {},
    team_mismatch: null,
    team_mismatch_note: '',
    team_learning: '',
    team_contribution: '',
    teacher_conversation: null,
    ...extra,
});

it('opens an evaluation directly for the teacher’s exact teams and restricts peer answers to those teams', async () => {
    const s = await setup();
    const [ane, iker, leire, miren, jon] = s.people;
    const members = [
        { studentId: ane.id, teamNumber: 2 },
        { studentId: iker.id, teamNumber: 2 },
        { studentId: leire.id, teamNumber: 2 },
        { studentId: miren.id, teamNumber: 9 },
        { studentId: jon.id, teamNumber: 9 },
    ];
    const input = {
        classId: s.group.id,
        name: 'Egindako taldeak',
        launchKey: randomUUID(),
        members,
    };
    const id = await createTeamEvaluation(s.db, s.access, input);
    await expect(
        createTeamEvaluation(s.db, s.access, {
            ...input,
            members: [...members].reverse(),
        }),
    ).resolves.toBe(id);
    await expect(
        createTeamEvaluation(s.db, s.access, {
            ...input,
            members: members.slice(0, -1),
        }),
    ).rejects.toMatchObject({ status: 409 });

    const { survey, version, audience } = await requireSurvey(
        s.db,
        s.access,
        id,
    );
    expect(await s.db.query.surveyCollections.findMany()).toHaveLength(1);
    expect(survey.kind).toBe('reflection');
    expect(version.questions.map((question) => question.type)).toEqual([
        'self-score',
        'peer-score',
        'self-comment',
        'peer-comment',
    ]);
    expect(
        audience.map((person) => person.studentId).sort((a, b) => a - b),
    ).toEqual(members.map(({ studentId }) => studentId));
    const project = await s.db.query.projects.findFirst({
        where: eq(schema.projects.id, survey.projectId!),
    });
    const assignment = await s.db.query.confirmedAssignments.findFirst({
        where: eq(schema.confirmedAssignments.id, survey.assignmentId!),
    });
    expect(assignment).toMatchObject({
        draftId: null,
        inputSnapshot: null,
        confirmedBy: s.teacher.id,
        allocation: [
            { teamNumber: 2, studentIds: [ane.id, iker.id, leire.id] },
            { teamNumber: 9, studentIds: [jon.id, miren.id] },
        ],
    });
    expect(project?.surveySettings).toEqual({
        evaluationOnly: { classId: s.group.id },
        activeSurveyId: id,
    });
    const target = {
        accessCode: project!.accessCode!,
        surveyId: id,
        studentId: ane.id,
    };
    expect((await codeSurveyAudience(s.db, target.accessCode)).survey.id).toBe(
        id,
    );
    await expect(
        submitCollectionSurvey(
            s.db,
            target,
            { overall_self: 8, overall_peers: { [miren.id]: 7 } },
            true,
        ),
    ).rejects.toThrow();
    await submitCollectionSurvey(
        s.db,
        target,
        { overall_self: 8, overall_peers: { [iker.id]: 7 } },
        true,
    );
    // Unanswered comments are stored empty, like other optional text.
    expect((await s.db.query.surveyResponses.findFirst())?.answers).toEqual({
        overall_self: 8,
        overall_peers: { [iker.id]: 7 },
        overall_self_note: '',
        overall_peers_note: {},
    });
    const current = await teachingAccess(s.db, s.teacher);
    expect(await loadProjectMonitor(s.db, current, project!.id)).toMatchObject({
        project: {
            confirmed: true,
            surveySettings: { activeSurveyId: id },
        },
        allStudents: [],
        responseEntries: [],
    });
    await expect(
        generateDraft(s.db, current, project!.id, 'v2'),
    ).rejects.toMatchObject({
        status: 409,
    });
    await expect(
        saveProjectQuestions(s.db, s.access, {
            projectId: project!.id,
            phase: 'preparation',
            questions: [standardQuestions()[0]],
        }),
    ).rejects.toMatchObject({ status: 409 });
    const index = await loadReflectionIndex(s.db, current, s.group.id);
    expect(index.ready).toEqual([]);
    expect(index.collections).toMatchObject([
        { id, revision: 1, total: members.length, completed: 1 },
    ]);
    await closeSurvey(s.db, current, id);
    expect(
        (await loadReflectionIndex(s.db, current, s.group.id)).ready,
    ).toMatchObject([{ id: project!.id, assignmentId: assignment!.id }]);
});

it('rejects duplicate or out-of-class assignments and refreshes the teacher’s class grants before launch', async () => {
    const s = await setup();
    const [ane, iker] = s.people;
    await s.db
        .update(schema.enrollments)
        .set({ endedAt: '2026-12-01T10:00:00Z' })
        .where(eq(schema.enrollments.studentId, iker.id));
    const member = { studentId: ane.id, teamNumber: 1 };
    const input = {
        classId: s.group.id,
        name: 'Ebaluazioa',
        launchKey: randomUUID(),
        members: [member],
    };
    await expect(
        createTeamEvaluation(s.db, s.access, {
            ...input,
            members: [member, { ...member, teamNumber: 2 }],
        }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
        createTeamEvaluation(s.db, s.masterAccess, {
            ...input,
            members: [member, { studentId: iker.id, teamNumber: 2 }],
        }),
    ).rejects.toMatchObject({ status: 409 });
    await s.db
        .delete(schema.teacherResponsibilities)
        .where(eq(schema.teacherResponsibilities.userId, s.teacher.id));
    await expect(
        createTeamEvaluation(s.db, s.access, input),
    ).rejects.toMatchObject({
        status: 403,
    });
    await f.client.execute(
        "CREATE TRIGGER reject_test_evaluation BEFORE INSERT ON survey_participants BEGIN SELECT RAISE(ABORT, 'Synthetic launch failure'); END",
    );
    await expect(
        createTeamEvaluation(s.db, s.masterAccess, input),
    ).rejects.toThrow();
    expect(await s.db.query.projects.findMany()).toHaveLength(1);
    expect(await s.db.query.confirmedAssignments.findMany()).toHaveLength(0);
    expect(await s.db.query.surveyCollections.findMany()).toHaveLength(0);
});

async function launched(s: Awaited<ReturnType<typeof setup>>) {
    const assignment = await s.confirm();
    const input = {
        projectId: s.project.id,
        assignmentId: assignment.id,
        classId: s.group.id,
        launchKey: randomUUID(),
        rubric: defaultRubric, // Exercise historical 1–5 collections as well as the new evaluation format.
    };
    const id = await launchReflection(s.db, s.access, input);
    return { id, input, assignment };
}

async function legacyDraft(
    s: Awaited<ReturnType<typeof setup>>,
    draftId = s.draft.id,
) {
    await s.db
        .update(schema.teamDrafts)
        .set({
            source: 'legacy-draft',
            inputSnapshot: null,
            createdAt: '2024-03-01T09:00:00Z',
        })
        .where(eq(schema.teamDrafts.id, draftId));
    return s.db.query.teamDrafts.findFirst({
        where: eq(schema.teamDrafts.id, draftId),
    });
}

it('uses saved legacy teams for evaluation without regeneration, changing membership or inventing formation inputs', async () => {
    const s = await setup();
    const draft = (await legacyDraft(s))!;
    expect(
        (await loadReflectionIndex(s.db, s.access, s.group.id)).ready,
    ).toMatchObject([{ id: s.project.id, assignmentId: null }]);
    const before = await s.db.query.teams.findMany();
    const participants = await s.db.query.students.findMany();
    await s.db
        .update(schema.students)
        .set({ isExcluded: true })
        .where(eq(schema.students.id, participants[0].id));
    const [late] = await s.db
        .insert(schema.studentRecords)
        .values({ name: 'Geroago gehitutakoa' })
        .returning();
    await s.db.insert(schema.enrollments).values({
        studentId: late.id,
        classId: s.group.id,
        className: s.group.name,
        year: 2,
        academicPeriod: '2026-2027',
        source: 'test',
    });
    await s.db.insert(schema.students).values({
        projectId: s.project.id,
        studentRecordId: late.id,
        name: late.name,
    });
    const review = await reviewLegacyReflection(
        s.db,
        s.access,
        s.project.id,
        draft.id,
    );
    expect(review.members.map((m) => m.studentId).sort()).toEqual(
        s.people.map((p) => p.id).sort(),
    );
    expect(await s.db.query.confirmedAssignments.findMany()).toHaveLength(0);
    const input = {
        projectId: s.project.id,
        legacyDraftId: draft.id,
        expectedAssignmentId: null,
        classId: s.group.id,
        launchKey: randomUUID(),
        rubric: defaultRubric,
    };
    const id = await launchReflection(s.db, s.access, input);
    expect(await launchReflection(s.db, s.access, input)).toBe(id);
    const assignments = await s.db.query.confirmedAssignments.findMany();
    expect(assignments).toHaveLength(1);
    expect(assignments[0]).toMatchObject({
        allocation: draft.allocation,
        inputSnapshot: null,
        draftId: draft.id,
        confirmedBy: s.teacher.id,
    });
    expect(assignments[0].confirmedAt).not.toBe(draft.createdAt);
    expect(await s.db.query.teams.findMany()).toEqual(before);
    expect(
        await s.db.query.teamDrafts.findFirst({
            where: eq(schema.teamDrafts.id, draft.id),
        }),
    ).toEqual(draft);
    const context = await requireSurvey(s.db, s.access, id);
    expect(
        context.survey.assignmentSnapshot?.teams.map((team) => ({
            teamNumber: team.teamNumber,
            ids: team.members.map((m) => m.studentId),
        })),
    ).toEqual(
        s.allocation.map((team) => ({
            teamNumber: team.teamNumber,
            ids: team.studentIds,
        })),
    );
    expect(context.audience).toHaveLength(s.people.length);
    expect(
        (await codeSurveyAudience(s.db, s.project.accessCode!)).survey.id,
    ).toBe(id);
    await expect(
        submitCollectionSurvey(
            s.db,
            {
                accessCode: s.project.accessCode!,
                surveyId: id,
                studentId: s.people[0].id,
            },
            { peer_responsibility: { [s.people[3].id]: 5 } },
            true,
        ),
    ).rejects.toThrow();
    await submitCollectionSurvey(
        s.db,
        {
            accessCode: s.project.accessCode!,
            surveyId: id,
            studentId: s.people[0].id,
        },
        { peer_responsibility: { [s.people[1].id]: 4 } },
        true,
    );
    expect(await s.db.query.surveyResponses.findMany()).toHaveLength(1);
});

it('adopts only the explicitly reviewed legacy version and rolls back adoption when launching fails', async () => {
    const s = await setup();
    const previous = await s.confirm();
    const alternate = [
        {
            teamNumber: 1,
            studentIds: [s.people[0].id, s.people[3].id, s.people[4].id],
            justification: 'Aurretiko banaketa',
        },
        {
            teamNumber: 2,
            studentIds: [s.people[1].id, s.people[2].id, s.people[5].id],
            justification: 'Aurretiko banaketa',
        },
    ];
    const generated = await createManualDraft(
        s.db,
        s.access,
        s.project.id,
        'v1',
        2,
        alternate,
    );
    const draft = (await legacyDraft(s, generated.id))!;
    const stored = await s.db.query.teams.findMany();
    const input = {
        projectId: s.project.id,
        legacyDraftId: draft.id,
        expectedAssignmentId: previous.id,
        classId: s.group.id,
        launchKey: randomUUID(),
    };
    await expect(
        launchReflection(s.db, s.access, {
            ...input,
            expectedAssignmentId: null,
        }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
        launchReflection(s.db, s.access, { ...input, classId: 99999 }),
    ).rejects.toThrow();
    expect(await s.db.query.confirmedAssignments.findMany()).toEqual([
        previous,
    ]);
    expect(await s.db.query.assignmentMembers.findMany()).toHaveLength(
        s.people.length,
    );
    expect(await s.db.query.surveyCollections.findMany()).toHaveLength(0);
    const id = await launchReflection(s.db, s.access, input);
    expect(await s.db.query.teams.findMany()).toEqual(stored);
    const context = await requireSurvey(s.db, s.access, id);
    expect(context.survey.assignmentSnapshot?.id).not.toBe(previous.id);
    expect(
        context.survey.assignmentSnapshot?.teams.map((team) =>
            team.members.map((m) => m.studentId),
        ),
    ).toEqual(alternate.map((team) => team.studentIds));
    const retained = await s.db.query.confirmedAssignments.findFirst({
        where: eq(schema.confirmedAssignments.id, previous.id),
    });
    expect(retained?.allocation).toEqual(previous.allocation);
    expect(retained?.supersededAt).toBeTruthy();
});

it('requires closing an existing evaluation before adopting another legacy distribution', async () => {
    const s = await setup();
    const { id, assignment } = await launched(s);
    const other = await createManualDraft(
        s.db,
        s.access,
        s.project.id,
        'v1',
        2,
        s.allocation,
    );
    await legacyDraft(s, other.id);
    await expect(
        launchReflection(s.db, s.access, {
            projectId: s.project.id,
            legacyDraftId: other.id,
            expectedAssignmentId: assignment.id,
            classId: s.group.id,
            launchKey: randomUUID(),
        }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await s.db.query.confirmedAssignments.findMany()).toEqual([
        assignment,
    ]);
    expect(
        (await codeSurveyAudience(s.db, s.project.accessCode!)).survey.id,
    ).toBe(id);
});

it.each([
    'ambiguous',
    'foreign',
    'duplicate',
    'stale',
    'archived',
    'unauthorized',
] as const)(
    'rejects %s legacy adoption without changing saved groups or history',
    async (failure) => {
        const s = await setup();
        await legacyDraft(s);
        const stored = await s.db.query.teams.findMany();
        if (failure === 'ambiguous')
            await s.db
                .update(schema.studentRecords)
                .set({ needsReview: true })
                .where(eq(schema.studentRecords.id, s.people[0].id));
        if (failure === 'foreign') {
            const [other] = await s.db
                .insert(schema.projects)
                .values({ name: 'Beste proiektua', projectType: 'balanced' })
                .returning();
            const [participant] = await s.db
                .insert(schema.students)
                .values({
                    projectId: other.id,
                    studentRecordId: s.people[0].id,
                    name: s.people[0].name,
                })
                .returning();
            await s.db
                .update(schema.teams)
                .set({
                    memberIds: [
                        participant.id,
                        ...stored[0].memberIds.slice(1),
                    ],
                })
                .where(eq(schema.teams.id, stored[0].id));
        }
        if (failure === 'duplicate')
            await s.db
                .update(schema.teams)
                .set({
                    memberIds: [
                        stored[0].memberIds[0],
                        ...stored[1].memberIds.slice(1),
                    ],
                })
                .where(eq(schema.teams.id, stored[1].id));
        if (failure === 'stale')
            await createManualDraft(
                s.db,
                s.access,
                s.project.id,
                'v2',
                2,
                s.allocation,
            );
        if (failure === 'archived')
            await archiveProject(s.db, s.access, s.project.id);
        const before = await s.db.query.teams.findMany();
        const access =
            failure === 'unauthorized'
                ? await teachingAccess(s.db, s.other)
                : s.access;
        await expect(
            launchReflection(s.db, access, {
                projectId: s.project.id,
                legacyDraftId: s.draft.id,
                expectedAssignmentId: null,
                classId: s.group.id,
                launchKey: randomUUID(),
            }),
        ).rejects.toThrow();
        expect(await s.db.query.teams.findMany()).toEqual(before);
        expect(await s.db.query.confirmedAssignments.findMany()).toHaveLength(
            0,
        );
        expect(await s.db.query.surveyCollections.findMany()).toHaveLength(0);
    },
);

it('uses the same project code for configurable preparation and confirmed-team evaluation, freezing each collected version', async () => {
    const s = await setup();
    const preparation = [
        standardQuestions()[0],
        {
            type: 'text' as const,
            key: 'custom_goal',
            label: {
                eu: 'Zer ikasi nahi duzu?',
                en: 'What would you like to learn?',
            },
            explanation: { eu: '', en: '' },
        },
    ];
    await saveProjectQuestions(s.db, s.access, {
        projectId: s.project.id,
        phase: 'preparation',
        questions: preparation,
    });
    const before = await codeSurveyAudience(s.db, s.project.accessCode!);
    // The landing page boards preparation codes and departs evaluation codes.
    expect(await projectCodePreview(s.db, s.project.accessCode!)).toMatchObject(
        { evaluation: false },
    );
    const prepTarget = {
        accessCode: s.project.accessCode!,
        surveyId: before.survey.id,
        studentId: s.people[0].id,
    };
    expect(
        (await codeCollectionContext(s.db, prepTarget)).version.questions,
    ).toEqual(preparation);
    await submitCollectionSurvey(
        s.db,
        prepTarget,
        { [preparation[0].key]: 8, custom_goal: 'Soinua grabatzen.' },
        true,
    );
    expect(
        (
            await s.db.query.students.findFirst({
                where: eq(schema.students.studentRecordId, s.people[0].id),
            })
        )?.hasCompleted,
    ).toBe(true);
    await expect(
        saveProjectQuestions(s.db, s.access, {
            projectId: s.project.id,
            phase: 'preparation',
            questions: preparation,
        }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
        activateProjectEvaluation(s.db, s.access, s.project.id),
    ).rejects.toMatchObject({ status: 409 });
    await s.confirm();
    const post = moduleEvaluationQuestions(preparation).map((q) =>
        q.key === 'overall_self'
            ? {
                  ...q,
                  label: {
                      ...q.label,
                      eu: 'Nola baloratzen duzu zure ekarpena proiektuan?',
                  },
              }
            : q,
    );
    await saveProjectQuestions(s.db, s.access, {
        projectId: s.project.id,
        phase: 'reflection',
        questions: post,
    });
    const id = await activateProjectEvaluation(s.db, s.access, s.project.id);
    expect(await activateProjectEvaluation(s.db, s.access, s.project.id)).toBe(
        id,
    );
    const after = await codeSurveyAudience(s.db, s.project.accessCode!);
    expect(after.survey.kind).toBe('reflection');
    // Students see the project, not “… · Talde-lanaren balorazioa”.
    expect(await projectCodePreview(s.db, s.project.accessCode!)).toEqual({
        title: s.project.name,
        evaluation: true,
    });
    expect(after.completed).toEqual([]);
    expect(
        (await codeCollectionContext(s.db, { ...prepTarget, surveyId: id }))
            .version.questions,
    ).toEqual(post);
    await expect(codeCollectionContext(s.db, prepTarget)).rejects.toMatchObject(
        { status: 410 },
    );
    await expect(
        submitCollectionSurvey(
            s.db,
            { ...prepTarget, surveyId: id },
            {
                [preparation[0].key]: 9,
                overall_peers: { [s.people[3].id]: 10 },
            },
            true,
        ),
    ).rejects.toThrow();
    await submitCollectionSurvey(
        s.db,
        { ...prepTarget, surveyId: id },
        {
            [preparation[0].key]: 9,
            overall_self: 8,
            overall_peers: { [s.people[1].id]: 10 },
        },
        true,
    );
    const evaluated = await requireSurvey(s.db, s.access, id);
    const baseline =
        evaluated.survey.assignmentSnapshot!.teams[0].members[0]
            .initialAssessment;
    expect(baseline?.values[preparation[0].key]).toBe(8);
    expect(
        evaluated.survey.assignmentSnapshot!.teams[0].members[1]
            .initialAssessment,
    ).toBeUndefined();
    const results = moduleEvaluationSummary(
        evaluated.survey.assignmentSnapshot!,
        evaluated.version.questions,
        await s.db.query.surveyResponses.findMany({
            where: eq(schema.surveyResponses.surveyId, id),
        }),
    );
    expect(results[0].members[0].progress[0]).toMatchObject({
        initial: 8,
        final: 9,
        change: 1,
    });
    await s.db
        .update(schema.assessments)
        .set({
            data: {
                skillsNarrative: { creativity: 1 },
                skillsTechnical: {},
                skillsManagement: {},
                skillsSoft: {},
            },
        })
        .where(eq(schema.assessments.studentId, s.people[0].id));
    expect(
        (await requireSurvey(s.db, s.access, id)).survey.assignmentSnapshot!
            .teams[0].members[0].initialAssessment,
    ).toEqual(baseline);
    await expect(
        submitCollectionSurvey(s.db, { ...prepTarget, surveyId: id }, {}, true),
    ).rejects.toMatchObject({ status: 409 });
    await saveProjectQuestions(s.db, s.access, {
        projectId: s.project.id,
        phase: 'reflection',
        questions: moduleEvaluationQuestions(preparation),
    });
    expect((await requireSurvey(s.db, s.access, id)).version.questions).toEqual(
        post,
    );
    await closeSurvey(s.db, s.access, id);
    await expect(
        codeSurveyAudience(s.db, s.project.accessCode!),
    ).rejects.toMatchObject({ status: 410 });
    const next = await activateProjectEvaluation(s.db, s.access, s.project.id);
    expect(next).not.toBe(id);
    expect(
        (await requireSurvey(s.db, s.access, next)).version.questions,
    ).toEqual(moduleEvaluationQuestions(preparation));
});

it('restricts code entry and editing to the intended project, audience and currently responsible teacher', async () => {
    const s = await setup();
    await s.confirm();
    const id = await activateProjectEvaluation(s.db, s.access, s.project.id);
    await expect(
        codeCollectionContext(s.db, {
            accessCode: '0000Z',
            surveyId: id,
            studentId: s.people[0].id,
        }),
    ).rejects.toThrow();
    await expect(
        codeCollectionContext(s.db, {
            accessCode: s.project.accessCode!,
            surveyId: id + 100,
            studentId: s.people[0].id,
        }),
    ).rejects.toThrow();
    const [outsider] = await s.db
        .insert(schema.studentRecords)
        .values({ name: 'Beste ikaslea' })
        .returning();
    await expect(
        codeCollectionContext(s.db, {
            accessCode: s.project.accessCode!,
            surveyId: id,
            studentId: outsider.id,
        }),
    ).rejects.toMatchObject({ status: 403 });
    const otherAccess = await teachingAccess(s.db, s.other);
    await expect(
        saveProjectQuestions(s.db, otherAccess, {
            projectId: s.project.id,
            phase: 'reflection',
            questions: reflectionQuestions(),
        }),
    ).rejects.toMatchObject({ status: 403 });
    await archiveProject(s.db, s.access, s.project.id);
    await expect(
        codeSurveyAudience(s.db, s.project.accessCode!),
    ).rejects.toMatchObject({ status: 410 });
});

it('validates agreement, activity-scoped peers, optional text and explicit unknowns without lifetime semantics', () => {
    const questions = reflectionQuestions();
    const valid = validateSurveyAnswers(
        questions,
        answers({
            activity_collaboration: { 2: 'no', 3: 'unsure' },
            teacher_conversation: 'no',
        }),
        1,
        [1, 2, 3],
    );
    expect(valid).toMatchObject({
        team_communication: 'cannot_assess',
        team_decisions: 'did_not_participate',
        team_participation: null,
        teacher_conversation: 'no',
        activity_collaboration: { 2: 'no', 3: 'unsure' },
    });
    expect(
        validateSurveyAnswers(questions, {}, 1, [2]).team_overall,
    ).toBeNull();
    for (const value of [0, 6, 2.5, '5', 'worked', true])
        expect(() =>
            validateSurveyAnswers(
                questions,
                answers({ team_overall: value }),
                1,
                [2],
            ),
        ).toThrow();
    for (const activity_collaboration of [
        { 1: 'yes' },
        { 999: 'yes' },
        { 2: 'never' },
        { '02': 'yes' },
    ])
        expect(() =>
            validateSurveyAnswers(
                questions,
                answers({ activity_collaboration }),
                1,
                [1, 2],
            ),
        ).toThrow();
    expect(() =>
        validateSurveyAnswers(
            questions,
            answers({ team_learning: 'x'.repeat(1501) }),
            1,
            [2],
        ),
    ).toThrow();
    expect(() =>
        validateSurveyAnswers(
            questions,
            answers({ teacher_conversation: true }),
            1,
            [2],
        ),
    ).toThrow();
    expect(() =>
        validateSurveyAnswers(
            questions,
            answers({ narrative_writing: 10 }),
            1,
            [2],
        ),
    ).toThrow();
});
it('freezes a chosen rubric and validates peer assessments against the original team on submission', async () => {
    const s = await setup();
    const assignment = await s.confirm();
    const rubric = [
        { criterion: 'responsibility' as const, weight: 60 },
        { criterion: 'contribution' as const, weight: 40 },
    ];
    const id = await launchReflection(s.db, s.access, {
        projectId: s.project.id,
        assignmentId: assignment.id,
        classId: s.group.id,
        launchKey: randomUUID(),
        rubric,
    });
    const target = {
        access: s.access,
        surveyId: id,
        studentId: s.people[0].id,
    };
    await expect(
        submitCollectionSurvey(
            s.db,
            target,
            {
                peer_responsibility: { [s.people[3].id]: 5 },
            },
            true,
        ),
    ).rejects.toThrow();
    expect(await s.db.query.surveyResponses.findMany()).toHaveLength(0);
    await submitCollectionSurvey(
        s.db,
        target,
        {
            self_responsibility: 5,
            self_contribution: 1,
            peer_responsibility: { [s.people[1].id]: 4 },
            peer_contribution: { [s.people[1].id]: 3 },
        },
        true,
    );
    const context = await requireSurvey(s.db, s.access, id);
    const responses = await s.db.query.surveyResponses.findMany();
    const [team] = reflectionSummary(
        context.survey.assignmentSnapshot!,
        context.version.questions,
        responses,
    );
    expect(team.members[0].self).toBeCloseTo(3.4);
    expect(team.members[1].peer).toBeCloseTo(3.6);
    expect(await s.db.query.activityCollaborations.findMany()).toHaveLength(0);
    const rows = surveyExportRows(context, responses, [context.version]);
    const exported = rows.find(
        (row) => row['Galdera gakoa'] === 'peer_responsibility',
    )!;
    expect(exported['Irizpidearen pisua (%)']).toBe(60);
    expect(JSON.parse(exported['Erantzuna JSON'])).toEqual({
        [s.people[1].id]: 4,
        [s.people[2].id]: null,
    });
    await closeSurvey(s.db, s.access, id);
    await launchReflection(s.db, s.access, {
        projectId: s.project.id,
        assignmentId: assignment.id,
        classId: s.group.id,
        launchKey: randomUUID(),
    });
    expect((await requireSurvey(s.db, s.access, id)).version.questions).toEqual(
        reflectionQuestions(rubric),
    );
});
it.each(['manual', 'random', 'location', 'survey'] as const)(
    'launches only explicitly confirmed %s teams without preparation responses',
    async (method) => {
        const s = await setup();
        await expect(
            reviewReflection(s.db, s.access, s.project.id),
        ).rejects.toMatchObject({ status: 409 });
        expect(await s.db.query.surveyCollections.findMany()).toHaveLength(0);
        const draft =
            method === 'manual'
                ? s.draft
                : await generateDraft(s.db, s.access, s.project.id, 'v2', {
                      method,
                  });
        const assignment = await confirmDraft(
            s.db,
            s.access,
            s.project.id,
            draft.id,
        );
        expect(await s.db.query.surveyCollections.findMany()).toHaveLength(0);
        await s.db
            .update(schema.projects)
            .set({ status: 'active' })
            .where(eq(schema.projects.id, s.project.id));
        const input = {
            projectId: s.project.id,
            assignmentId: assignment.id,
            classId: s.group.id,
            launchKey: randomUUID(),
        };
        const id = await launchReflection(s.db, s.access, input);
        expect(await launchReflection(s.db, s.access, input)).toBe(id);
        await expect(
            launchReflection(s.db, s.access, {
                ...input,
                launchKey: randomUUID(),
            }),
        ).rejects.toMatchObject({ status: 409 });
        const context = await requireSurvey(s.db, s.access, id);
        expect(context.survey.kind).toBe('reflection');
        expect(context.audience).toHaveLength(s.people.length);
        expect(context.survey.assignmentSnapshot?.revision).toBe(1);
        expect(context.version.questions).toEqual(moduleEvaluationQuestions());
        expect(await s.db.query.responses.findMany()).toHaveLength(0);
        expect(
            (await s.db.query.students.findMany()).every(
                (p) => !p.hasCompleted,
            ),
        ).toBe(true);
        await expect(
            launchSurvey(s.db, s.access, {
                name: 'Bypass',
                classId: s.group.id,
                versionId: context.version.id,
            }),
        ).rejects.toThrow();
        await expect(
            saveQuestionnaire(s.db, s.access, {
                name: 'Bypass',
                questions: reflectionQuestions(),
            }),
        ).rejects.toThrow();
    },
);
it('freezes the selected revision, names, membership, audience and wording across later edits', async () => {
    const s = await setup();
    const { id, assignment } = await launched(s);
    const before = await requireSurvey(s.db, s.access, id);
    const allocation = [
        {
            ...s.allocation[0],
            studentIds: [s.people[0].id, s.people[3].id, s.people[4].id],
        },
        {
            ...s.allocation[1],
            studentIds: [s.people[1].id, s.people[2].id, s.people[5].id],
        },
    ];
    const revised = await createManualDraft(
        s.db,
        s.access,
        s.project.id,
        'v2',
        2,
        allocation,
    );
    await confirmDraft(s.db, s.access, s.project.id, revised.id);
    await s.db
        .update(schema.studentRecords)
        .set({ name: 'Changed name' })
        .where(eq(schema.studentRecords.id, s.people[0].id));
    await s.db
        .update(schema.students)
        .set({ isExcluded: true })
        .where(eq(schema.students.studentRecordId, s.people[1].id));
    await s.db
        .update(schema.classes)
        .set({ name: 'Changed class', year: 3 })
        .where(eq(schema.classes.id, s.group.id));
    await expect(
        addSurveyParticipants(s.db, s.access, id, [s.people[0].id]),
    ).rejects.toMatchObject({ status: 409 });
    const after = await requireSurvey(s.db, s.access, id);
    expect(after).toEqual(before);
    const context = await teacherSurveyContext(s.db, s.access, {
        kind: 'survey',
        surveyId: id,
        studentId: s.people[0].id,
    });
    expect(context.peers.map((p) => p.id)).toEqual(s.allocation[0].studentIds);
    await closeSurvey(s.db, s.access, id);
    const followup = await launchReflection(s.db, s.access, {
        projectId: s.project.id,
        assignmentId: assignment.id,
        classId: s.group.id,
        launchKey: randomUUID(),
    });
    expect(followup).not.toBe(id);
    expect(
        (await requireSurvey(s.db, s.access, followup)).survey
            .assignmentSnapshot?.revision,
    ).toBe(1);
});
it('keeps completion local, saves positive directed evidence atomically, and rejects invalid peers and duplicate entry', async () => {
    const s = await setup();
    const { id } = await launched(s);
    const target = {
        kind: 'survey' as const,
        surveyId: id,
        studentId: s.people[0].id,
    };
    const oldCounts = await confirmedPairHistory(
        s.db,
        s.people.map((p) => p.id),
    );
    await expect(
        submitTeacherSurvey(s.db, s.access, target, answers(), false),
    ).rejects.toThrow();
    // A real audience member in another team is still an invalid collaboration target.
    await expect(
        submitTeacherSurvey(
            s.db,
            s.access,
            target,
            answers({ activity_collaboration: { [s.people[3].id]: 'yes' } }),
            true,
        ),
    ).rejects.toThrow();
    expect(await s.db.query.surveyResponses.findMany()).toHaveLength(0);
    const data = answers({
        activity_collaboration: {
            [s.people[1].id]: 'yes',
            [s.people[2].id]: 'no',
        },
        teacher_conversation: 'yes',
        team_mismatch: 'yes',
    });
    await submitTeacherSurvey(s.db, s.access, target, data, true);
    const response = (await s.db.query.surveyResponses.findMany())[0];
    expect(response.entryProvenance).toEqual({
        kind: 'teacher',
        teacherId: s.teacher.id,
        teacherName: 'Irakaslea',
    });
    expect(response.answers).toEqual(data);
    expect(await s.db.query.activityCollaborations.findMany()).toMatchObject([
        {
            respondentId: s.people[0].id,
            peerId: s.people[1].id,
            originProjectId: s.project.id,
            responseId: response.id,
        },
    ]);
    expect(await s.db.query.collaborationReports.findMany()).toHaveLength(0);
    expect(await s.db.query.assessments.findMany()).toHaveLength(0);
    expect(await s.db.query.preferenceSubmissions.findMany()).toHaveLength(0);
    expect(await s.db.query.updateRequests.findMany()).toHaveLength(0);
    expect(
        (await s.db.query.students.findMany()).every((p) => !p.hasCompleted),
    ).toBe(true);
    expect(
        await confirmedPairHistory(
            s.db,
            s.people.map((p) => p.id),
        ),
    ).toEqual(oldCounts);
    expect(
        await studentReflections(s.db, s.access, s.people[0].id),
    ).toHaveLength(1);
    await expect(
        submitTeacherSurvey(s.db, s.access, target, data, true),
    ).rejects.toMatchObject({ status: 409 });
    expect(await s.db.query.surveyResponses.findMany()).toHaveLength(1);
    expect(await s.db.query.activityCollaborations.findMany()).toHaveLength(1);
});
it('preserves an existing preparation response and rolls back token consumption when evidence cannot be saved', async () => {
    const s = await setup();
    const participant = await s.db.query.students.findFirst({
        where: eq(schema.students.studentRecordId, s.people[0].id),
    });
    const preparation = Object.fromEntries(
        standardQuestions()
            .filter((q) => q.type !== 'collaboration')
            .map((q) => [q.key, q.type === 'skill' ? 7 : []]),
    );
    await submitTeacherSurvey(
        s.db,
        s.access,
        {
            kind: 'project',
            projectId: s.project.id,
            participantId: participant!.id,
        },
        preparation,
        true,
        'ane@example.com',
    );
    const before = {
        responses: await s.db.query.responses.findMany(),
        assessments: await s.db.query.assessments.findMany(),
        preferences: await s.db.query.preferenceSubmissions.findMany(),
        participants: await s.db.query.students.findMany(),
    };
    const { id } = await launched(s);
    const [invite] = await inviteSurvey(s.db, s.access, id, s.people[0].id);
    await f.client.execute(
        "CREATE TRIGGER reject_test_evidence BEFORE INSERT ON activity_collaborations BEGIN SELECT RAISE(ABORT, 'Synthetic evidence failure'); END",
    );
    const data = answers({
        activity_collaboration: { [s.people[1].id]: 'yes' },
    });
    await expect(
        submitCollectionSurvey(s.db, invite.token, data, true),
    ).rejects.toThrow();
    expect(await s.db.query.surveyResponses.findMany()).toHaveLength(0);
    expect(
        (await s.db.query.updateRequests.findFirst())?.consumedAt,
    ).toBeNull();
    await f.client.execute('DROP TRIGGER reject_test_evidence');
    await submitCollectionSurvey(s.db, invite.token, data, true);
    expect(await s.db.query.responses.findMany()).toEqual(before.responses);
    expect(await s.db.query.assessments.findMany()).toEqual(before.assessments);
    expect(await s.db.query.preferenceSubmissions.findMany()).toEqual(
        before.preferences,
    );
    expect(await s.db.query.students.findMany()).toEqual(before.participants);
    expect(await s.db.query.activityCollaborations.findMany()).toHaveLength(1);
});
it('rechecks current accounts and responsibility for reading, entry, tokens and launch', async () => {
    const s = await setup();
    const { id, input } = await launched(s);
    const target = {
        kind: 'survey' as const,
        surveyId: id,
        studentId: s.people[0].id,
    };
    const [invite] = await inviteSurvey(s.db, s.access, id, target.studentId);
    const [otherProject] = await s.db
        .insert(schema.projects)
        .values({
            name: 'Other activity',
            projectType: 'balanced',
            ownerId: s.teacher.id,
        })
        .returning();
    await expect(
        launchReflection(s.db, s.access, {
            ...input,
            projectId: otherProject.id,
            launchKey: randomUUID(),
        }),
    ).rejects.toMatchObject({ status: 409 });
    const outsider = await teachingAccess(s.db, s.other);
    await expect(requireSurvey(s.db, outsider, id)).rejects.toMatchObject({
        status: 403,
    });
    await expect(
        submitTeacherSurvey(s.db, outsider, target, answers(), true),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
        launchReflection(s.db, outsider, { ...input, launchKey: randomUUID() }),
    ).rejects.toMatchObject({ status: 403 });
    await s.db
        .delete(schema.teacherResponsibilities)
        .where(eq(schema.teacherResponsibilities.userId, s.teacher.id));
    await expect(requireSurvey(s.db, s.access, id)).rejects.toMatchObject({
        status: 403,
    });
    await expect(
        submitTeacherSurvey(s.db, s.access, target, answers(), true),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
        submitCollectionSurvey(s.db, invite.token, answers(), true),
    ).rejects.toMatchObject({ status: 403 });
    expect(await s.db.query.surveyResponses.findMany()).toHaveLength(0);
    expect(
        (await s.db.query.updateRequests.findFirst())?.consumedAt,
    ).toBeNull();
    await s.db
        .update(schema.users)
        .set({ role: 'admin' })
        .where(eq(schema.users.id, s.master.id));
    await expect(requireSurvey(s.db, s.masterAccess, id)).rejects.toMatchObject(
        { status: 403 },
    );
});
it('retains closed and deleted reflections and source assignments, while archival never revives student access', async () => {
    const s = await setup();
    const { id, input } = await launched(s);
    const invitations = await inviteSurvey(s.db, s.access, id);
    const first = invitations.find((i) => i.studentId === s.people[0].id)!;
    const pending = invitations.find((i) => i.studentId === s.people[1].id)!;
    await submitCollectionSurvey(
        s.db,
        first.token,
        answers({ activity_collaboration: { [s.people[1].id]: 'yes' } }),
        true,
    );
    expect(
        (await s.db.query.surveyResponses.findFirst())?.entryProvenance,
    ).toEqual({ kind: 'student' });
    await archiveProject(s.db, s.access, s.project.id);
    const target = {
        kind: 'survey' as const,
        surveyId: id,
        studentId: s.people[1].id,
    };
    await expect(
        submitTeacherSurvey(s.db, s.access, target, answers(), true),
    ).rejects.toMatchObject({ status: 410 });
    await expect(
        launchReflection(s.db, s.access, { ...input, launchKey: randomUUID() }),
    ).rejects.toMatchObject({ status: 410 });
    await restoreProject(s.db, s.access, s.project.id);
    await expect(
        surveyRequestContext(s.db, pending.token),
    ).rejects.toMatchObject({ status: 410 });
    await closeSurvey(s.db, s.access, id);
    await expect(
        submitTeacherSurvey(s.db, s.access, target, answers(), true),
    ).rejects.toMatchObject({ status: 410 });
    expect(await launchReflection(s.db, s.access, input)).toBe(id); // A retried launch never creates follow-up history.
    const before = await requireSurvey(s.db, s.access, id);
    await deleteProject(s.db, s.masterAccess, s.project.id);
    const retained = await requireSurvey(s.db, s.access, id);
    expect(retained.survey.projectId).toBeNull();
    expect(retained.survey.originProjectId).toBe(s.project.id);
    expect(retained.survey.assignmentSnapshot).toEqual(
        before.survey.assignmentSnapshot,
    );
    expect(await s.db.query.confirmedAssignments.findMany()).toHaveLength(1);
    expect(await s.db.query.activityCollaborations.findMany()).toHaveLength(1);
    expect(
        await studentReflections(s.db, s.access, s.people[0].id),
    ).toHaveLength(1);
    expect(
        (await s.db.query.deletedProjectSources.findFirst())?.retainedRecords
            .surveyCollectionIds,
    ).toEqual([id]);
    expect(
        (await f.client.execute('PRAGMA foreign_key_check')).rows,
    ).toHaveLength(0);
});
it('preserves mixed distributions and exports original wording, unknowns, provenance and formula-safe cells', async () => {
    const s = await setup();
    const { id } = await launched(s);
    await s.db
        .update(schema.surveyParticipants)
        .set({ studentName: '=FORMULA()' })
        .where(eq(schema.surveyParticipants.studentId, s.people[0].id));
    await submitTeacherSurvey(
        s.db,
        s.access,
        { kind: 'survey', surveyId: id, studentId: s.people[0].id },
        answers({ team_learning: '=SUM(1,2)' }),
        true,
    );
    await submitTeacherSurvey(
        s.db,
        s.access,
        { kind: 'survey', surveyId: id, studentId: s.people[1].id },
        answers({ team_overall: 1 }),
        true,
    );
    const context = await requireSurvey(s.db, s.access, id);
    const responses = await s.db.query.surveyResponses.findMany();
    const distribution = reflectionDistributions([
        ...responses.map((r) => r.answers),
        answers({ team_overall: null }),
        answers({ team_overall: 'cannot_assess' }),
        answers({ team_overall: 'did_not_participate' }),
    ])[0];
    expect(distribution).toMatchObject({
        ratings: [1, 0, 0, 0, 1],
        valid: 2,
        unknown: 1,
        cannotAssess: 1,
        didNotParticipate: 1,
    });
    expect(
        reflectionDistributions([]).every(
            (d) => d.valid === 0 && d.ratings.every((n) => n === 0),
        ),
    ).toBe(true);
    const rows = surveyExportRows(context, responses, [context.version]);
    expect(rows[0]).toMatchObject({
        'Galdera EU': context.version.questions[0].label.eu,
        Eskala: '1–5 (adostasuna / agreement)',
        'Esleipenaren berrikuspena': 1,
        Taldea: 1,
        'Sartu duen irakaslea': 'Irakaslea',
    });
    // Whom students say they worked with stays private.
    expect(
        rows.some((r) => r['Galdera gakoa'] === 'activity_collaboration'),
    ).toBe(false);
    // Per-teammate answers list every captured teammate.
    const peerAnswer = rows.find((r) =>
        String(r['Galdera gakoa']).startsWith('peer_'),
    )!;
    expect(Object.keys(JSON.parse(peerAnswer['Erantzuna JSON']))).toEqual(
        reflectionTeam(context.survey.assignmentSnapshot, s.people[0].id)!
            .members.filter((m) => m.studentId !== s.people[0].id)
            .map((m) => String(m.studentId)),
    );
    const csv = Papa.unparse(rows, { escapeFormulae: true });
    expect(csv).toContain("'=FORMULA()");
    // Free text is JSON encoded, so its leading quote already prevents spreadsheet execution.
    expect(csv).toContain('=SUM(1,2)');
});
