import { and, desc, eq, isNull, notInArray, or, sql } from 'drizzle-orm';
import {
    questionnaires,
    questionnaireVersions,
    surveyCollections,
    surveyParticipants,
    surveyResponses,
} from '../../db/schema';
import { isMaster, type TeacherAccess } from './access';
import type { AppDatabase } from './db';
import { surveyVisibility } from './surveyCollections';

export async function loadSurveyCards(
    db: AppDatabase,
    access: TeacherAccess,
    {
        classId,
        kind,
        all = false,
    }: { classId?: number; kind?: 'reflection'; all?: boolean },
) {
    if (!all && classId === undefined) return [];
    return db
        .select({
            id: surveyCollections.id,
            name: surveyCollections.name,
            className: surveyCollections.className,
            academicPeriod: surveyCollections.academicPeriod,
            kind: surveyCollections.kind,
            assignmentId: surveyCollections.assignmentId,
            projectName: surveyCollections.projectName,
            originProjectId: surveyCollections.originProjectId,
            revision: sql<
                number | null
            >`json_extract(${surveyCollections.assignmentSnapshot}, '$.revision')`,
            launchedAt: surveyCollections.launchedAt,
            closedAt: surveyCollections.closedAt,
            total: db.$count(
                surveyParticipants,
                eq(surveyParticipants.surveyId, surveyCollections.id),
            ),
            completed: db.$count(
                surveyResponses,
                eq(surveyResponses.surveyId, surveyCollections.id),
            ),
        })
        .from(surveyCollections)
        .where(
            and(
                surveyVisibility(db, access),
                classId !== undefined && !all
                    ? eq(surveyCollections.classId, classId)
                    : undefined,
                kind ? eq(surveyCollections.kind, kind) : undefined,
                // A project's team survey is followed from the project.
                or(
                    eq(surveyCollections.kind, 'reflection'),
                    isNull(surveyCollections.projectId),
                ),
            ),
        )
        .orderBy(desc(surveyCollections.launchedAt));
}

export async function launchablePreparationVersions(
    db: AppDatabase,
    access: TeacherAccess,
) {
    const versions = await db
        .select({
            id: questionnaireVersions.id,
            questionnaireId: questionnaires.id,
            name: questionnaires.name,
            version: questionnaireVersions.version,
        })
        .from(questionnaireVersions)
        .innerJoin(
            questionnaires,
            eq(questionnaires.id, questionnaireVersions.questionnaireId),
        )
        .where(
            and(
                isMaster(access)
                    ? undefined
                    : eq(questionnaires.createdBy, access.actor.id),
                notInArray(
                    questionnaires.id,
                    db
                        .select({ id: questionnaireVersions.questionnaireId })
                        .from(questionnaireVersions)
                        .innerJoin(
                            surveyCollections,
                            eq(
                                surveyCollections.versionId,
                                questionnaireVersions.id,
                            ),
                        )
                        .where(eq(surveyCollections.kind, 'reflection')),
                ),
                sql`not exists (
            select 1 from json_each(${questionnaireVersions.questions}) question
            where json_extract(question.value, '$.type') = 'agreement'
        )`,
            ),
        )
        .orderBy(desc(questionnaireVersions.version));
    return [
        ...new Map(
            versions
                .reverse()
                .map((version) => [version.questionnaireId, version]),
        ).values(),
    ];
}
