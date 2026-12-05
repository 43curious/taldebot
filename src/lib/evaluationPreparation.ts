import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import {
    assessments,
    surveyCollections,
    surveyResponses,
    questionnaireVersions,
    responses,
    students,
} from '../../db/schema';
import type { DataSession } from './studentIdentity';
import { projectDefaultQuestions } from './degreeCompetences';
import { evaluationScore } from './moduleEvaluation';
import { skillGroups } from './skills';
import type { ReflectionAssignment } from './reflectionQuestionnaire';
import type { AssessmentValues } from './trackingTypes';
import type { ProjectSurveySettings } from './projectQuestionnaires';

export async function preparationQuestions(
    store: DataSession,
    project: {
        id: number;
        audienceSnapshot: { classId: number } | null;
        surveySettings: Pick<
            ProjectSurveySettings,
            'evaluationOnly' | 'preparationQuestions'
        > | null;
    },
) {
    if (project.surveySettings?.evaluationOnly) return [];
    const collection = await store.query.surveyCollections.findFirst({
        where: and(
            eq(surveyCollections.projectId, project.id),
            eq(surveyCollections.originProjectId, project.id),
            eq(surveyCollections.kind, 'preparation'),
        ),
        orderBy: desc(surveyCollections.launchedAt),
    });
    const version = collection
        ? await store.query.questionnaireVersions.findFirst({
              where: eq(questionnaireVersions.id, collection.versionId),
          })
        : undefined;
    return (
        version?.questions ??
        project.surveySettings?.preparationQuestions ??
        (await projectDefaultQuestions(store, project))
    );
}

type InitialAssessment = NonNullable<
    ReflectionAssignment['teams'][number]['members'][number]['initialAssessment']
>;
const skillValues = (data: AssessmentValues) =>
    Object.fromEntries(
        skillGroups.flatMap((group) =>
            Object.entries(data[group.key]).map(([key, value]) => [
                `${group.prefix}_${key}`,
                evaluationScore(value),
            ]),
        ),
    );

const assessmentTime = (value: string | null) =>
    value === null
        ? -Infinity
        : Date.parse(
              value.includes('T') ? value : `${value.replace(' ', 'T')}Z`,
          );

// Freeze only the beginning of this module, never a later update or another project's profile.
export async function initialModuleAssessments(
    store: DataSession,
    projectId: number,
    ids: number[],
    before: string,
) {
    const baselines = new Map<number, InitialAssessment>();
    if (!ids.length) return baselines;
    const collections = await store.query.surveyCollections.findMany({
        where: and(
            eq(surveyCollections.projectId, projectId),
            eq(surveyCollections.originProjectId, projectId),
            eq(surveyCollections.kind, 'preparation'),
        ),
    });
    const collected = collections.length
        ? await store.query.surveyResponses.findMany({
              where: and(
                  inArray(
                      surveyResponses.surveyId,
                      collections.map((s) => s.id),
                  ),
                  inArray(surveyResponses.studentId, ids),
              ),
              orderBy: [
                  asc(surveyResponses.submittedAt),
                  asc(surveyResponses.id),
              ],
          })
        : [];
    const legacy = await store.query.assessments.findMany({
        where: and(
            eq(assessments.projectId, projectId),
            inArray(assessments.studentId, ids),
            inArray(assessments.source, ['legacy-survey', 'project-survey']),
        ),
        orderBy: [asc(assessments.submittedAt), asc(assessments.id)],
    });
    const rawLegacy = await store
        .select({ response: responses, studentId: students.studentRecordId })
        .from(responses)
        .innerJoin(students, eq(responses.studentId, students.id))
        .where(
            and(
                eq(responses.projectId, projectId),
                eq(students.projectId, projectId),
                inArray(students.studentRecordId, ids),
            ),
        );
    const linked = new Set(legacy.map((row) => row.legacyResponseId));
    const versions = collected.length
        ? await store.query.questionnaireVersions.findMany({
              where: inArray(questionnaireVersions.id, [
                  ...new Set(collected.map((row) => row.versionId)),
              ]),
          })
        : [];
    const candidates = [
        ...collected
            .filter((row) =>
                versions
                    .find((v) => v.id === row.versionId)
                    ?.questions.some((q) => q.type === 'skill'),
            )
            .map((row) => ({
                studentId: row.studentId,
                submittedAt: row.submittedAt,
                values: Object.fromEntries(
                    (
                        versions.find((v) => v.id === row.versionId)
                            ?.questions ?? []
                    )
                        .filter((q) => q.type === 'skill')
                        .map((q) => [
                            q.key,
                            evaluationScore(row.answers[q.key]),
                        ]),
                ),
            })),
        ...legacy
            .filter((row) => !row.withdrawnAt)
            .map((row) => ({
                studentId: row.studentId,
                submittedAt: row.submittedAt,
                values: skillValues(row.data),
            })),
        ...rawLegacy.flatMap(({ response, studentId }) =>
            studentId === null || linked.has(response.id)
                ? []
                : [
                      {
                          studentId,
                          submittedAt: response.completedAt,
                          values: skillValues(response),
                      },
                  ],
        ),
    ]
        .filter((row) => assessmentTime(row.submittedAt) <= Date.parse(before))
        .sort(
            (a, b) =>
                assessmentTime(a.submittedAt) - assessmentTime(b.submittedAt),
        );
    for (const candidate of candidates)
        if (!baselines.has(candidate.studentId))
            baselines.set(candidate.studentId, {
                values: candidate.values,
                submittedAt: candidate.submittedAt,
            });
    return baselines;
}
