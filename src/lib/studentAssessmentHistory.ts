import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { assessments, deletedProjectSources, projects } from '../../db/schema';
import { requireStudent, type TeacherAccess } from './access';
import { isSkillAssessmentVersion } from './skills';
import type { DataSession } from './studentIdentity';
import type { SelfAssessment } from './studentReport';

export interface ProjectSelfAssessment {
    id: number;
    name: string;
    createdAt: string | null;
    values: SelfAssessment;
}

export async function studentProjectAssessments(
    db: DataSession,
    access: TeacherAccess,
    studentId: number,
): Promise<ProjectSelfAssessment[]> {
    requireStudent(access, studentId);
    const projectId = sql<
        number | null
    >`coalesce(${projects.id}, ${deletedProjectSources.id})`;
    const createdAt = sql<
        string | null
    >`coalesce(${projects.createdAt}, ${deletedProjectSources.createdAt})`;
    const rows = await db
        .select({
            projectId,
            name: sql<
                string | null
            >`coalesce(${projects.name}, ${deletedProjectSources.name})`,
            createdAt,
            values: assessments.data,
            version: assessments.questionnaireVersion,
        })
        .from(assessments)
        .leftJoin(projects, eq(projects.id, assessments.projectId))
        .leftJoin(
            deletedProjectSources,
            and(
                isNull(assessments.projectId),
                sql`exists (
                    select 1
                    from json_each(${deletedProjectSources.retainedRecords}, '$.assessmentIds')
                    where value = ${assessments.id}
                )`,
            ),
        )
        .where(
            and(
                eq(assessments.studentId, studentId),
                isNull(assessments.withdrawnAt),
            ),
        )
        .orderBy(
            asc(sql`julianday(${createdAt})`),
            asc(projectId),
            desc(sql`julianday(${assessments.submittedAt})`),
            desc(assessments.id),
        );

    // The ordering puts each project's latest comparable assessment first.
    const history = new Map<number, ProjectSelfAssessment>();
    for (const row of rows) {
        if (
            row.projectId === null ||
            row.name === null ||
            history.has(row.projectId) ||
            !isSkillAssessmentVersion(row.version)
        )
            continue;
        history.set(row.projectId, {
            id: row.projectId,
            name: row.name,
            createdAt: row.createdAt,
            values: row.values,
        });
    }
    return [...history.values()];
}
