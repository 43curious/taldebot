import {
    and,
    desc,
    eq,
    exists,
    gt,
    inArray,
    isNotNull,
    isNull,
    ne,
    notExists,
    or,
    sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import {
    assignmentMembers,
    confirmedAssignments,
    enrollments,
    projects,
    teamDrafts,
    teams,
} from '../../db/schema';
import { projectFilter, requireClass, type TeacherAccess } from './access';
import type { AppDatabase } from './db';
import { loadSurveyCards } from './surveyIndex';

export async function loadReflectionIndex(
    db: AppDatabase,
    access: TeacherAccess,
    classId?: number,
) {
    if (classId === undefined) return { collections: [], ready: [] };
    requireClass(access, classId);
    const enrolled = db
        .select({ id: enrollments.studentId })
        .from(enrollments)
        .where(
            and(eq(enrollments.classId, classId), isNull(enrollments.endedAt)),
        );
    const fromClass = eq(
        sql<number>`json_extract(${projects.audienceSnapshot}, '$.classId')`,
        classId,
    );
    const newer = alias(confirmedAssignments, 'newer_assignment');
    const latestAssignment = and(
        eq(confirmedAssignments.projectId, projects.id),
        notExists(
            db
                .select({ id: newer.id })
                .from(newer)
                .where(
                    and(
                        eq(newer.projectId, projects.id),
                        gt(newer.revision, confirmedAssignments.revision),
                    ),
                ),
        ),
    );
    const assignmentMatches = exists(
        db
            .select({ id: assignmentMembers.id })
            .from(assignmentMembers)
            .where(
                and(
                    eq(assignmentMembers.assignmentId, confirmedAssignments.id),
                    inArray(assignmentMembers.studentId, enrolled),
                ),
            ),
    );

    // Imported drafts have no membership rows. Match their saved allocation against the current class.
    const legacyMatches = exists(
        db
            .select({ id: teamDrafts.id })
            .from(teamDrafts)
            .where(
                and(
                    eq(teamDrafts.projectId, projects.id),
                    eq(teamDrafts.source, 'legacy-draft'),
                    exists(
                        db
                            .select({ id: teams.id })
                            .from(teams)
                            .where(
                                and(
                                    eq(teams.projectId, projects.id),
                                    eq(teams.draftId, teamDrafts.id),
                                ),
                            ),
                    ),
                    or(
                        fromClass,
                        sql`exists (
            select 1 from json_each(${teamDrafts.allocation}) team
            join json_each(team.value, '$.studentIds') member
            where member.value in (${enrolled})
        )`,
                    ),
                ),
            ),
    );

    const [collections, candidates] = await Promise.all([
        loadSurveyCards(db, access, { classId, kind: 'reflection' }),
        db
            .select({
                id: projects.id,
                name: projects.name,
                assignmentId: confirmedAssignments.id,
            })
            .from(projects)
            .leftJoin(confirmedAssignments, latestAssignment)
            .where(
                and(
                    projectFilter(access),
                    or(
                        isNull(projects.status),
                        ne(projects.status, 'archived'),
                    ),
                    or(
                        isNull(projects.archivedAt),
                        eq(projects.archivedAt, ''),
                    ),
                    or(
                        and(
                            isNotNull(confirmedAssignments.id),
                            or(fromClass, assignmentMatches),
                        ),
                        and(isNull(confirmedAssignments.id), legacyMatches),
                    ),
                ),
            )
            .orderBy(desc(projects.createdAt)),
    ]);
    const open = new Set(
        collections
            .filter((collection) => !collection.closedAt)
            .map((collection) => collection.assignmentId),
    );
    return {
        collections,
        ready: candidates.filter(
            ({ assignmentId }) =>
                assignmentId === null || !open.has(assignmentId),
        ),
    };
}
