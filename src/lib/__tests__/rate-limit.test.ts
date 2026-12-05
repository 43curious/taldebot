import { afterEach, beforeEach, expect, it } from 'vitest';
import { testDatabase } from './testDatabase';
import {
    codeMissLimit,
    guardedCodeLookup,
    isLimited,
    recordFailure,
    type RateLimit,
} from '../rateLimit';

let f: Awaited<ReturnType<typeof testDatabase>>;
beforeEach(async () => {
    f = await testDatabase();
});
afterEach(async () => {
    await f.close();
});

const limit: RateLimit = { name: 'test', max: 3, windowMs: 1000 };

it('limits a key after the maximum failures within its window', async () => {
    for (let i = 0; i < 2; i++) await recordFailure(f.db, limit, 'a', 100);
    await expect(isLimited(f.db, limit, 'a', 200)).resolves.toBe(false);
    await recordFailure(f.db, limit, 'a', 300);
    await expect(isLimited(f.db, limit, 'a', 400)).resolves.toBe(true);
    // Other keys and other limits are counted separately.
    await expect(isLimited(f.db, limit, 'b', 400)).resolves.toBe(false);
    await expect(
        isLimited(f.db, { ...limit, name: 'other' }, 'a', 400),
    ).resolves.toBe(false);
});

it('starts a new window once the previous one has ended', async () => {
    for (let i = 0; i < 3; i++) await recordFailure(f.db, limit, 'a', 0);
    await expect(isLimited(f.db, limit, 'a', 999)).resolves.toBe(true);
    await expect(isLimited(f.db, limit, 'a', 1000)).resolves.toBe(false);
    // The first failure in a new window restarts the count.
    await recordFailure(f.db, limit, 'a', 1000);
    await expect(isLimited(f.db, limit, 'a', 1001)).resolves.toBe(false);
});

it('stores hashed keys instead of addresses', async () => {
    await recordFailure(f.db, limit, '203.0.113.7');
    const rows = await f.client.execute('SELECT key FROM rate_limits');
    expect(String(rows.rows[0].key)).not.toContain('203.0.113.7');
});

it('counts only unknown codes and refuses lookups once limited', async () => {
    const known = () => Promise.resolve('Film project');
    const unknown = () => Promise.resolve(undefined);
    for (let i = 0; i < codeMissLimit.max * 2; i++)
        await expect(guardedCodeLookup(f.db, 'campus', known)).resolves.toEqual(
            { limited: false, value: 'Film project' },
        );

    for (let i = 0; i < codeMissLimit.max; i++)
        await expect(
            guardedCodeLookup(f.db, 'scanner', unknown),
        ).resolves.toEqual({ limited: false, value: undefined });
    // A valid code is refused too, so a limited address cannot keep probing.
    await expect(guardedCodeLookup(f.db, 'scanner', known)).resolves.toEqual({
        limited: true,
    });
    await expect(guardedCodeLookup(f.db, 'campus', known)).resolves.toEqual({
        limited: false,
        value: 'Film project',
    });
});

it('lets requests through when the counters are unavailable', async () => {
    await f.client.execute('DROP TABLE rate_limits');
    await recordFailure(f.db, limit, 'a');
    await expect(isLimited(f.db, limit, 'a')).resolves.toBe(false);
});
