import { and, eq } from 'drizzle-orm';
import Papa from 'papaparse';
import { classMembers, classes, degrees } from '../../db/schema';
import {
    isMaster,
    requireClass,
    requireMaster,
    type TeacherAccess,
} from './access';
import type { AppDatabase } from './db';
import { InputError } from './input';
import { prepareRosterImport } from './roster';
import { classSpecialties, parseSpecialties } from './specialties';
import { parseCompetences } from './degreeCompetences';
import {
    academicPeriod,
    endEnrollment,
    enrollExistingStudent,
    importStudents,
    moveStudent,
    updateStudentIdentity,
} from './studentIdentity';

// Roster and class actions from the classes page. Each action checks the
// teacher's access itself, so callers only parse the form.

export type ClassAction =
    | 'degree'
    | 'save-degree'
    | 'class'
    | 'save-class'
    | 'add-student'
    | 'save-student'
    | 'import'
    | 'delete-student'
    | 'enroll-student'
    | 'move-student'
    | 'delete-class'
    | 'save-notes';

export interface ClassActionResult {
    message: string;
    /** The class to show afterwards, when the action created one. */
    classId?: number;
}

const field = (form: FormData, key: string) =>
    String(form.get(key) || '').trim();
const id = (form: FormData, key: string) => Number(field(form, key)) || 0;
const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

async function requireDegree(
    db: AppDatabase,
    access: TeacherAccess,
    degreeId: number | null,
) {
    if (isMaster(access)) return;
    const allowed =
        degreeId &&
        (await db.query.teacherResponsibilities.findFirst({
            where: (row, { and, eq }) =>
                and(
                    eq(row.userId, access.actor.id),
                    eq(row.degreeId, degreeId),
                ),
        }));
    if (!allowed)
        throw new InputError('Gradu horretarako baimenik ez duzu.', 403);
}

function classFields(form: FormData) {
    const name = field(form, 'name');
    const year = Number(field(form, 'year'));
    const degreeId = id(form, 'degreeId') || null;
    if (!name || !Number.isInteger(year) || year < 1)
        throw new InputError('Klasearen izena eta urte balioduna behar dira.');
    return { name, year, degreeId };
}

const actions: Record<
    ClassAction,
    (
        db: AppDatabase,
        access: TeacherAccess,
        form: FormData,
    ) => Promise<ClassActionResult>
> = {
    async degree(db, access, form) {
        requireMaster(access);
        const name = field(form, 'name');
        if (!name) throw new InputError('Graduaren izena beharrezkoa da.');
        await db.insert(degrees).values({ name }).onConflictDoNothing();
        return { message: 'Gradua gorde da.' };
    },
    async 'save-degree'(db, access, form) {
        requireMaster(access);
        const degreeId = id(form, 'id');
        const name = field(form, 'name');
        if (!degreeId || !name)
            throw new InputError('Graduaren izena beharrezkoa da.');
        await db
            .update(degrees)
            .set({
                name,
                specialties: parseSpecialties(field(form, 'specialties')),
                // Empty keeps the standard audiovisual competences.
                competences:
                    parseCompetences(field(form, 'competences')).length > 0
                        ? parseCompetences(field(form, 'competences'))
                        : null,
            })
            .where(eq(degrees.id, degreeId));
        return { message: 'Gradua eguneratu da.' };
    },
    async class(db, access, form) {
        const values = classFields(form);
        await requireDegree(db, access, values.degreeId);
        const [created] = await db
            .insert(classes)
            .values(values)
            .returning({ id: classes.id });
        return { message: 'Klasea sortu da.', classId: created.id };
    },
    async 'save-class'(db, access, form) {
        const classId = id(form, 'id');
        if (!classId)
            throw new InputError('Klasearen datuak ez dira baliodunak.');
        requireClass(access, classId);
        const values = classFields(form);
        await requireDegree(db, access, values.degreeId);
        await db.update(classes).set(values).where(eq(classes.id, classId));
        return { message: 'Klasea eguneratu da.' };
    },
    async 'add-student'(db, access, form) {
        const classId = id(form, 'classId');
        const name = field(form, 'name');
        const email = field(form, 'email') || null;
        if (!classId || !name)
            throw new InputError('Klasea eta ikaslearen izena behar dira.');
        requireClass(access, classId);
        const existing = await db
            .select()
            .from(classMembers)
            .where(eq(classMembers.classId, classId));
        const { members } = prepareRosterImport(
            Papa.unparse([[name, email || '']]),
            existing,
        );
        if (!members.length)
            throw new InputError('Ikaslea dagoeneko badago klase honetan.');
        await importStudents(db, access, classId, [{ name, email }]);
        return { message: 'Ikaslea gehitu da.' };
    },
    async 'save-student'(db, access, form) {
        const classId = id(form, 'classId');
        const memberId = id(form, 'id');
        const name = field(form, 'name');
        if (!memberId || !name)
            throw new InputError('Ikaslearen izena beharrezkoa da.');
        requireClass(access, classId);
        const division = field(form, 'division');
        const email = field(form, 'email');
        if (email && !validEmail(email))
            throw new InputError('Emaila ez da balioduna.');
        await db.transaction(async (tx) => {
            const member = await tx.query.classMembers.findFirst({
                where: and(
                    eq(classMembers.id, memberId),
                    eq(classMembers.classId, classId),
                ),
            });
            if (!member?.studentRecordId)
                throw new InputError(
                    'Ikaslearen identitatea berrikusi behar da.',
                );
            // Only the degree's specialties for this year, or the one already recorded.
            const group = await tx.query.classes.findFirst({
                where: eq(classes.id, classId),
            });
            const degree = group?.degreeId
                ? await tx.query.degrees.findFirst({
                      where: eq(degrees.id, group.degreeId),
                  })
                : undefined;
            if (
                division &&
                !classSpecialties(degree?.specialties, group?.year ?? 0, [
                    member.division,
                ]).some((option) => option.key === division)
            )
                throw new InputError(
                    'Espezialitate hori ez dago klase honen graduan.',
                );
            await updateStudentIdentity(
                tx,
                member.studentRecordId,
                name,
                email || null,
            );
            // Notes belong to their author; masters can edit any.
            const canEditNotes =
                isMaster(access) ||
                !member.notes ||
                member.notesAuthorId === access.actor.id;
            if (!canEditNotes && form.has('notes'))
                throw new InputError(
                    'Oharrak egilearentzat bakarrik dira.',
                    403,
                );
            await tx
                .update(classMembers)
                .set({
                    tutor: field(form, 'tutor') || null,
                    division: division || null,
                    academicStatus: field(form, 'academicStatus') || null,
                    ...(canEditNotes
                        ? {
                              notes: field(form, 'notes') || null,
                              notesAuthorId: access.actor.id,
                          }
                        : {}),
                })
                .where(eq(classMembers.id, memberId));
        });
        return { message: 'Ikaslea eguneratu da.' };
    },
    // The one class change open to teachers: their own private note on a student.
    async 'save-notes'(db, access, form) {
        const classId = id(form, 'classId');
        const memberId = id(form, 'id');
        requireClass(access, classId);
        const member = await db.query.classMembers.findFirst({
            where: and(
                eq(classMembers.id, memberId),
                eq(classMembers.classId, classId),
            ),
        });
        if (!member) throw new InputError('Ikaslea ez da aurkitu.', 404);
        if (
            !isMaster(access) &&
            member.notes &&
            member.notesAuthorId !== access.actor.id
        )
            throw new InputError('Oharrak egilearentzat bakarrik dira.', 403);
        const notes = field(form, 'notes');
        await db
            .update(classMembers)
            .set({ notes: notes || null, notesAuthorId: access.actor.id })
            .where(eq(classMembers.id, memberId));
        return { message: notes ? 'Oharra gorde da.' : 'Oharra ezabatu da.' };
    },
    async import(db, access, form) {
        const classId = id(form, 'classId');
        if (!classId)
            throw new InputError(
                'Aukeratu klase bat eta gehitu inportatzeko datuak.',
            );
        requireClass(access, classId);
        const existing = await db
            .select()
            .from(classMembers)
            .where(eq(classMembers.classId, classId));
        const { members, skipped } = prepareRosterImport(
            field(form, 'csv'),
            existing,
        );
        if (members.length) await importStudents(db, access, classId, members);
        return {
            message: `${members.length} ikasle inportatu dira.${skipped ? ` ${skipped} errepikatu saltatu dira.` : ''}`,
        };
    },
    async 'delete-student'(db, access, form) {
        const classId = id(form, 'classId');
        requireClass(access, classId);
        await db.transaction((tx) =>
            endEnrollment(tx, id(form, 'id'), classId),
        );
        return {
            message: 'Matrikula amaitu da. Ikaslearen jarraipena gorde da.',
        };
    },
    async 'enroll-student'(db, access, form) {
        const classId = id(form, 'classId');
        requireClass(access, classId);
        const member = await db.query.classMembers.findFirst({
            where: and(
                eq(classMembers.id, id(form, 'id')),
                eq(classMembers.classId, classId),
            ),
        });
        if (!member?.studentRecordId)
            throw new InputError('Ikaslearen identitatea berrikusi behar da.');
        // Checks access to the destination class and the student.
        await enrollExistingStudent(
            db,
            access,
            member.studentRecordId,
            id(form, 'destinationClassId'),
            field(form, 'academicPeriod') || academicPeriod(),
        );
        return {
            message:
                'Matrikula gehitu da. Aurreko klaseetako matrikulak mantendu dira.',
        };
    },
    async 'move-student'(db, access, form) {
        requireClass(access, id(form, 'classId'));
        // Checks access to the member's current and destination classes.
        await moveStudent(
            db,
            access,
            id(form, 'id'),
            id(form, 'destinationClassId'),
            field(form, 'academicPeriod') || academicPeriod(),
        );
        return {
            message: 'Ikaslea klasez aldatu da. Aurreko jarraipena gorde da.',
        };
    },
    async 'delete-class'(db, access, form) {
        const classId = id(form, 'id');
        requireClass(access, classId);
        await db.transaction(async (tx) => {
            const members = await tx.query.classMembers.findMany({
                where: eq(classMembers.classId, classId),
            });
            for (const member of members) await endEnrollment(tx, member.id);
            await tx.delete(classes).where(eq(classes.id, classId));
        });
        return { message: 'Klasea ezabatu da.' };
    },
};

export function isClassAction(action: string): action is ClassAction {
    return Object.hasOwn(actions, action);
}

export function runClassAction(
    db: AppDatabase,
    access: TeacherAccess,
    action: ClassAction,
    form: FormData,
) {
    // Degrees, classes and rosters are maintained by administrators.
    if (action !== 'save-notes') requireMaster(access);
    return actions[action](db, access, form);
}
