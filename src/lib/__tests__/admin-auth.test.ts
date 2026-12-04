import { expect, it, vi } from 'vitest';
import { onRequest } from '../../middleware';
import { users } from '../../../db/schema';
import { testDatabase } from './testDatabase';

const database = vi.hoisted(() => ({
    db: undefined as import('../db').AppDatabase | undefined,
}));
vi.mock('../db', () => ({
    get db() {
        return database.db;
    },
}));

it('blocks forged legacy cookies and protects both pages and API routes', async () => {
    const fixture = await testDatabase();
    database.db = fixture.db;
    try {
        const [teacher] = await fixture.db
            .insert(users)
            .values({
                username: 'test',
                hashedPassword: 'unused',
                role: 'master',
            })
            .returning({ id: users.id });
        for (const path of [
            '/admin/classes',
            '/admin/dashboard',
            '/api/admin/export-data',
        ]) {
            const next = vi.fn(async () => new Response('ok'));
            const context = {
                locals: {},
                url: new URL(`https://example.com${path}`),
                cookies: { get: () => ({ value: 'active' }) },
                session: {
                    get: async (): Promise<number | undefined> => undefined,
                },
                redirect: (url: string) =>
                    Response.redirect(`https://example.com${url}`),
            };
            const response = await onRequest(context as any, next);
            expect(response?.status).toBe(path.startsWith('/api/') ? 401 : 302);
            expect(next).not.toHaveBeenCalled();
            context.session.get = async () => teacher.id;
            expect((await onRequest(context as any, next))?.status).toBe(200);
            context.session.get = async () => teacher.id + 1;
            expect((await onRequest(context as any, next))?.status).toBe(
                path.startsWith('/api/') ? 401 : 302,
            );
        }
    } finally {
        await fixture.close();
        database.db = undefined;
    }
});
