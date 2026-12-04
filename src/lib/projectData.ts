import {
    and,
    count,
    desc,
    eq,
    exists,
    getTableColumns,
    inArray,
    isNotNull,
    sql,
} from 'drizzle-orm';
import {
    confirmedAssignments,
    projects,
    students,
    responses,
    teams,
    surveyCollections,
    surveyParticipants,
    surveyResponses,
} from '../../db/schema';
import type { AppDatabase } from './db';
import { isMaster, projectFilter, type TeacherAccess } from './access';
import { scoredSkills } from './skills';
import type { AssessmentValues } from './trackingTypes';

// Teacher-made evaluation projects use their confirmed assignment instead of a preparation roster.
export function projectRosterExists(db: AppDatabase, projectId: number) {
    return exists(
        db
            .select({ id: projects.id })
            .from(projects)
            .where(
                and(
                    eq(projects.id, projectId),
                    sql`json_type(${projects.surveySettings}, '$.evaluationOnly') IS NOT 'object'`,
                ),
            ),
    );
}

export async function loadDashboard(db: AppDatabase, access?: TeacherAccess) {
    const projectIds =
        access && !isMaster(access) ? [...access.projectIds] : undefined;
    const savedTeamProjects = db
        .selectDistinct({ projectId: teams.projectId })
        .from(teams)
        .where(projectIds ? inArray(teams.projectId, projectIds) : undefined)
        .as('saved_team_projects');
    // Load card status alongside the grouped roster counts to avoid a second remote round trip.
    const [cards, counts] = await Promise.all([
        db
            .select({
                ...getTableColumns(projects),
                hasAssignment: exists(
                    db
                        .select({ id: confirmedAssignments.id })
                        .from(confirmedAssignments)
                        .where(eq(confirmedAssignments.projectId, projects.id)),
                ).mapWith(Boolean),
                hasSavedTeams: isNotNull(savedTeamProjects.projectId).mapWith(
                    Boolean,
                ),
                survey: {
                    id: surveyCollections.id,
                    kind: surveyCollections.kind,
                    closedAt: surveyCollections.closedAt,
                },
                audience: db.$count(
                    surveyParticipants,
                    eq(surveyParticipants.surveyId, surveyCollections.id),
                ),
                answered: db.$count(
                    surveyResponses,
                    eq(surveyResponses.surveyId, surveyCollections.id),
                ),
            })
            .from(projects)
            .leftJoin(
                savedTeamProjects,
                eq(savedTeamProjects.projectId, projects.id),
            )
            .leftJoin(
                surveyCollections,
                and(
                    eq(surveyCollections.projectId, projects.id),
                    eq(
                        surveyCollections.id,
                        sql<number>`json_extract(${projects.surveySettings}, '$.activeSurveyId')`,
                    ),
                ),
            )
            .where(access ? projectFilter(access) : undefined)
            .orderBy(desc(projects.createdAt)),
        db
            .select({
                projectId: students.projectId,
                total: sql<number>`sum(case when coalesce(${students.isExcluded}, 0) = 0 then 1 else 0 end)`,
                completed: sql<number>`sum(case when ${students.hasCompleted} = 1 and coalesce(${students.isExcluded}, 0) = 0 then 1 else 0 end)`,
            })
            .from(students)
            .where(
                projectIds
                    ? inArray(students.projectId, projectIds)
                    : undefined,
            )
            .groupBy(students.projectId),
    ]);
    const byProject = new Map(counts.map((count) => [count.projectId, count]));
    return cards.map(({ survey, audience, answered, ...project }) => {
        const count = byProject.get(project.id);
        const totalStudents = count?.total ?? 0;
        const completedStudents = count?.completed ?? 0;
        return {
            ...project,
            active: survey
                ? { survey, total: audience, completed: answered }
                : undefined,
            totalStudents,
            completedStudents,
            percentage: totalStudents
                ? Math.round((completedStudents / totalStudents) * 100)
                : 0,
        };
    });
}

export async function loadSurveyCounts(db: AppDatabase, ids: number[]) {
    if (!ids.length)
        return new Map<number, { total: number; completed: number }>();
    const [audience, completed] = await Promise.all([
        db
            .select({ surveyId: surveyParticipants.surveyId, total: count() })
            .from(surveyParticipants)
            .where(inArray(surveyParticipants.surveyId, ids))
            .groupBy(surveyParticipants.surveyId),
        db
            .select({ surveyId: surveyResponses.surveyId, total: count() })
            .from(surveyResponses)
            .where(inArray(surveyResponses.surveyId, ids))
            .groupBy(surveyResponses.surveyId),
    ]);
    const byAudience = new Map(
        audience.map(({ surveyId, total }) => [surveyId, total]),
    );
    const byCompleted = new Map(
        completed.map(({ surveyId, total }) => [surveyId, total]),
    );
    return new Map(
        ids.map((id) => [
            id,
            {
                total: byAudience.get(id) ?? 0,
                completed: byCompleted.get(id) ?? 0,
            },
        ]),
    );
}

export async function loadSurveyProgress(db: AppDatabase, ids: number[]) {
    if (!ids.length)
        return new Map<
            number,
            {
                survey: typeof surveyCollections.$inferSelect;
                total: number;
                completed: number;
            }
        >();
    const [surveys, counts] = await Promise.all([
        db.query.surveyCollections.findMany({
            where: inArray(surveyCollections.id, ids),
        }),
        loadSurveyCounts(db, ids),
    ]);
    return new Map(
        surveys.map((survey) => [
            survey.id,
            {
                survey,
                total: counts.get(survey.id)?.total ?? 0,
                completed: counts.get(survey.id)?.completed ?? 0,
            },
        ]),
    );
}

// Preserve the first matching row used by the former .find() lookups.
export function indexResponses<
    Row extends Pick<typeof responses.$inferSelect, 'studentId'>,
>(records: Row[]) {
    const index = new Map<number | null, Row>();
    for (const response of records) {
        if (!index.has(response.studentId))
            index.set(response.studentId, response);
    }
    return index;
}

export function teamMembers(
    participants: (typeof students.$inferSelect)[],
    records: Pick<
        typeof responses.$inferSelect,
        'studentId' | keyof AssessmentValues
    >[],
    savedAssessments = new Map<number, AssessmentValues>(),
) {
    const responsesByStudent = indexResponses(records);
    return new Map(
        participants.map((student) => {
            const response =
                savedAssessments.get(student.id) ??
                responsesByStudent.get(student.id);
            const topSkills = response
                ? scoredSkills(response)
                      .filter(
                          (skill) =>
                              skill.category !== 'skillsSoft' &&
                              skill.val !== undefined,
                      )
                      .sort((a, b) => b.val! - a.val!)
                      .slice(0, 3)
                : [];
            return [student.id, { ...student, topSkills }];
        }),
    );
}
export type TeamMember =
    ReturnType<typeof teamMembers> extends Map<number, infer Member>
        ? Member
        : never;
