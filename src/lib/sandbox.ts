import { createClient, type Client } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { eq } from 'drizzle-orm';
import { rm } from 'node:fs/promises';
import * as schema from '../../db/schema';
import { signedInTeacher, type TeacherAccess } from './access';
import { mainDatabase, runWithDatabase, type AppDatabase } from './db';
import { InputError } from './input';
import { measuredClient } from './requestMetrics';
import { reflectionTeam } from './reflectionQuestionnaire';
import { sandboxAnswers } from './sandboxAnswers';
import { importStudents } from './studentIdentity';
import { requireSurvey, submitCollectionSurvey } from './surveyCollections';

// A separate database for trying every teacher step with fictional students.
// Development only: production builds never enable it, and students reach it
// only through the teacher's own browser session.

export const sandboxAvailable = Boolean(import.meta.env?.DEV);

const sandboxUrl = process.env.SANDBOX_DATABASE_URL || 'file:sqlite.sandbox.db';
if (!sandboxUrl.startsWith('file:'))
    throw new Error('SANDBOX_DATABASE_URL must use file:');

export const sandboxStudents = [
    'Ane Agirre',
    'Iker Etxeberria',
    'Leire Arana',
    'Unai Zubiri',
    'Maialen Otxoa',
    'Mikel Uriarte',
    'Oihane Lasa',
    'Eneko Larrañaga',
    'Nahia Goikoetxea',
    'Aitor Elizondo',
    'Irati Beristain',
    'Garazi Iturbe',
];

type Sandbox = { client: Client; db: AppDatabase; teachers: Set<number> };
let opening: Promise<Sandbox> | undefined;

async function open(): Promise<Sandbox> {
    if (!sandboxAvailable) throw new Error('The sandbox is development only.');
    const client = createClient({ url: sandboxUrl });
    const { migrateDatabase } = await import('../../scripts/migrations');
    await migrateDatabase(client);
    return {
        client,
        db: drizzle(measuredClient(client), { schema }),
        teachers: new Set(),
    };
}

function sandbox() {
    opening ??= open().catch((error) => {
        opening = undefined;
        throw error;
    });
    return opening;
}

// The signed-in teacher becomes a master of the sandbox under the same ID, so
// sessions work unchanged. The first teacher also gets the fictional class.
async function prepareTeacher(box: Sandbox, teacherId: number) {
    if (box.teachers.has(teacherId)) return;
    const user = await mainDatabase.query.users.findFirst({
        where: eq(schema.users.id, teacherId),
    });
    if (!user) return;
    const { db } = box;
    await db
        .insert(schema.users)
        .values({
            id: user.id,
            username: user.username,
            fullName: user.fullName,
            hashedPassword: 'sandbox',
            role: 'master',
        })
        .onConflictDoUpdate({
            target: schema.users.id,
            set: { username: user.username, role: 'master' },
        });
    if (!(await db.query.degrees.findFirst())) {
        const [degree] = await db
            .insert(schema.degrees)
            .values({ name: 'Proba-gradua' })
            .returning();
        const [group] = await db
            .insert(schema.classes)
            .values({ name: 'Proba-taldea', year: 1, degreeId: degree.id })
            .returning();
        const { access } = (await signedInTeacher(db, user.id))!;
        await importStudents(
            db,
            access,
            group.id,
            sandboxStudents.map((name) => ({
                name,
                email: `${name.toLowerCase().replace(/ñ/g, 'n').replace(/\s+/g, '.')}@example.com`,
            })),
        );
    }
    box.teachers.add(teacherId);
}

/** Runs a whole request, rendering included, against the sandbox database. */
export async function runInSandbox(
    teacherId: number | undefined,
    handle: () => Promise<Response>,
) {
    const box = await sandbox();
    if (teacherId) await prepareTeacher(box, teacherId);
    return runWithDatabase(box.db, async () => {
        const response = await handle();
        // Read the body here: a streamed page would otherwise finish rendering
        // outside the scope and read the main database.
        const empty = [101, 204, 205, 304].includes(response.status);
        const body = empty ? null : await response.arrayBuffer();
        return new Response(body, {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
        });
    });
}

/** Deletes the sandbox; the next sandbox request starts from the seed. */
export async function resetSandbox() {
    const box = await opening?.catch(() => undefined);
    opening = undefined;
    box?.client.close();
    const file = sandboxUrl.slice('file:'.length);
    await Promise.all(
        ['', '-wal', '-shm', '-journal'].map((suffix) =>
            rm(`${file}${suffix}`, { force: true }),
        ),
    );
}

/**
 * Answers an open survey for every pending student, through the same path as
 * a student entering the project code when the survey has one.
 */
export async function simulateResponses(
    db: AppDatabase,
    access: TeacherAccess,
    surveyId: number,
) {
    if (!sandboxAvailable) throw new InputError('Proba modua ez dago.', 404);
    const { survey, audience, version } = await requireSurvey(
        db,
        access,
        surveyId,
    );
    if (survey.closedAt) throw new InputError('Inkesta itxita dago.', 409);
    const answered = new Set(
        (
            await db.query.surveyResponses.findMany({
                where: eq(schema.surveyResponses.surveyId, survey.id),
                columns: { studentId: true },
            })
        ).map((row) => row.studentId),
    );
    const project = survey.projectId
        ? await db.query.projects.findFirst({
              where: eq(schema.projects.id, survey.projectId),
          })
        : undefined;
    const accessCode =
        project?.accessCode &&
        project.surveySettings?.activeSurveyId === survey.id
            ? project.accessCode
            : undefined;
    const everyone = audience.map((person) => person.studentId);
    let count = 0;
    for (const person of audience) {
        if (answered.has(person.studentId)) continue;
        const peers =
            survey.kind === 'reflection'
                ? (reflectionTeam(
                      survey.assignmentSnapshot,
                      person.studentId,
                  )?.members.map((member) => member.studentId) ?? [])
                : everyone;
        await submitCollectionSurvey(
            db,
            accessCode
                ? {
                      accessCode,
                      surveyId: survey.id,
                      studentId: person.studentId,
                  }
                : { access, surveyId: survey.id, studentId: person.studentId },
            sandboxAnswers(version.questions, person.studentId, peers),
            true,
        );
        count++;
    }
    return count;
}

/** Student links for an open code survey, to answer as each student. */
export async function sandboxStudentLinks(db: AppDatabase, surveyId: number) {
    const survey = await db.query.surveyCollections.findFirst({
        where: eq(schema.surveyCollections.id, surveyId),
    });
    const project = survey?.projectId
        ? await db.query.projects.findFirst({
              where: eq(schema.projects.id, survey.projectId),
          })
        : undefined;
    const code =
        project?.surveySettings?.activeSurveyId === surveyId
            ? project.accessCode
            : null;
    return (studentId: number) =>
        code ? `/student/form/${code}?student=${studentId}` : undefined;
}
