import { eq, inArray, sql } from 'drizzle-orm';
import { classes, studentRecords, projects, users } from '../../db/schema';
import type { EntryProvenance } from './trackingTypes';
import type { AppDatabase } from './db';
import { InputError } from './input';

export interface TeacherActor {
    id: number;
    role: 'master' | 'admin';
}
export interface TeacherAccess {
    actor: TeacherActor;
    classIds: Set<number>;
    degreeIds: Set<number>;
    studentIds: Set<number>;
    projectIds: Set<number>;
}

export type TeacherAccount = Pick<
    typeof users.$inferSelect,
    'id' | 'role' | 'username' | 'fullName' | 'email'
>;

type TeachingScope = {
    kind: 'class' | 'degree' | 'student' | 'project';
    id: number;
};

function teachingScopeQuery(actorId: number) {
    // One statement reads a consistent responsibility snapshot without transferring
    // unrelated rosters, participant snapshots or private enrollment metadata.
    return sql`
        WITH granted_classes AS (
            SELECT c.id, c.degree_id FROM classes c
            WHERE EXISTS (
                SELECT 1 FROM teacher_responsibilities r
                WHERE r.user_id = ${actorId}
                AND (r.class_id = c.id OR r.degree_id = c.degree_id)
            )
        ), visible_students AS (
            SELECT e.student_id AS id FROM enrollments e
            JOIN granted_classes c ON c.id = e.class_id
            WHERE e.ended_at IS NULL
            UNION
            SELECT s.id FROM student_records s
            WHERE s.created_by = ${actorId}
            AND NOT EXISTS (
                SELECT 1 FROM enrollments e
                WHERE e.student_id = s.id AND e.ended_at IS NULL
            )
        ), visible_projects AS (
            SELECT p.id FROM projects p
            WHERE NOT EXISTS (
                SELECT 1 FROM students s WHERE s.project_id = p.id
                AND (s.student_record_id IS NULL OR s.student_record_id NOT IN (SELECT id FROM visible_students))
            )
            AND (p.owner_id = ${actorId} OR EXISTS (SELECT 1 FROM students s WHERE s.project_id = p.id))
        )
        SELECT 'class' AS kind, id FROM granted_classes
        UNION SELECT 'degree', degree_id FROM granted_classes WHERE degree_id IS NOT NULL
        UNION SELECT 'degree', degree_id FROM teacher_responsibilities WHERE user_id = ${actorId} AND degree_id IS NOT NULL
        UNION SELECT 'student', id FROM visible_students
        UNION SELECT 'project', id FROM visible_projects
    `;
}

function accessFromScopes(
    actor: TeacherActor,
    scopes: TeachingScope[],
): TeacherAccess {
    const access: TeacherAccess = {
        actor: { id: actor.id, role: actor.role },
        classIds: new Set(),
        degreeIds: new Set(),
        studentIds: new Set(),
        projectIds: new Set(),
    };
    for (const { kind, id } of scopes) {
        if (kind === 'class') access.classIds.add(id);
        else if (kind === 'degree') access.degreeIds.add(id);
        else if (kind === 'student') access.studentIds.add(id);
        else access.projectIds.add(id);
    }
    return access;
}

export async function teachingAccess(
    db: Pick<AppDatabase, 'all'>,
    actor: TeacherActor,
): Promise<TeacherAccess> {
    const scopes =
        actor.role === 'master'
            ? []
            : await db.all<TeachingScope>(teachingScopeQuery(actor.id));
    return accessFromScopes(actor, scopes);
}

// A signed-in request reads the current account and its grants in one snapshot.
export async function signedInTeacher(
    store: Pick<AppDatabase, 'select'>,
    actorId: number,
) {
    const state = await store
        .select({
            user: {
                id: users.id,
                role: users.role,
                username: users.username,
                fullName: users.fullName,
                email: users.email,
            },
            scopes: sql<TeachingScope[]>`
            CASE WHEN ${users.role} = 'master' THEN '[]'
            ELSE (SELECT json_group_array(json_object('kind', kind, 'id', id))
                  FROM (${teachingScopeQuery(actorId)}) AS scope)
            END
        `.mapWith((value: string): TeachingScope[] => JSON.parse(value)),
        })
        .from(users)
        .where(eq(users.id, actorId))
        .get();
    if (!state) return undefined;
    return {
        user: state.user,
        access: accessFromScopes(state.user, state.scopes),
    };
}

// Recheck the account and grants inside teacher submission transactions.
export async function currentTeacher(
    store: Pick<AppDatabase, 'select'>,
    actor: TeacherActor,
) {
    const state = await signedInTeacher(store, actor.id);
    if (!state)
        throw new InputError('Irakaslearen kontua ez dago erabilgarri.', 403);
    const { user, access } = state;
    const entry: EntryProvenance = {
        kind: 'teacher',
        teacherId: user.id,
        teacherName: user.fullName || user.username,
    };
    return { access, entry };
}
export const isMaster = (access: TeacherAccess) =>
    access.actor.role === 'master';
export const canReadStudent = (access: TeacherAccess, id: number) =>
    isMaster(access) || access.studentIds.has(id);
export const canReadProject = (access: TeacherAccess, id: number) =>
    isMaster(access) || access.projectIds.has(id);
export function requireStudent(access: TeacherAccess, id: number) {
    if (!canReadStudent(access, id))
        throw new InputError(
            'Ikasle honen jarraipena ikusteko baimenik ez duzu.',
            403,
        );
}
export function requireProject(access: TeacherAccess, id: number) {
    if (!canReadProject(access, id))
        throw new InputError('Proiektu honetarako baimenik ez duzu.', 403);
}
export function requireClass(access: TeacherAccess, id: number) {
    if (!isMaster(access) && !access.classIds.has(id))
        throw new InputError('Klase honetarako baimenik ez duzu.', 403);
}
export function requireMaster(access: TeacherAccess) {
    if (!isMaster(access))
        throw new InputError('Master baimena behar da.', 403);
}
export const studentFilter = (access: TeacherAccess) =>
    isMaster(access)
        ? undefined
        : inArray(studentRecords.id, [...access.studentIds]);
export const classFilter = (access: TeacherAccess) =>
    isMaster(access) ? undefined : inArray(classes.id, [...access.classIds]);
export const projectFilter = (access: TeacherAccess) =>
    isMaster(access) ? undefined : inArray(projects.id, [...access.projectIds]);
