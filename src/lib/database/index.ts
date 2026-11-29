import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { SQLiteAsyncDatabase } from 'drizzle-orm/sqlite-core';
import { relations } from './relations';

export * from './schema';

/**
 * The database, opened and migrated on first use.
 *
 * The one place the runtime decides anything about storage: bun:sqlite under
 * Bun, node:sqlite under Node. Both are synchronous SQLite drivers behind the
 * same drizzle API, so nothing past this file knows which one it got.
 */
export type Database = SQLiteAsyncDatabase<'sync', unknown, typeof relations>;

const onBun = typeof process.versions.bun === 'string';

const driver = onBun
    ? await import('./bun')
    : await import('./node');

let opened: Database | null = null;

export function db(): Database {
    if (opened) {
        return opened;
    }

    const file = resolve(process.env.DB_DATABASE || 'database/database.sqlite');
    mkdirSync(dirname(file), { recursive: true });

    opened = driver.open(file, relations, resolve('database/migrations'));

    return opened;
}
