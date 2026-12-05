import { afterEach, beforeEach, expect, it } from 'vitest';
import * as schema from '../../../db/schema';
import { signedInTeacher } from '../access';
import { seedSandbox } from '../sandbox';
import {
    loadTeamChanges,
    swapTeamMembers,
    undoTeamChange,
} from '../teamChanges';
import { testDatabase } from './testDatabase';

let s: Awaited<ReturnType<typeof testDatabase>>;
let access: NonNullable<Awaited<ReturnType<typeof signedInTeacher>>>['access'];
beforeEach(async () => {
    s = await testDatabase();
    const [teacher] = await s.db
        .insert(schema.users)
        .values({ username: 'irakaslea', hashedPassword: 'x', role: 'master' })
        .returning();
    await seedSandbox(s.db, teacher.id);
    access = (await signedInTeacher(s.db, teacher.id))!.access;
});
afterEach(() => s.close());

const project = (name: string) =>
    s.db.query.projects.findFirst({
        where: (row, { eq }) => eq(row.name, name),
    });
const latest = (projectId: number) =>
    s.db.query.confirmedAssignments.findFirst({
        where: (row, { eq }) => eq(row.projectId, projectId),
        orderBy: (row, { desc }) => [desc(row.revision)],
    });

it('swaps two students of confirmed teams as a new revision and records it', async () => {
    const { id } = (await project('Bideoklipa'))!;
    const before = (await latest(id))!;
    const [first, second] = before.allocation;
    const a = first.studentIds[0];
    const b = second.studentIds[0];
    await swapTeamMembers(s.db, access, id, before.draftId!, a, b);

    const after = (await latest(id))!;
    expect(after.revision).toBe(before.revision + 1);
    const team = (n: number) =>
        after.allocation.find((row) => row.teamNumber === n)!.studentIds;
    expect(team(first.teamNumber)).toContain(b);
    expect(team(second.teamNumber)).toContain(a);
    // Team sizes stay fixed.
    expect(after.allocation.map((row) => row.studentIds.length)).toEqual(
        before.allocation.map((row) => row.studentIds.length),
    );
    const [change] = await loadTeamChanges(s.db, access, id);
    expect(change).toMatchObject({
        firstStudentId: a,
        firstTeam: first.teamNumber,
        secondStudentId: b,
        secondTeam: second.teamNumber,
        revision: after.revision,
    });
    expect(change.firstName).toBeTruthy();
});

it('refuses swaps within one team or once the evaluation has started', async () => {
    const grouped = (await project('Bideoklipa'))!;
    const { draftId, allocation } = (await latest(grouped.id))!;
    const [x, y] = allocation[0].studentIds;
    await expect(
        swapTeamMembers(s.db, access, grouped.id, draftId!, x, y),
    ).rejects.toThrow('talde berean');

    const evaluating = (await project('Iragarkia'))!;
    const assignment = (await latest(evaluating.id))!;
    await expect(
        swapTeamMembers(
            s.db,
            access,
            evaluating.id,
            assignment.draftId!,
            assignment.allocation[0].studentIds[0],
            assignment.allocation[1].studentIds[0],
        ),
    ).rejects.toThrow('Balorazioa hasita');
    expect(await loadTeamChanges(s.db, access, evaluating.id)).toEqual([]);
});

it('undoes a swap while both students are still where it left them', async () => {
    const { id } = (await project('Bideoklipa'))!;
    const original = (await latest(id))!;
    const [one, two, three] = original.allocation;
    const [a, c] = [one.studentIds[0], one.studentIds[1]];
    const b = two.studentIds[0];
    const d = three.studentIds[0];
    await swapTeamMembers(s.db, access, id, original.draftId!, a, b);
    await swapTeamMembers(s.db, access, id, (await latest(id))!.draftId!, c, d);
    const [second, first] = await loadTeamChanges(s.db, access, id);

    await undoTeamChange(
        s.db,
        access,
        id,
        (await latest(id))!.draftId!,
        first.id,
    );
    const after = (await latest(id))!;
    const teamOf = (student: number) =>
        after.allocation.find((team) => team.studentIds.includes(student))!
            .teamNumber;
    expect([teamOf(a), teamOf(b)]).toEqual([one.teamNumber, two.teamNumber]);
    // The later swap is untouched; the undone one stays in the history.
    expect([teamOf(c), teamOf(d)]).toEqual([three.teamNumber, one.teamNumber]);
    const changes = await loadTeamChanges(s.db, access, id);
    expect(changes).toHaveLength(2);
    expect(changes.find((row) => row.id === first.id)!.undoneAt).toBeTruthy();
    expect(changes.find((row) => row.id === second.id)!.undoneAt).toBeNull();
    await expect(
        undoTeamChange(s.db, access, id, after.draftId!, first.id),
    ).rejects.toThrow('desegina');
});

it('refuses to undo once a student has moved again', async () => {
    const { id } = (await project('Bideoklipa'))!;
    const original = (await latest(id))!;
    const [one, two, three] = original.allocation;
    const [a, b, d] = [
        one.studentIds[0],
        two.studentIds[0],
        three.studentIds[0],
    ];
    await swapTeamMembers(s.db, access, id, original.draftId!, a, b);
    // a moves on from team two to team three.
    await swapTeamMembers(s.db, access, id, (await latest(id))!.draftId!, a, d);
    const first = (await loadTeamChanges(s.db, access, id)).at(-1)!;
    await expect(
        undoTeamChange(
            s.db,
            access,
            id,
            (await latest(id))!.draftId!,
            first.id,
        ),
    ).rejects.toThrow('ezin da desegin');
});
