import {
    and,
    desc,
    eq,
    isNull,
    isNotNull,
    sql,
    type Column,
} from 'drizzle-orm';
import { z } from 'zod';
import { accountRequests, users } from '../../db/schema';
import type { AppDatabase } from './db';
import { requireMaster, type TeacherAccess } from './access';
import { hashPassword } from './auth';
import { InputError, positiveId } from './input';
import { accountSchema, insertAccount } from './userManagement';

export const accountRequestSchema = z.object({
    fullName: z.string().trim().min(1, 'Idatzi zure izena.').max(120),
    email: z.string().trim().email('Emaila ez da balioduna.').max(200),
    username: z
        .string()
        .trim()
        .min(3, 'Erabiltzaile-izenak gutxienez 3 karaktere behar ditu.')
        .max(60),
    password: z
        .string()
        .min(10, 'Pasahitzak gutxienez 10 karaktere behar ditu.')
        .max(200),
    message: z.string().trim().max(1000).default(''),
});

const sameName = (column: Column, username: string) =>
    sql`lower(${column}) = lower(${username})`;

/** Records a pending request; nobody can sign in with it until an administrator approves. */
export async function requestAccount(
    db: AppDatabase,
    data: z.input<typeof accountRequestSchema>,
) {
    const input = accountRequestSchema.parse(data);
    const hashedPassword = await hashPassword(input.password);
    return db.transaction(async (tx) => {
        const [taken, pending] = await Promise.all([
            tx.query.users.findFirst({
                where: sameName(users.username, input.username),
            }),
            tx.query.accountRequests.findFirst({
                where: and(
                    sameName(accountRequests.username, input.username),
                    isNull(accountRequests.decidedAt),
                ),
            }),
        ]);
        if (taken || pending)
            throw new InputError(
                'Erabiltzaile-izen hori hartuta dago. Aukeratu beste bat.',
            );
        const [request] = await tx
            .insert(accountRequests)
            .values({
                username: input.username,
                fullName: input.fullName,
                email: input.email,
                hashedPassword,
                message: input.message || null,
                createdAt: new Date().toISOString(),
            })
            .returning({ id: accountRequests.id });
        const masters = await tx.query.users.findMany({
            columns: { email: true },
            where: and(eq(users.role, 'master'), isNotNull(users.email)),
        });
        return {
            id: request.id,
            notify: masters.flatMap((row) => (row.email ? [row.email] : [])),
        };
    });
}

export function pendingAccountRequests(db: AppDatabase, access: TeacherAccess) {
    requireMaster(access);
    return db.query.accountRequests.findMany({
        columns: { hashedPassword: false },
        where: isNull(accountRequests.decidedAt),
        orderBy: desc(accountRequests.createdAt),
    });
}

async function openRequest(
    tx: Parameters<Parameters<AppDatabase['transaction']>[0]>[0],
    id: number,
) {
    const request = await tx.query.accountRequests.findFirst({
        where: eq(accountRequests.id, positiveId.parse(id)),
    });
    if (!request) throw new InputError('Eskaera ez da aurkitu.', 404);
    if (request.decidedAt || !request.hashedPassword)
        throw new InputError('Eskaera hau erabakita dago.', 409);
    return { ...request, hashedPassword: request.hashedPassword };
}

/** Creates the teacher account with the chosen degrees and classes. */
export async function approveAccountRequest(
    db: AppDatabase,
    access: TeacherAccess,
    id: number,
    grants: Pick<
        z.input<typeof accountSchema>,
        'role' | 'degreeIds' | 'classIds'
    >,
) {
    requireMaster(access);
    return db.transaction(async (tx) => {
        const request = await openRequest(tx, id);
        const userId = await insertAccount(
            tx,
            access,
            {
                username: request.username,
                fullName: request.fullName,
                email: request.email,
                role: grants.role,
                degreeIds: grants.degreeIds ?? [],
                classIds: grants.classIds ?? [],
            },
            request.hashedPassword,
        );
        await tx
            .update(accountRequests)
            .set({
                decidedAt: new Date().toISOString(),
                decidedBy: access.actor.id,
                outcome: 'approved',
                userId,
                hashedPassword: null,
            })
            .where(eq(accountRequests.id, request.id));
        return userId;
    });
}

export async function rejectAccountRequest(
    db: AppDatabase,
    access: TeacherAccess,
    id: number,
) {
    requireMaster(access);
    await db.transaction(async (tx) => {
        const request = await openRequest(tx, id);
        await tx
            .update(accountRequests)
            .set({
                decidedAt: new Date().toISOString(),
                decidedBy: access.actor.id,
                outcome: 'rejected',
                hashedPassword: null,
            })
            .where(eq(accountRequests.id, request.id));
    });
}
