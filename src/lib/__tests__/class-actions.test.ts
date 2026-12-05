import { afterEach, beforeEach, expect, it } from 'vitest';
import * as schema from '../../../db/schema';
import { teachingAccess } from '../access';
import { runClassAction, type ClassAction } from '../classActions';
import { testDatabase } from './testDatabase';

let f: Awaited<ReturnType<typeof testDatabase>>;
beforeEach(async () => {
    f = await testDatabase();
});
afterEach(async () => {
    await f.close();
});

const form = (values: Record<string, string | number>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(values))
        data.set(key, String(value));
    return data;
};

async function setup() {
    const { db } = f;
    const [master, teacher] = await db
        .insert(schema.users)
        .values([
            { username: 'master', hashedPassword: 'unused', role: 'master' },
            { username: 'teacher', hashedPassword: 'unused', role: 'admin' },
        ])
        .returning();
    const [media, arts] = await db
        .insert(schema.degrees)
        .values([{ name: 'Media' }, { name: 'Arts' }])
        .returning();
    const [own, other] = await db
        .insert(schema.classes)
        .values([
            { name: 'Own', year: 1, degreeId: media.id },
            { name: 'Other', year: 1, degreeId: arts.id },
        ])
        .returning();
    await db.insert(schema.teacherResponsibilities).values([
        { userId: teacher.id, classId: own.id },
        { userId: teacher.id, degreeId: media.id },
    ]);
    const run = async (
        actor: typeof master,
        action: ClassAction,
        values: Record<string, string | number>,
    ) =>
        runClassAction(
            db,
            await teachingAccess(db, actor),
            action,
            form(values),
        );
    return { db, master, teacher, media, arts, own, other, run };
}

it('lets only administrators change degrees, classes and rosters', async () => {
    const { db, teacher, media, own, run } = await setup();
    for (const [action, values] of [
        ['degree', { name: 'Engineering' }],
        ['class', { name: 'New', year: 2, degreeId: media.id }],
        ['save-class', { id: own.id, name: 'Renamed', year: 1 }],
        ['delete-class', { id: own.id }],
        ['import', { classId: own.id, csv: 'Ane' }],
        ['add-student', { classId: own.id, name: 'Ane' }],
    ] as const)
        await expect(run(teacher, action, values)).rejects.toMatchObject({
            status: 403,
        });
    expect(await db.query.classes.findMany()).toHaveLength(2);
    expect(await db.query.classMembers.findMany()).toHaveLength(0);
});

it('imports a roster, skips repeats and keeps notes with their author', async () => {
    const { db, master, teacher, own, other, run } = await setup();
    await expect(
        run(master, 'import', { classId: own.id, csv: 'Ane\nIker' }),
    ).resolves.toEqual({ message: '2 ikasle inportatu dira.' });
    await expect(
        run(master, 'add-student', { classId: own.id, name: 'Ane' }),
    ).rejects.toThrow('dagoeneko');
    const [ane, iker] = await db.query.classMembers.findMany({
        orderBy: (row, { asc }) => asc(row.name),
    });
    const note = (id: number, notes: string, classId = own.id) => ({
        classId,
        id,
        notes,
    });
    // Teachers may write their own private note, but not edit the student.
    await expect(
        run(teacher, 'save-student', {
            classId: own.id,
            id: ane.id,
            name: 'X',
        }),
    ).rejects.toMatchObject({ status: 403 });
    await run(teacher, 'save-notes', note(iker.id, 'Teacher note'));
    await run(master, 'save-notes', note(ane.id, 'Master note'));
    await expect(
        run(teacher, 'save-notes', note(ane.id, 'Overwrite')),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
        run(teacher, 'save-notes', note(iker.id, 'Elsewhere', other.id)),
    ).rejects.toMatchObject({ status: 403 });
    const saved = await db.query.classMembers.findMany({
        orderBy: (row, { asc }) => asc(row.name),
    });
    expect(saved.map((row) => [row.notes, row.notesAuthorId])).toEqual([
        ['Master note', master.id],
        ['Teacher note', teacher.id],
    ]);
});

it('returns a created class so the page can open it', async () => {
    const { master, media, run } = await setup();
    const result = await run(master, 'class', {
        name: 'Second year',
        year: 2,
        degreeId: media.id,
    });
    expect(result).toEqual({
        message: 'Klasea sortu da.',
        classId: expect.any(Number),
    });
});

it('accepts only the specialties a degree defines for the class year', async () => {
    const { db, master, media, run } = await setup();
    await run(master, 'save-degree', {
        id: media.id,
        name: 'Media',
        specialties: 'Sormena: 3, 4\nDigitala: 3, 4',
    });
    const { classId: third } = await run(master, 'class', {
        name: 'Third',
        year: 3,
        degreeId: media.id,
    });
    await run(master, 'import', { classId: third!, csv: 'Ane' });
    const [ane] = await db.query.classMembers.findMany({
        where: (row, { eq }) => eq(row.classId, third!),
    });
    const save = (division: string, classId = third!) =>
        run(master, 'save-student', {
            classId,
            id: ane.id,
            name: 'Ane',
            division,
        });
    await save('digitala');
    await expect(save('haur-hezkuntza')).rejects.toThrow('Espezialitate');
    expect(
        (
            await db.query.classMembers.findFirst({
                where: (row, { eq }) => eq(row.id, ane.id),
            })
        )?.division,
    ).toBe('digitala');
    // First-year classes of the same degree have none to offer.
    const { classId: first } = await run(master, 'class', {
        name: 'First',
        year: 1,
        degreeId: media.id,
    });
    await run(master, 'import', { classId: first!, csv: 'Iker' });
    const [iker] = await db.query.classMembers.findMany({
        where: (row, { eq }) => eq(row.classId, first!),
    });
    await expect(
        run(master, 'save-student', {
            classId: first!,
            id: iker.id,
            name: 'Iker',
            division: 'sormena',
        }),
    ).rejects.toThrow('Espezialitate');
});
