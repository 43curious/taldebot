import { and, eq, inArray, isNull, desc } from 'drizzle-orm';
import { z } from 'zod';
import {
    projects,
    confirmedAssignments,
    assignmentMembers,
    studentRecords,
    enrollments,
    classes,
    questionnaires,
    questionnaireVersions,
    surveyCollections,
    surveyParticipants,
    surveyResponses,
    teams,
    teamDrafts,
    students,
} from '../../db/schema';
import {
    currentTeacher,
    requireClass,
    requireProject,
    requireStudent,
    type TeacherAccess,
} from './access';
import type { DataSession } from './studentIdentity';
import type { AppDatabase } from './db';
import { academicPeriod } from './studentIdentity';
import { InputError, positiveId } from './input';
import { isArchivedProject } from './projectLifecycle';
import {
    agreementKeys,
    reflectionQuestions,
    type ReflectionAssignment,
} from './reflectionQuestionnaire';
import type { QuestionAnswers } from './questionnaires';
import { surveyVisibility } from './surveyCollections';
import { rubricSchema } from './reflectionRubric';
import { moduleEvaluationQuestions } from './moduleEvaluation';
import {
    initialModuleAssessments,
    preparationQuestions,
} from './evaluationPreparation';
import { projectQuestionsSchema } from './projectQuestionnaires';
import { validateAllocation } from './allocationRules';
import type { Allocation } from './trackingTypes';

export const launchReflectionSchema = z
    .object({
        projectId: positiveId,
        assignmentId: positiveId.optional(),
        legacyDraftId: positiveId.optional(),
        expectedAssignmentId: positiveId.nullable().optional(),
        classId: positiveId,
        launchKey: z.string().uuid(),
        rubric: rubricSchema.optional(),
    })
    .strict()
    .superRefine((input, context) => {
        if (Boolean(input.assignmentId) === Boolean(input.legacyDraftId))
            context.addIssue({
                code: 'custom',
                message: 'Aukeratu ebaluatuko diren taldeak.',
            });
        if (input.legacyDraftId && input.expectedAssignmentId === undefined)
            context.addIssue({
                code: 'custom',
                message: 'Berrikusi proiektuaren egungo esleipena.',
            });
    });

// Review the saved participant IDs, including later absences, without inventing old formation inputs.
export async function reviewLegacyReflection(
    store: DataSession,
    access: TeacherAccess,
    projectId: number,
    draftId: number,
) {
    const current = (await currentTeacher(store, access.actor)).access;
    requireProject(current, projectId);
    const [project, draft, participants, revisions] = await Promise.all([
        store.query.projects.findFirst({ where: eq(projects.id, projectId) }),
        store.query.teamDrafts.findFirst({ where: eq(teamDrafts.id, draftId) }),
        store.query.students.findMany({
            where: eq(students.projectId, projectId),
        }),
        store.query.confirmedAssignments.findMany({
            where: eq(confirmedAssignments.projectId, projectId),
            orderBy: desc(confirmedAssignments.revision),
        }),
    ]);
    if (!project || isArchivedProject(project))
        throw new InputError('Proiektua ez dago erabilgarri.', 410);
    if (
        !draft ||
        draft.projectId !== projectId ||
        draft.source !== 'legacy-draft' ||
        draft.inputSnapshot
    )
        throw new InputError(
            'Aukeratu proiektu honetako aurretiko taldeak.',
            409,
        );
    const saved = await store.query.teams.findMany({
        where: and(
            eq(teams.projectId, projectId),
            eq(teams.algorithmVersion, draft.algorithmVersion),
        ),
        orderBy: (row, { asc }) => [asc(row.teamNumber)],
    });
    if (!saved.length || saved.some((team) => team.draftId !== draft.id))
        throw new InputError(
            'Taldeak aldatu dira. Kargatu orria berriro.',
            409,
        );
    const allocation = saved.map((team) => ({
        teamNumber: team.teamNumber,
        justification: team.justification,
        studentIds: team.memberIds.map((id) => {
            const participant = participants.find((p) => p.id === id);
            if (!participant?.studentRecordId)
                throw new InputError(
                    'Berrikusi taldeetako ikasleen identitateak. Kideak mantendu dira.',
                    409,
                );
            return participant.studentRecordId;
        }),
    }));
    if (allocation.some((team) => !team.studentIds.length))
        throw new InputError('Taldeetako kideak berrikusi behar dira.', 409);
    const ids = allocation.flatMap((team) => team.studentIds);
    validateAllocation(allocation, ids, []);
    ids.forEach((id) => requireStudent(current, id));
    const people = await store.query.studentRecords.findMany({
        where: inArray(studentRecords.id, ids),
    });
    if (
        people.length !== ids.length ||
        people.some((person) => person.needsReview)
    )
        throw new InputError(
            'Berrikusi taldeetako ikasleen identitateak. Kideak mantendu dira.',
            409,
        );
    return {
        project,
        draft,
        assignment: undefined,
        allocation,
        revisions,
        members: allocation.flatMap((team) =>
            team.studentIds.map((studentId) => ({
                studentId,
                teamNumber: team.teamNumber,
            })),
        ),
        people,
        access: current,
    };
}

const allocationKey = (allocation: Allocation[]) =>
    JSON.stringify(
        allocation
            .map((team) => ({
                teamNumber: team.teamNumber,
                studentIds: [...team.studentIds].sort((a, b) => a - b),
            }))
            .sort((a, b) => a.teamNumber - b.teamNumber),
    );

// Called only inside the launch transaction: a failed launch cannot adopt or supersede any assignment.
async function adoptLegacyReflection(
    store: DataSession,
    review: Awaited<ReturnType<typeof reviewLegacyReflection>>,
    expectedAssignmentId: number | null | undefined,
) {
    const previous = review.revisions[0];
    if (
        previous?.draftId === review.draft.id &&
        allocationKey(previous.allocation) === allocationKey(review.allocation)
    )
        return previous;
    if ((previous?.id ?? null) !== expectedAssignmentId)
        throw new InputError(
            'Beste esleipen bat berretsi da. Berrikusi taldeak berriro.',
            409,
        );
    const open = await store.query.surveyCollections.findFirst({
        where: and(
            eq(surveyCollections.projectId, review.project.id),
            eq(surveyCollections.kind, 'reflection'),
            isNull(surveyCollections.closedAt),
        ),
    });
    if (open)
        throw new InputError(
            'Beste taldeen ebaluazioa irekita dago. Itxi lehenik; erantzunak gordeko dira.',
            409,
        );
    const now = new Date().toISOString();
    if (previous)
        await store
            .update(confirmedAssignments)
            .set({ supersededAt: now })
            .where(eq(confirmedAssignments.id, previous.id));
    const [assignment] = await store
        .insert(confirmedAssignments)
        .values({
            originProjectId: review.project.id,
            projectId: review.project.id,
            projectName: review.project.name,
            revision: (previous?.revision ?? 0) + 1,
            draftId: review.draft.id,
            algorithmVersion: review.draft.algorithmVersion,
            allocation: review.allocation,
            inputSnapshot: null,
            confirmedBy: review.access.actor.id,
            confirmedAt: now,
        })
        .returning();
    await store.insert(assignmentMembers).values(
        review.members.map((member) => ({
            assignmentId: assignment.id,
            ...member,
        })),
    );
    return assignment;
}
// The audience comes from the reviewed confirmed membership, including people later marked absent.
export async function reviewReflection(
    store: DataSession,
    access: TeacherAccess,
    projectId: number,
    assignmentId?: number,
) {
    const current = (await currentTeacher(store, access.actor)).access;
    requireProject(current, projectId);
    const project = await store.query.projects.findFirst({
        where: eq(projects.id, projectId),
    });
    if (!project) throw new InputError('Jarduera ez da existitzen.', 404);
    const revisions = await store.query.confirmedAssignments.findMany({
        where: eq(confirmedAssignments.projectId, projectId),
        orderBy: desc(confirmedAssignments.revision),
    });
    const assignment = assignmentId
        ? revisions.find((row) => row.id === assignmentId)
        : revisions[0];
    if (!assignment)
        throw new InputError(
            'Berretsi esleipen bat balorazioa hasi aurretik.',
            409,
        );
    const members = await store.query.assignmentMembers.findMany({
        where: eq(assignmentMembers.assignmentId, assignment.id),
    });
    if (!members.length) throw new InputError('Esleipenak ez du kiderik.', 409);
    const ids = members.map((member) => member.studentId);
    ids.forEach((id) => requireStudent(current, id));
    const people = await store.query.studentRecords.findMany({
        where: inArray(studentRecords.id, ids),
    });
    if (
        people.length !== ids.length ||
        people.some((person) => person.needsReview)
    )
        throw new InputError('Berrikusi audientziako identitateak.', 409);
    return {
        project,
        revisions,
        assignment,
        draft: undefined,
        members,
        people,
        access: current,
    };
}
export async function launchReflection(
    db: AppDatabase,
    access: TeacherAccess,
    data: z.input<typeof launchReflectionSchema>,
) {
    const input = launchReflectionSchema.parse(data);
    return db.transaction(async (tx) => {
        const legacy = input.legacyDraftId
            ? await reviewLegacyReflection(
                  tx,
                  access,
                  input.projectId,
                  input.legacyDraftId,
              )
            : undefined;
        const adopted = legacy
            ? await adoptLegacyReflection(
                  tx,
                  legacy,
                  input.expectedAssignmentId,
              )
            : undefined;
        const review = await reviewReflection(
            tx,
            access,
            input.projectId,
            adopted?.id ?? input.assignmentId,
        );
        requireClass(review.access, input.classId);
        const parent = await tx.query.classes.findFirst({
            where: eq(classes.id, input.classId),
        });
        if (!parent || isArchivedProject(review.project))
            throw new InputError(
                'Jarduera edo klasea ez dago erabilgarri.',
                410,
            );
        const existing = await tx.query.surveyCollections.findFirst({
            where: eq(surveyCollections.launchKey, input.launchKey),
        });
        if (existing) {
            if (
                existing.assignmentId !== review.assignment.id ||
                existing.originProjectId !== input.projectId ||
                existing.classId !== input.classId ||
                existing.createdBy !== review.access.actor.id
            )
                throw new InputError('Hasiera-eskaera ez dator bat.', 409);
            return existing.id;
        }
        // At most one open collection per assignment; a closed collection permits a separately dated follow-up.
        const open = await tx.query.surveyCollections.findFirst({
            where: and(
                eq(surveyCollections.assignmentId, review.assignment.id),
                eq(surveyCollections.kind, 'reflection'),
            ),
            orderBy: desc(surveyCollections.launchedAt),
        });
        if (open && !open.closedAt)
            throw new InputError(
                'Esleipen honen balorazioa irekita dago. Jarraitu lehendik dagoen balorazioan.',
                409,
            );
        const now = new Date().toISOString();
        const preparation = await preparationQuestions(tx, review.project);
        const initialAssessments = await initialModuleAssessments(
            tx,
            review.project.id,
            review.people.map((p) => p.id),
            now,
        );
        const questions = projectQuestionsSchema.parse({
            projectId: review.project.id,
            phase: 'reflection',
            questions: input.rubric
                ? (review.project.surveySettings?.reflectionQuestions ??
                  reflectionQuestions(input.rubric))
                : moduleEvaluationQuestions(
                      preparation,
                      review.project.surveySettings?.reflectionQuestions,
                  ),
        }).questions;
        const enrollmentRows = await tx.query.enrollments.findMany({
            where: inArray(
                enrollments.studentId,
                review.people.map((p) => p.id),
            ),
            orderBy: desc(enrollments.id),
        });
        const snapshot: ReflectionAssignment = {
            id: review.assignment.id,
            originProjectId: review.project.id,
            projectName: review.assignment.projectName,
            revision: review.assignment.revision,
            confirmedAt: review.assignment.confirmedAt,
            confirmedBy: review.assignment.confirmedBy,
            teams: [...new Set(review.members.map((m) => m.teamNumber))]
                .sort((a, b) => a - b)
                .map((teamNumber) => ({
                    teamNumber,
                    members: review.members
                        .filter((m) => m.teamNumber === teamNumber)
                        .map((m) => {
                            const person = review.people.find(
                                (p) => p.id === m.studentId,
                            )!;
                            const enrollment = enrollmentRows.find(
                                (e) =>
                                    e.studentId === person.id &&
                                    e.classId === parent.id,
                            );
                            return {
                                studentId: person.id,
                                studentName:
                                    review.assignment.inputSnapshot?.inputs.find(
                                        (p) => p.studentId === person.id,
                                    )?.name ?? person.name,
                                snapshot: {
                                    className:
                                        enrollment?.className ?? parent.name,
                                    year: enrollment?.year ?? parent.year,
                                    division: null,
                                    groupIds: [],
                                    groupNames: [],
                                },
                                initialAssessment: initialAssessments.get(
                                    person.id,
                                ),
                            };
                        }),
                })),
        };
        const [definition] = await tx
            .insert(questionnaires)
            .values({
                name: 'Talde-lanaren balorazioa',
                createdBy: review.access.actor.id,
                createdAt: now,
            })
            .returning();
        const [version] = await tx
            .insert(questionnaireVersions)
            .values({
                questionnaireId: definition.id,
                version: 1,
                questions,
                createdBy: review.access.actor.id,
                createdAt: now,
            })
            .returning();
        const [collection] = await tx
            .insert(surveyCollections)
            .values({
                kind: 'reflection',
                launchKey: input.launchKey,
                assignmentId: review.assignment.id,
                assignmentSnapshot: snapshot,
                name: `${review.project.name} · Talde-lanaren balorazioa`,
                versionId: version.id,
                classId: parent.id,
                className: parent.name,
                collectionYear: review.project.collectionYear ?? parent.year,
                groupIds: [],
                projectId: review.project.id,
                originProjectId: review.project.id,
                projectName: review.project.name,
                academicPeriod:
                    review.project.academicPeriod ?? academicPeriod(),
                createdBy: review.access.actor.id,
                launchedAt: now,
            })
            .returning();
        await tx.insert(surveyParticipants).values(
            snapshot.teams.flatMap((team) =>
                team.members.map(({ studentId, studentName, snapshot }) => ({
                    surveyId: collection.id,
                    studentId,
                    studentName,
                    snapshot,
                    addedAt: now,
                    addedBy: review.access.actor.id,
                })),
            ),
        );
        const previousId = review.project.surveySettings?.activeSurveyId;
        if (previousId) {
            const previous = await tx.query.surveyCollections.findFirst({
                where: eq(surveyCollections.id, previousId),
            });
            if (previous?.kind === 'preparation')
                await tx
                    .update(surveyCollections)
                    .set({ closedAt: now })
                    .where(eq(surveyCollections.id, previousId));
        }
        await tx
            .update(projects)
            .set({
                surveySettings: {
                    ...review.project.surveySettings,
                    activeSurveyId: collection.id,
                },
            })
            .where(eq(projects.id, review.project.id));
        return collection.id;
    });
}
export function reflectionDistributions(answers: QuestionAnswers[]) {
    return agreementKeys.map((key) => ({
        key,
        ratings: [1, 2, 3, 4, 5].map(
            (rating) => answers.filter((a) => a[key] === rating).length,
        ),
        valid: answers.filter((a) => typeof a[key] === 'number').length,
        cannotAssess: answers.filter((a) => a[key] === 'cannot_assess').length,
        didNotParticipate: answers.filter(
            (a) => a[key] === 'did_not_participate',
        ).length,
        unknown: answers.filter((a) => a[key] == null).length,
    }));
}
export async function studentReflections(
    store: DataSession,
    access: TeacherAccess,
    studentId: number,
) {
    access = (await currentTeacher(store, access.actor)).access;
    requireStudent(access, studentId);
    return store
        .select({ survey: surveyCollections, response: surveyResponses })
        .from(surveyResponses)
        .innerJoin(
            surveyCollections,
            eq(surveyCollections.id, surveyResponses.surveyId),
        )
        .where(
            and(
                eq(surveyResponses.studentId, studentId),
                eq(surveyCollections.kind, 'reflection'),
                surveyVisibility(store, access),
            ),
        )
        .orderBy(desc(surveyResponses.submittedAt));
}
