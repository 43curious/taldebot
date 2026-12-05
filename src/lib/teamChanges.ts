import { and, desc, eq } from 'drizzle-orm';
import {
    confirmedAssignments,
    surveyCollections,
    teamChanges,
    teamDrafts,
} from '../../db/schema';
import { requireProject, type TeacherAccess } from './access';
import type { AppDatabase } from './db';
import { adjustDraft, confirmDraft } from './formation';
import { InputError } from './input';

type Placement = { studentId: number; teamNumber: number };

/**
 * Swaps two students between teams of the current draft, so team sizes stay
 * fixed. A confirmed assignment is confirmed again with the swap.
 */
async function applySwap(
    db: AppDatabase,
    access: TeacherAccess,
    projectId: number,
    draftId: number,
    firstStudentId: number,
    secondStudentId: number,
) {
    requireProject(access, projectId);
    const draft = await db.query.teamDrafts.findFirst({
        where: eq(teamDrafts.id, draftId),
    });
    if (!draft || draft.projectId !== projectId)
        throw new InputError('Zirriborroa ez da existitzen.', 404);
    // The evaluation keeps the teams it was launched with.
    const evaluation = await db.query.surveyCollections.findFirst({
        where: and(
            eq(surveyCollections.projectId, projectId),
            eq(surveyCollections.kind, 'reflection'),
        ),
        columns: { id: true },
    });
    if (evaluation)
        throw new InputError(
            'Balorazioa hasita dago: taldeak ezin dira aldatu.',
            409,
        );
    const teamOf = (studentId: number) =>
        draft.allocation.find((team) => team.studentIds.includes(studentId));
    const first = teamOf(firstStudentId);
    const second = teamOf(secondStudentId);
    if (!first || !second)
        throw new InputError('Ikaslea ez dago talde horietan.', 400);
    if (first.teamNumber === second.teamNumber)
        throw new InputError('Bi ikasleak talde berean daude.', 400);
    const swapped = (id: number) =>
        id === firstStudentId
            ? secondStudentId
            : id === secondStudentId
              ? firstStudentId
              : id;
    const confirmed = await db.query.confirmedAssignments.findFirst({
        where: eq(confirmedAssignments.projectId, projectId),
        orderBy: desc(confirmedAssignments.revision),
    });
    const adjusted = await adjustDraft(
        db,
        access,
        projectId,
        draftId,
        draft.allocation.map((team) => ({
            ...team,
            studentIds: team.studentIds.map(swapped),
        })),
    );
    const assignment =
        confirmed?.draftId === draftId
            ? await confirmDraft(db, access, projectId, adjusted.id)
            : undefined;
    const before: [Placement, Placement] = [
        { studentId: firstStudentId, teamNumber: first.teamNumber },
        { studentId: secondStudentId, teamNumber: second.teamNumber },
    ];
    return { adjusted, assignment, before };
}

/** Swaps two students and adds the swap to the project's change history. */
export async function swapTeamMembers(
    db: AppDatabase,
    access: TeacherAccess,
    projectId: number,
    draftId: number,
    firstStudentId: number,
    secondStudentId: number,
) {
    const { adjusted, assignment, before } = await applySwap(
        db,
        access,
        projectId,
        draftId,
        firstStudentId,
        secondStudentId,
    );
    const names = new Map(
        (
            await db.query.studentRecords.findMany({
                where: (row, { inArray }) =>
                    inArray(row.id, [firstStudentId, secondStudentId]),
                columns: { id: true, name: true },
            })
        ).map((row) => [row.id, row.name]),
    );
    await db.insert(teamChanges).values({
        projectId,
        firstStudentId,
        firstName: names.get(firstStudentId) ?? 'Ikaslea',
        firstTeam: before[0].teamNumber,
        secondStudentId,
        secondName: names.get(secondStudentId) ?? 'Ikaslea',
        secondTeam: before[1].teamNumber,
        revision: assignment?.revision ?? null,
        changedBy: access.actor.id,
        changedAt: new Date().toISOString(),
    });
    return adjusted;
}

/**
 * Swaps the two students back, if both are still where the swap left them.
 * The entry stays in the history, marked as undone.
 */
export async function undoTeamChange(
    db: AppDatabase,
    access: TeacherAccess,
    projectId: number,
    draftId: number,
    changeId: number,
) {
    requireProject(access, projectId);
    const change = await db.query.teamChanges.findFirst({
        where: eq(teamChanges.id, changeId),
    });
    if (!change || change.projectId !== projectId)
        throw new InputError('Aldaketa ez da existitzen.', 404);
    if (change.undoneAt)
        throw new InputError('Aldaketa hau desegina dago.', 409);
    const draft = await db.query.teamDrafts.findFirst({
        where: eq(teamDrafts.id, draftId),
    });
    const teamOf = (studentId: number) =>
        draft?.allocation.find((team) => team.studentIds.includes(studentId))
            ?.teamNumber;
    if (
        teamOf(change.firstStudentId) !== change.secondTeam ||
        teamOf(change.secondStudentId) !== change.firstTeam
    )
        throw new InputError(
            'Ikasle hauek ordutik beste talde batera aldatu dira; ezin da desegin.',
            409,
        );
    const { adjusted } = await applySwap(
        db,
        access,
        projectId,
        draftId,
        change.firstStudentId,
        change.secondStudentId,
    );
    await db
        .update(teamChanges)
        .set({ undoneAt: new Date().toISOString(), undoneBy: access.actor.id })
        .where(eq(teamChanges.id, change.id));
    return adjusted;
}

/** The project's manual swaps, newest first. */
export async function loadTeamChanges(
    db: AppDatabase,
    access: TeacherAccess,
    projectId: number,
) {
    requireProject(access, projectId);
    return db.query.teamChanges.findMany({
        where: eq(teamChanges.projectId, projectId),
        orderBy: desc(teamChanges.id),
    });
}
