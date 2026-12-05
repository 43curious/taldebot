import { and, eq, inArray, isNull, desc } from 'drizzle-orm';
import { z } from 'zod';
import {
    projects,
    students,
    responses,
    enrollments,
    classes,
    studentRecords,
    questionnaires,
    questionnaireVersions,
    surveyCollections,
    surveyParticipants,
    surveyResponses,
    confirmedAssignments,
} from '../../db/schema';
import {
    currentTeacher,
    requireProject,
    requireStudent,
    requireClass,
    type TeacherAccess,
} from './access';
import type { AppDatabase } from './db';
import type { DataSession } from './studentIdentity';
import { academicPeriod } from './studentIdentity';
import { InputError, positiveId } from './input';
import { isArchivedProject } from './projectLifecycle';
import { questionnaireSchema, type Question } from './questionnaires';
import { rubricSchema } from './reflectionRubric';

export type SurveyPhase = 'preparation' | 'reflection';
export type ProjectSurveySettings = {
    evaluationOnly?: { classId: number };
    preparationQuestions?: Question[];
    reflectionQuestions?: Question[];
    activeSurveyId?: number;
};
export const projectQuestionsSchema = questionnaireSchema
    .pick({ questions: true })
    .extend({
        projectId: positiveId,
        phase: z.enum(['preparation', 'reflection']),
    })
    .superRefine(({ questions, phase }, ctx) => {
        const allowed =
            phase === 'preparation'
                ? ['skill', 'preference', 'collaboration', 'text']
                : [
                      'agreement',
                      'self-rating',
                      'peer-rating',
                      'skill',
                      'self-score',
                      'peer-score',
                      'self-comment',
                      'peer-comment',
                      'activity-collaboration',
                      'reflection-choice',
                      'reflection-text',
                      'text',
                  ];
        if (questions.some((q) => !allowed.includes(q.type)))
            ctx.addIssue({
                code: 'custom',
                message: 'Galdera mota hau ez da fase honetakoa.',
            });
        if (phase === 'reflection') {
            const scores = questions.filter(
                (q) => q.type === 'self-score' || q.type === 'peer-score',
            );
            if (
                scores.length === 1 ||
                (scores.length &&
                    questions.some(
                        (q) =>
                            q.type === 'self-rating' ||
                            q.type === 'peer-rating',
                    ))
            )
                ctx.addIssue({
                    code: 'custom',
                    message:
                        'Auto- eta koebaluazio orokorrak batera erabili behar dira, 1–10 eskalan.',
                });
            const comments = questions.filter(
                (q) => q.type === 'self-comment' || q.type === 'peer-comment',
            );
            if (comments.length === 1 || (comments.length && !scores.length))
                ctx.addIssue({
                    code: 'custom',
                    message:
                        'Norberari eta kideei buruzko iruzkinak batera erabili behar dira, 1–10 balorazioekin.',
                });
            const self = questions.filter((q) => q.type === 'self-rating');
            const peers = questions.filter((q) => q.type === 'peer-rating');
            if (
                self.length &&
                !rubricSchema.safeParse(
                    self.map((q) => ({
                        criterion: q.criterion,
                        weight: q.weight,
                    })),
                ).success
            )
                ctx.addIssue({
                    code: 'custom',
                    message: 'Errubrikaren pisuen baturak %100 izan behar du.',
                });
            if (
                self.length !== peers.length ||
                self.some(
                    (q) =>
                        q.key !== `self_${q.criterion}` ||
                        !peers.some(
                            (p) =>
                                p.criterion === q.criterion &&
                                p.key === `peer_${p.criterion}` &&
                                p.weight === q.weight,
                        ),
                )
            )
                ctx.addIssue({
                    code: 'custom',
                    message:
                        'Auto- eta koebaluazioak irizpide eta pisu berberak behar dituzte.',
                });
        }
    });

export async function projectQuestionContext(
    store: DataSession,
    access: TeacherAccess,
    projectId: number,
) {
    const current = (await currentTeacher(store, access.actor)).access;
    requireProject(current, projectId);
    const project = await store.query.projects.findFirst({
        where: eq(projects.id, projectId),
    });
    if (!project || isArchivedProject(project))
        throw new InputError('Proiektua ez dago erabilgarri.', 410);
    return { project, access: current };
}

export async function projectSurveyClass(
    store: DataSession,
    access: TeacherAccess,
    project: typeof projects.$inferSelect,
) {
    const participants = await store.query.students.findMany({
        where: eq(students.projectId, project.id),
    });
    const ids = participants.flatMap((p) =>
        p.studentRecordId ? [p.studentRecordId] : [],
    );
    const membership = await store.query.enrollments.findMany({
        where: and(
            inArray(enrollments.studentId, ids),
            isNull(enrollments.endedAt),
        ),
        orderBy: desc(enrollments.id),
    });
    const classId =
        project.surveySettings?.evaluationOnly?.classId ??
        project.audienceSnapshot?.classId ??
        membership.find(
            (e) =>
                e.classId &&
                (access.actor.role === 'master' ||
                    access.classIds.has(e.classId)),
        )?.classId;
    if (!classId)
        throw new InputError(
            'Lotu proiektuko ikasleak klase bati inkesta ireki aurretik.',
            409,
        );
    requireClass(access, classId);
    const parent = await store.query.classes.findFirst({
        where: eq(classes.id, classId),
    });
    if (!parent) throw new InputError('Klasea ez dago erabilgarri.', 409);
    return { parent, participants, membership };
}

// Preparation edits become the code's questionnaire only while no answers have been collected.
export async function saveProjectQuestions(
    db: AppDatabase,
    access: TeacherAccess,
    raw: z.input<typeof projectQuestionsSchema>,
) {
    const input = projectQuestionsSchema.parse(raw);
    return db.transaction(async (tx) => {
        const { project, access: current } = await projectQuestionContext(
            tx,
            access,
            input.projectId,
        );
        const settings = project.surveySettings ?? {};
        if (input.phase === 'reflection') {
            await tx
                .update(projects)
                .set({
                    surveySettings: {
                        ...settings,
                        reflectionQuestions: input.questions,
                    },
                })
                .where(eq(projects.id, project.id));
            return;
        }
        if (settings.evaluationOnly)
            throw new InputError(
                'Jarduera hau ebaluaziorako bakarrik da.',
                409,
            );
        const active = settings.activeSurveyId
            ? await tx.query.surveyCollections.findFirst({
                  where: eq(surveyCollections.id, settings.activeSurveyId),
              })
            : undefined;
        if (active?.kind === 'reflection')
            throw new InputError(
                'Proiektua ebaluazio-fasean dago; aurreko inkesta historian mantentzen da.',
                409,
            );
        const [legacy, collected] = await Promise.all([
            tx.query.responses.findFirst({
                where: eq(responses.projectId, project.id),
            }),
            active
                ? tx.query.surveyResponses.findFirst({
                      where: eq(surveyResponses.surveyId, active.id),
                  })
                : undefined,
        ]);
        if (legacy || collected)
            throw new InputError(
                'Aurreko inkestak erantzunak ditu. Galderak finkatuta daude, jasotako erantzunak errespetatzeko.',
                409,
            );
        const { parent, participants, membership } = await projectSurveyClass(
            tx,
            current,
            project,
        );
        const eligible = participants.filter((p) => !p.isExcluded);
        const people = await tx.query.studentRecords.findMany({
            where: inArray(
                studentRecords.id,
                eligible.flatMap((p) =>
                    p.studentRecordId ? [p.studentRecordId] : [],
                ),
            ),
        });
        if (
            !eligible.length ||
            eligible.some(
                (p) =>
                    !people.some(
                        (person) =>
                            person.id === p.studentRecordId &&
                            !person.needsReview,
                    ),
            )
        )
            throw new InputError(
                'Berrikusi proiektuko ikasleen identitateak.',
                409,
            );
        people.forEach((person) => requireStudent(current, person.id));
        const now = new Date().toISOString();
        const [definition] = await tx
            .insert(questionnaires)
            .values({
                name: `${project.name} · Aurretik`,
                createdBy: current.actor.id,
                createdAt: now,
            })
            .returning();
        const [version] = await tx
            .insert(questionnaireVersions)
            .values({
                questionnaireId: definition.id,
                version: 1,
                questions: input.questions,
                createdBy: current.actor.id,
                createdAt: now,
            })
            .returning();
        const [survey] = await tx
            .insert(surveyCollections)
            .values({
                kind: 'preparation',
                name: `${project.name} · Taldeak osatu aurretik`,
                versionId: version.id,
                classId: parent.id,
                className: parent.name,
                collectionYear: project.collectionYear ?? parent.year,
                groupIds: [],
                projectId: project.id,
                originProjectId: project.id,
                projectName: project.name,
                academicPeriod: project.academicPeriod ?? academicPeriod(),
                createdBy: current.actor.id,
                launchedAt: now,
            })
            .returning();
        await tx.insert(surveyParticipants).values(
            people.map((person) => ({
                surveyId: survey.id,
                studentId: person.id,
                studentName: person.name,
                addedAt: now,
                addedBy: current.actor.id,
                snapshot: {
                    className:
                        membership.find((e) => e.studentId === person.id)
                            ?.className ?? parent.name,
                    year: parent.year,
                    division: null,
                    groupIds: [],
                    groupNames: [],
                },
            })),
        );
        if (active)
            await tx
                .update(surveyCollections)
                .set({ closedAt: now })
                .where(eq(surveyCollections.id, active.id));
        await tx
            .update(projects)
            .set({
                surveySettings: {
                    ...settings,
                    preparationQuestions: input.questions,
                    activeSurveyId: survey.id,
                },
            })
            .where(eq(projects.id, project.id));
    });
}

export async function activateProjectEvaluation(
    db: AppDatabase,
    access: TeacherAccess,
    projectId: number,
) {
    const { project, access: current } = await projectQuestionContext(
        db,
        access,
        projectId,
    );
    const { parent } = await projectSurveyClass(db, current, project);
    const assignments = await db.query.confirmedAssignments.findMany({
        where: eq(confirmedAssignments.projectId, project.id),
        orderBy: desc(confirmedAssignments.revision),
        limit: 1,
    });
    if (!assignments[0])
        throw new InputError(
            'Berretsi taldeak ebaluazioa aktibatu aurretik.',
            409,
        );
    const existing = await db.query.surveyCollections.findFirst({
        where: and(
            eq(surveyCollections.projectId, project.id),
            eq(surveyCollections.kind, 'reflection'),
            isNull(surveyCollections.closedAt),
        ),
        orderBy: desc(surveyCollections.launchedAt),
    });
    if (existing) {
        if (existing.assignmentId !== assignments[0].id)
            throw new InputError(
                'Beste esleipen baten ebaluazioa irekita dago. Itxi lehenik.',
                409,
            );
        const { requireSurvey, requireOpenSurvey } =
            await import('./surveyCollections');
        await db.transaction(async (tx) => {
            const context = await requireSurvey(tx, current, existing.id);
            await requireOpenSurvey(tx, context.survey);
            const latest = await tx.query.projects.findFirst({
                where: eq(projects.id, project.id),
            });
            if (!latest || isArchivedProject(latest))
                throw new InputError('Proiektua ez dago erabilgarri.', 410);
            if (
                latest.surveySettings?.activeSurveyId &&
                latest.surveySettings.activeSurveyId !== existing.id
            )
                await tx
                    .update(surveyCollections)
                    .set({ closedAt: new Date().toISOString() })
                    .where(
                        and(
                            eq(
                                surveyCollections.id,
                                latest.surveySettings.activeSurveyId,
                            ),
                            eq(surveyCollections.projectId, project.id),
                            eq(surveyCollections.kind, 'preparation'),
                        ),
                    );
            await tx
                .update(projects)
                .set({
                    surveySettings: {
                        ...latest.surveySettings,
                        activeSurveyId: existing.id,
                    },
                })
                .where(eq(projects.id, project.id));
        });
        return existing.id;
    }
    const { launchReflection } = await import('./reflections');
    return launchReflection(db, current, {
        projectId,
        assignmentId: assignments[0].id,
        classId: parent.id,
        launchKey: crypto.randomUUID(),
    });
}
