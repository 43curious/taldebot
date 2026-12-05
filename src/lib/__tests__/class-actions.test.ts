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

it('checks access inside each action, whatever the page sends', async () => {
    const { db, teacher, arts, own, other, run } = await setup();
    await expect(
        run(teacher, 'degree', { name: 'Engineering' }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
        run(teacher, 'class', { name: 'New', year: 2, degreeId: arts.id }),
    ).rejects.toMatchObject({ status: 403 });
    // Moving an own class into a degree the teacher lacks is refused too.
    await expect(
        run(teacher, 'save-class', {
            id: own.id,
            name: 'Own',
            year: 1,
            degreeId: arts.id,
        }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
        run(teacher, 'delete-class', { id: other.id }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
        run(teacher, 'import', { classId: other.id, csv: 'Ane' }),
    ).rejects.toMatchObject({ status: 403 });
    expect(await db.query.classes.findMany()).toHaveLength(2);
    expect(await db.query.classMembers.findMany()).toHaveLength(0);
});

it('imports a roster, skips repeats and keeps notes with their author', async () => {
    const { db, master, teacher, own, run } = await setup();
    await expect(
        run(teacher, 'import', { classId: own.id, csv: 'Ane\nIker' }),
    ).resolves.toEqual({ message: '2 ikasle inportatu dira.' });
    await expect(
        run(teacher, 'add-student', { classId: own.id, name: 'Ane' }),
    ).rejects.toThrow('dagoeneko');
    const [ane] = await db.query.classMembers.findMany({
        where: (row, { eq }) => eq(row.name, 'Ane'),
    });
    const edit = (notes: string) => ({
        classId: own.id,
        id: ane.id,
        name: 'Ane',
        notes,
    });
    await run(master, 'save-student', edit('Master note'));
    await expect(
        run(teacher, 'save-student', edit('Overwrite')),
    ).rejects.toMatchObject({ status: 403 });
    const saved = await db.query.classMembers.findFirst({
        where: (row, { eq }) => eq(row.id, ane.id),
    });
    expect(saved?.notes).toBe('Master note');
});

it('returns a created class so the page can open it', async () => {
    const { teacher, media, run } = await setup();
    const result = await run(teacher, 'class', {
        name: 'Second year',
        year: 2,
        degreeId: media.id,
    });
    expect(result).toEqual({
        message: 'Klasea sortu da.',
        classId: expect.any(Number),
    });
});
