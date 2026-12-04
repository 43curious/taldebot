import { and, eq, isNull, inArray } from 'drizzle-orm';
import {
    studentRecords,
    studentEmails,
    classMembers,
    classes,
    degrees,
    enrollments,
    classGroups,
    classGroupMembers,
} from '../../db/schema';
import type { AppDatabase } from './db';
import { studentNameKey } from './identityMatching';
import { InputError } from './input';
import { rowBatches } from './dbBatches';
import {
    canReadStudent,
    isMaster,
    requireClass,
    requireStudent,
    teachingAccess,
    type TeacherAccess,
} from './access';

export type DataSession = Pick<
    AppDatabase,
    'select' | 'insert' | 'update' | 'delete' | 'query' | 'all'
>;
export function academicPeriod(date = new Date()) {
    const year = date.getUTCFullYear() - (date.getUTCMonth() < 8 ? 1 : 0);
    return `${year}-${year + 1}`;
}

type IdentityInput = {
    name: string;
    email?: string | null;
    studentRecordId?: number;
};
type StudentRecord = typeof studentRecords.$inferSelect;
type NewStudent = Pick<StudentRecord, 'name' | 'email'>;
const isStoredStudent = (
    person: StudentRecord | NewStudent,
): person is StudentRecord => 'id' in person;
const newStudentKey = ({ name, email }: NewStudent) =>
    JSON.stringify([name, email]);

export async function resolveStudent(
    store: DataSession,
    input: IdentityInput,
    access?: TeacherAccess,
) {
    return (await resolveStudents(store, [input], access))[0];
}

// Match in input order so the batch sees identities created by its earlier rows.
export async function resolveStudents(
    store: DataSession,
    inputs: IdentityInput[],
    access?: TeacherAccess,
): Promise<StudentRecord[]> {
    const rows = inputs.map(({ name, email, studentRecordId }) => ({
        name: name.trim(),
        email: email?.trim().toLowerCase() || null,
        studentRecordId,
    }));
    if (rows.some(({ name }) => !name))
        throw new InputError('Ikaslearen izena beharrezkoa da.');
    if (!rows.length) return [];

    const emails = new Set(
        rows
            .filter((row) => row.studentRecordId === undefined && row.email)
            .map((row) => row.email!),
    );
    const knownIds = new Set(
        rows.flatMap((row) =>
            row.studentRecordId === undefined ? [] : [row.studentRecordId],
        ),
    );
    const aliasIds = new Map<string, Set<number>>();
    for (const batch of rowBatches([...emails])) {
        const aliases = await store.query.studentEmails.findMany({
            where: inArray(studentEmails.email, batch),
        });
        for (const { email, studentId } of aliases) {
            const ids = aliasIds.get(email) ?? new Set<number>();
            ids.add(studentId);
            aliasIds.set(email, ids);
            knownIds.add(studentId);
        }
    }

    const namesNeeded = rows.some(
        (row) => row.studentRecordId === undefined && !row.email,
    );
    const people = namesNeeded
        ? await store.query.studentRecords.findMany()
        : [];
    if (!namesNeeded)
        for (const ids of rowBatches([...knownIds]))
            people.push(
                ...(await store.query.studentRecords.findMany({
                    where: inArray(studentRecords.id, ids),
                })),
            );
    const byId = new Map(people.map((person) => [person.id, person]));
    const byName = new Map<string, (StudentRecord | NewStudent)[]>();
    const createdByEmail = new Map<string, NewStudent>();
    const pending: NewStudent[] = [];
    const indexName = (person: NewStudent) => {
        if (!namesNeeded) return;
        const key = studentNameKey(person.name);
        const matches = byName.get(key) ?? [];
        matches.push(person);
        byName.set(key, matches);
    };
    for (const person of people) indexName(person);

    const resolved = rows.map(({ name, email, studentRecordId }) => {
        let person: StudentRecord | NewStudent | undefined;
        if (studentRecordId !== undefined) {
            person = byId.get(studentRecordId);
            if (!person) throw new InputError('Ikaslea ez da existitzen.');
        } else if (email) {
            const ids = aliasIds.get(email);
            if (ids && ids.size > 1)
                throw new InputError(
                    'Email hau hainbat identitateri dagokio. Eskatu masterrari lotura berrikusteko.',
                    409,
                );
            const [existingId] = ids ?? [];
            person = byId.get(existingId) ?? createdByEmail.get(email);
        } else {
            const matches = byName.get(studentNameKey(name)) ?? [];
            if (matches.length > 1)
                throw new InputError(
                    'Izen bera duten ikasleak daude. Aukeratu zerrendako identitatea edo gehitu emaila.',
                    409,
                );
            person = matches[0];
        }
        if (person) {
            if (
                access &&
                (isStoredStudent(person)
                    ? !canReadStudent(access, person.id)
                    : !isMaster(access))
            )
                throw new InputError(
                    'Dagoen identitatea lotzeko, masterraren laguntza behar da.',
                    403,
                );
            return person;
        }
        const record = { name, email };
        pending.push(record);
        indexName(record);
        if (email) createdByEmail.set(email, record);
        return record;
    });

    const inserted: StudentRecord[] = [];
    for (const batch of rowBatches(pending))
        inserted.push(
            ...(await store
                .insert(studentRecords)
                .values(
                    batch.map((record) => ({
                        ...record,
                        createdBy: access?.actor.id ?? null,
                    })),
                )
                .returning()),
        );
    for (const batch of rowBatches(
        inserted.flatMap(({ id, email }) =>
            email ? [{ studentId: id, email, source: 'teacher-entry' }] : [],
        ),
    ))
        await store.insert(studentEmails).values(batch);
    // New matching keys are unique within the batch and don't depend on RETURNING order.
    const insertedByKey = new Map(
        inserted.map((record) => [newStudentKey(record), record]),
    );
    return resolved.map((person) => {
        if (isStoredStudent(person)) return person;
        const record = insertedByKey.get(newStudentKey(person));
        if (!record)
            throw new Error(
                'Student record could not be resolved after insert',
            );
        return record;
    });
}

export async function enrollStudent(
    store: DataSession,
    person: typeof studentRecords.$inferSelect,
    classId: number,
    period: string,
) {
    const group = await store.query.classes.findFirst({
        where: eq(classes.id, classId),
    });
    if (!group) throw new InputError('Klasea ez da existitzen.');
    const existing = await store.query.classMembers.findFirst({
        where: and(
            eq(classMembers.classId, classId),
            eq(classMembers.studentRecordId, person.id),
        ),
    });
    if (existing) return existing;
    const degree =
        group.degreeId === null
            ? undefined
            : await store.query.degrees.findFirst({
                  where: eq(degrees.id, group.degreeId),
              });
    const [member] = await store
        .insert(classMembers)
        .values({
            classId,
            studentRecordId: person.id,
            name: person.name,
            email: person.email,
        })
        .returning();
    await store.insert(enrollments).values({
        studentId: person.id,
        classId,
        className: group.name,
        degreeName: degree?.name,
        year: group.year,
        academicPeriod: period,
        startedAt: new Date().toISOString(),
        source: 'teacher-enrollment',
    });
    return member;
}

export async function importStudents(
    db: AppDatabase,
    access: TeacherAccess,
    classId: number,
    members: { name: string; email: string | null }[],
    period = academicPeriod(),
) {
    requireClass(access, classId);
    return db.transaction(async (tx) => {
        if (!members.length) return [];
        const [group, existing] = await Promise.all([
            tx
                .select({
                    name: classes.name,
                    year: classes.year,
                    degreeName: degrees.name,
                })
                .from(classes)
                .leftJoin(degrees, eq(classes.degreeId, degrees.id))
                .where(eq(classes.id, classId))
                .get(),
            tx.query.classMembers.findMany({
                where: eq(classMembers.classId, classId),
            }),
        ]);
        if (!group) throw new InputError('Klasea ez da existitzen.');
        const people = await resolveStudents(tx, members, access);
        const byStudent = new Map<number, typeof classMembers.$inferSelect>();
        for (const member of existing)
            if (
                member.studentRecordId !== null &&
                !byStudent.has(member.studentRecordId)
            )
                byStudent.set(member.studentRecordId, member);
        const additions = [
            ...new Map(people.map((person) => [person.id, person])).values(),
        ].filter((person) => !byStudent.has(person.id));
        for (const batch of rowBatches(additions)) {
            const inserted = await tx
                .insert(classMembers)
                .values(
                    batch.map((person) => ({
                        classId,
                        studentRecordId: person.id,
                        name: person.name,
                        email: person.email,
                    })),
                )
                .returning();
            for (const member of inserted)
                byStudent.set(member.studentRecordId!, member);
        }
        const startedAt = new Date().toISOString();
        for (const batch of rowBatches(additions))
            await tx.insert(enrollments).values(
                batch.map((person) => ({
                    studentId: person.id,
                    classId,
                    className: group.name,
                    degreeName: group.degreeName,
                    year: group.year,
                    academicPeriod: period,
                    startedAt,
                    source: 'teacher-enrollment',
                })),
            );
        return people.map((person) => byStudent.get(person.id)!);
    });
}
// Adding a class membership never ends another enrollment.
export async function enrollExistingStudent(
    db: AppDatabase,
    access: TeacherAccess,
    studentId: number,
    classId: number,
    period: string,
) {
    return db.transaction(async (tx) => {
        const current = await teachingAccess(tx, access.actor);
        requireClass(current, classId);
        requireStudent(current, studentId);
        const person = await tx.query.studentRecords.findFirst({
            where: eq(studentRecords.id, studentId),
        });
        if (!person || person.needsReview)
            throw new InputError('Ikaslearen identitatea berrikusi behar da.');
        if (!/^\d{4}-\d{4}$/.test(period))
            throw new InputError('Ikasturtea ez da balioduna.');
        return enrollStudent(tx, person, classId, period);
    });
}
export async function updateStudentIdentity(
    store: DataSession,
    studentId: number,
    name: string,
    email: string | null,
) {
    await store
        .update(studentRecords)
        .set({ name, email })
        .where(eq(studentRecords.id, studentId));
    if (email)
        await store
            .insert(studentEmails)
            .values({
                studentId,
                email: email.trim().toLowerCase(),
                source: 'teacher-correction',
            })
            .onConflictDoNothing();
    await store
        .update(classMembers)
        .set({ name, email })
        .where(eq(classMembers.studentRecordId, studentId));
}
export async function endEnrollment(
    store: DataSession,
    memberId: number,
    expectedClassId?: number,
) {
    const member = await store.query.classMembers.findFirst({
        where: eq(classMembers.id, memberId),
    });
    if (
        !member ||
        (expectedClassId !== undefined && member.classId !== expectedClassId)
    )
        throw new InputError('Matrikula ez da existitzen.', 404);
    if (member.studentRecordId)
        await store
            .update(classGroupMembers)
            .set({ leftAt: new Date().toISOString() })
            .where(
                and(
                    eq(classGroupMembers.studentId, member.studentRecordId),
                    isNull(classGroupMembers.leftAt),
                    inArray(
                        classGroupMembers.groupId,
                        store
                            .select({ id: classGroups.id })
                            .from(classGroups)
                            .where(eq(classGroups.classId, member.classId)),
                    ),
                ),
            );
    if (member.studentRecordId)
        await store
            .update(enrollments)
            .set({
                endedAt: new Date().toISOString(),
                rosterSnapshot: { ...member },
            })
            .where(
                and(
                    eq(enrollments.studentId, member.studentRecordId),
                    eq(enrollments.classId, member.classId),
                    isNull(enrollments.endedAt),
                ),
            );
    await store.delete(classMembers).where(eq(classMembers.id, memberId));
    return member;
}
export async function moveStudent(
    db: AppDatabase,
    access: TeacherAccess,
    memberId: number,
    classId: number,
    period: string,
) {
    requireClass(access, classId);
    return db.transaction(async (tx) => {
        const member = await tx.query.classMembers.findFirst({
            where: eq(classMembers.id, memberId),
        });
        if (!member?.studentRecordId)
            throw new InputError('Identitatea lotu behar da lehenago.');
        requireClass(access, member.classId);
        const person = await tx.query.studentRecords.findFirst({
            where: eq(studentRecords.id, member.studentRecordId),
        });
        if (!person) throw new InputError('Ikaslea ez da existitzen.');
        await endEnrollment(tx, memberId);
        return enrollStudent(tx, person, classId, period);
    });
}
