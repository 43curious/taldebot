import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import {
    confirmedAssignments,
    projects,
    students,
    teamDrafts,
    teams,
} from '../../db/schema';
import { requireProject, type TeacherAccess } from './access';
import type { AppDatabase } from './db';
import { projectRosterExists } from './projectData';

const versions = ['v1', 'v2'] as const;
type TeamVersion = (typeof versions)[number];

export async function loadSavedTeamPage(
    db: AppDatabase,
    access: TeacherAccess,
    projectId: number,
    requestedVersion: string | null,
) {
    requireProject(access, projectId);
    const explicit =
        requestedVersion === 'v1' || requestedVersion === 'v2'
            ? requestedVersion
            : undefined;
    const hasRoster = projectRosterExists(db, projectId);
    const supported = and(
        eq(teams.projectId, projectId),
        inArray(teams.algorithmVersion, versions),
        hasRoster,
    );
    // Select the supported version in SQL so the teams and their draft can share the batch.
    const preferred = db
        .select({ version: teams.algorithmVersion })
        .from(teams)
        .where(supported)
        .orderBy(desc(teams.algorithmVersion))
        .limit(1);
    const teamScope = and(
        supported,
        eq(
            teams.algorithmVersion,
            explicit ?? sql<TeamVersion>`coalesce((${preferred}), 'v2')`,
        ),
    );
    const currentDraftId = db
        .select({ id: teams.draftId })
        .from(teams)
        .where(teamScope)
        .orderBy(asc(teams.teamNumber), asc(teams.id))
        .limit(1);

    const [
        project,
        savedVersions,
        projectTeams,
        participants,
        currentDraft,
        confirmed,
    ] = await db.batch([
        db.query.projects.findFirst({ where: eq(projects.id, projectId) }),
        db
            .selectDistinct({ version: teams.algorithmVersion })
            .from(teams)
            .where(supported),
        db.query.teams.findMany({
            where: teamScope,
            orderBy: [asc(teams.teamNumber), asc(teams.id)],
        }),
        db.query.students.findMany({
            where: and(eq(students.projectId, projectId), hasRoster),
            orderBy: asc(students.id),
        }),
        db.query.teamDrafts.findFirst({
            where: and(
                eq(teamDrafts.projectId, projectId),
                eq(teamDrafts.id, sql<number>`(${currentDraftId})`),
            ),
            columns: {
                id: true,
                source: true,
                inputSnapshot: true,
                allocation: true,
            },
        }),
        db.query.confirmedAssignments.findFirst({
            where: and(
                eq(confirmedAssignments.projectId, projectId),
                hasRoster,
            ),
            orderBy: desc(confirmedAssignments.revision),
            columns: {
                draftId: true,
                confirmedAt: true,
                revision: true,
                inputSnapshot: true,
            },
        }),
    ]);
    const availableVersions = savedVersions
        .map((row) => row.version)
        .filter(
            (version): version is TeamVersion =>
                version === 'v1' || version === 'v2',
        );
    return {
        project,
        projectTeams,
        participants,
        currentDraft,
        confirmed,
        availableVersions,
        selectedVersion:
            explicit ??
            (availableVersions.includes('v2')
                ? 'v2'
                : (availableVersions[0] ?? 'v2')),
    };
}
