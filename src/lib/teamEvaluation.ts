import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import {
    assignmentMembers,
    classes,
    confirmedAssignments,
    enrollments,
    projects,
    studentRecords,
    students,
    surveyCollections,
} from '../../db/schema';
import {
    currentTeacher,
    requireClass,
    requireProject,
    type TeacherAccess,
} from './access';
import type { AppDatabase } from './db';
import { rowBatches } from './dbBatches';
import { InputError, positiveId } from './input';
import { uniqueProjectAccessCode } from './projectOperations';
import { launchReflectionInTransaction } from './reflections';
import { academicPeriod, type DataSession } from './studentIdentity';
import type { Allocation } from './trackingTypes';

const evaluationSchema = z.object({
    name: z.string().trim().min(1, 'Idatzi ebaluazioaren izena.').max(120),
    classId: positiveId,
    launchKey: z.string().uuid(),
    members: z
        .array(z.object({ studentId: positiveId, teamNumber: positiveId }))
        .min(1, 'Esleitu gutxienez ikasle bat talde batera.'),
});

export async function evaluationRoster(
    store: DataSession,
    access: TeacherAccess,
    classId: number,
) {
    requireClass(access, classId);
    return store
        .select({
            id: studentRecords.id,
            name: studentRecords.name,
            email: studentRecords.email,
        })
        .from(studentRecords)
        .where(
            and(
                eq(studentRecords.needsReview, false),
                inArray(
                    studentRecords.id,
                    store
                        .select({ id: enrollments.studentId })
                        .from(enrollments)
                        .where(
                            and(
                                eq(enrollments.classId, classId),
                                isNull(enrollments.endedAt),
                            ),
                        ),
                ),
            ),
        )
        .orderBy(asc(studentRecords.name), asc(studentRecords.id));
}

export async function createTeamEvaluation(
    db: AppDatabase,
    access: TeacherAccess,
    raw: z.input<typeof evaluationSchema>,
) {
    const parsed = evaluationSchema.safeParse(raw);
    if (!parsed.success)
        throw new InputError(
            parsed.error.issues[0]?.message ||
                'Berrikusi ebaluazioaren datuak.',
        );
    const { name, classId, launchKey, members } = parsed.data;
    const placement = new Map(
        members.map(({ studentId, teamNumber }) => [studentId, teamNumber]),
    );
    if (placement.size !== members.length)
        throw new InputError('Ikasle bakoitza talde bakarrean egon daiteke.');

    return db.transaction(async (tx) => {
        const { access: current } = await currentTeacher(tx, access.actor);
        requireClass(current, classId);
        const existing = await tx.query.surveyCollections.findFirst({
            where: eq(surveyCollections.launchKey, launchKey),
        });
        if (existing) {
            const project = existing.projectId
                ? await tx.query.projects.findFirst({
                      where: eq(projects.id, existing.projectId),
                  })
                : undefined;
            const teams = existing.assignmentSnapshot?.teams;
            if (
                project?.surveySettings?.evaluationOnly?.classId !== classId ||
                existing.kind !== 'reflection' ||
                existing.createdBy !== current.actor.id ||
                existing.classId !== classId ||
                existing.projectName !== name ||
                !teams ||
                teams.reduce(
                    (count, team) => count + team.members.length,
                    0,
                ) !== members.length ||
                teams.some((team) =>
                    team.members.some(
                        ({ studentId }) =>
                            placement.get(studentId) !== team.teamNumber,
                    ),
                )
            )
                throw new InputError('Hasiera-eskaera ez dator bat.', 409);
            requireProject(current, project.id);
            return existing.id;
        }

        const [parent, roster] = await Promise.all([
            tx.query.classes.findFirst({ where: eq(classes.id, classId) }),
            evaluationRoster(tx, current, classId),
        ]);
        if (!parent) throw new InputError('Klasea ez dago erabilgarri.', 404);
        const people = roster.filter((person) => placement.has(person.id));
        if (people.length !== placement.size)
            throw new InputError(
                'Ikasleren bat ez dago klaseko zerrendan edo identitatea berrikusi behar da.',
                409,
            );
        const byTeam = new Map<number, number[]>();
        for (const { id } of people) {
            const team = placement.get(id)!;
            const ids = byTeam.get(team) ?? [];
            ids.push(id);
            byTeam.set(team, ids);
        }
        const allocation: Allocation[] = [...byTeam]
            .sort(([first], [second]) => first - second)
            .map(([teamNumber, studentIds]) => ({
                teamNumber,
                studentIds,
                justification: 'Irakasleak emandako taldeak.',
            }));

        const date = new Date();
        const [project] = await tx
            .insert(projects)
            .values({
                name,
                projectType: 'balanced',
                status: 'active',
                ownerId: current.actor.id,
                academicPeriod: academicPeriod(date),
                collectionYear: parent.year,
                numTeams: allocation.length,
                accessCode: await uniqueProjectAccessCode(tx),
                surveySettings: { evaluationOnly: { classId } },
            })
            .returning();
        for (const batch of rowBatches(people))
            await tx.insert(students).values(
                batch.map(({ id, name, email }) => ({
                    projectId: project.id,
                    studentRecordId: id,
                    name,
                    email,
                })),
            );

        const [assignment] = await tx
            .insert(confirmedAssignments)
            .values({
                originProjectId: project.id,
                projectId: project.id,
                projectName: name,
                revision: 1,
                algorithmVersion: 'v2',
                allocation,
                confirmedBy: current.actor.id,
                confirmedAt: date.toISOString(),
            })
            .returning();
        for (const batch of rowBatches(members))
            await tx.insert(assignmentMembers).values(
                batch.map((member) => ({
                    ...member,
                    assignmentId: assignment.id,
                })),
            );

        return launchReflectionInTransaction(tx, current, {
            projectId: project.id,
            assignmentId: assignment.id,
            classId,
            launchKey,
        });
    });
}
