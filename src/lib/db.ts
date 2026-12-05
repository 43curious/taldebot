import { drizzle } from 'drizzle-orm/libsql';
import { createClient } from '@libsql/client';
import * as schema from '../../db/schema';
import { databaseConfig } from './config';
import { measuredClient } from './requestMetrics';
import { scopedDatabase } from './databaseScope';

// Astro loads .env for development; deployed secrets come from the runtime.
const client = createClient(
    databaseConfig({ ...import.meta.env, ...process.env }),
);
export const mainDatabase = drizzle(measuredClient(client), { schema });
export type AppDatabase = typeof mainDatabase;

// Development only: a teacher in sandbox mode is redirected to the sandbox
// database for the whole request. Production uses the main client directly.
const scoped = scopedDatabase(mainDatabase);
export const db: AppDatabase = import.meta.env?.DEV ? scoped.db : mainDatabase;
export const runWithDatabase = scoped.run;
