import { createHash } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { rateLimits } from '../../db/schema';
import type { AppDatabase } from './db';

// Counters live in the database because serverless instances share no memory.
// Only failures are counted, so ordinary use never reaches a limit.

export interface RateLimit {
    name: string;
    max: number;
    windowMs: number;
}

const minute = 60_000;
/** Failed sign-ins for one account from one address. */
export const loginAccountLimit: RateLimit = {
    name: 'login-account',
    max: 10,
    windowMs: 15 * minute,
};
/** Failed sign-ins from one address across accounts. */
export const loginAddressLimit: RateLimit = {
    name: 'login-address',
    max: 50,
    windowMs: 15 * minute,
};
/** Account requests from one address; every request counts, not only failures. */
export const accountRequestLimit: RateLimit = {
    name: 'account-request',
    max: 5,
    windowMs: 60 * minute,
};
/**
 * Unknown access codes from one address. A class behind one campus address
 * stays far below it; trying every code from one address takes weeks.
 */
export const codeMissLimit: RateLimit = {
    name: 'code-miss',
    max: 100,
    windowMs: 10 * minute,
};

type Store = Pick<AppDatabase, 'select' | 'run'>;

// Limits are an extra layer: if the counters cannot be read or written (for
// example before the migration runs), requests proceed as before.
function reportUnavailable(error: unknown) {
    console.error('[rate-limit] counters unavailable', error);
}

const keyFor = (limit: RateLimit, value: string) =>
    createHash('sha256')
        .update(`${limit.name}:${value}`)
        .digest('base64url')
        .slice(0, 32);

export async function isLimited(
    db: Store,
    limit: RateLimit,
    value: string,
    now = Date.now(),
) {
    const [row] = await db
        .select({ hits: rateLimits.hits, windowStart: rateLimits.windowStart })
        .from(rateLimits)
        .where(eq(rateLimits.key, keyFor(limit, value)))
        .catch((error) => {
            reportUnavailable(error);
            return [];
        });
    return (
        !!row && row.windowStart > now - limit.windowMs && row.hits >= limit.max
    );
}

/** Counts one failure in the current window. */
export async function recordFailure(
    db: Store,
    limit: RateLimit,
    value: string,
    now = Date.now(),
) {
    const expired = now - limit.windowMs;
    try {
        // SQLite evaluates both assignments against the row before the update.
        await db.run(sql`
        INSERT INTO rate_limits (key, window_start, hits)
        VALUES (${keyFor(limit, value)}, ${now}, 1)
        ON CONFLICT (key) DO UPDATE SET
            hits = CASE WHEN window_start <= ${expired} THEN 1 ELSE hits + 1 END,
            window_start = CASE WHEN window_start <= ${expired}
                THEN excluded.window_start ELSE window_start END
    `);
        // Occasionally drop counters whose windows ended a day ago.
        if (Math.random() < 0.02)
            await db.run(
                sql`DELETE FROM rate_limits WHERE window_start < ${now - 24 * 60 * minute}`,
            );
    } catch (error) {
        reportUnavailable(error);
    }
}

/** The caller's address, or a shared bucket when the runtime cannot tell. */
export function requestAddress(context: { clientAddress: string }) {
    try {
        return context.clientAddress || 'unknown';
    } catch {
        return 'unknown';
    }
}

/**
 * Looks up an access code unless the address has tried too many unknown
 * codes. Unknown codes count against the address.
 */
export async function guardedCodeLookup<T>(
    db: Store,
    address: string,
    lookup: () => Promise<T | undefined>,
): Promise<{ limited: true } | { limited: false; value: T | undefined }> {
    const [limited, value] = await Promise.all([
        isLimited(db, codeMissLimit, address),
        lookup(),
    ]);
    if (limited) return { limited: true };
    if (value === undefined) await recordFailure(db, codeMissLimit, address);
    return { limited: false, value };
}
