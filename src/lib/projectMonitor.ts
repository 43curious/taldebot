import { and, eq, exists, getTableColumns, sql } from 'drizzle-orm';
import {
    confirmedAssignments,
    projects,
    responses,
    students,
} from '../../db/schema';
import { requireProject, type TeacherAccess } from './access';
import type { AppDatabase } from './db';

export async function loadProjectMonitor(
    db: AppDatabase,
    access: TeacherAccess,
    projectId: number,
) {
    requireProject(access, projectId);
    const projectScope = eq(projects.id, projectId);
    // Evaluation-only projects redirect without reading the preparation roster.
    const hasRoster = exists(
        db
            .select({ id: projects.id })
            .from(projects)
            .where(
                and(
                    projectScope,
                    sql`json_type(${projects.surveySettings}, '$.evaluationOnly') IS NOT 'object'`,
                ),
            ),
    );
    const [[project], allStudents, responseEntries] = await db.batch([
        db
            .select({
                ...getTableColumns(projects),
                confirmed: exists(
                    db
                        .select({ id: confirmedAssignments.id })
                        .from(confirmedAssignments)
                        .where(eq(confirmedAssignments.projectId, projectId)),
                ).mapWith(Boolean),
            })
            .from(projects)
            .where(projectScope)
            .limit(1),
        db.query.students.findMany({
            where: and(eq(students.projectId, projectId), hasRoster),
            orderBy: (row, { asc }) => [asc(row.name)],
        }),
        db
            .select({
                studentId: responses.studentId,
                entryProvenance: responses.entryProvenance,
                completedAt: responses.completedAt,
            })
            .from(responses)
            .where(and(eq(responses.projectId, projectId), hasRoster)),
    ]);
    return { project, allStudents, responseEntries };
}
