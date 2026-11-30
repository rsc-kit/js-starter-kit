import { Database as Sqlite } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import type { relations as Relations } from './relations';

export function open(file: string, relations: typeof Relations, migrationsFolder: string) {
    const client = new Sqlite(file, { create: true });
    client.run('PRAGMA journal_mode = WAL');
    client.run('PRAGMA foreign_keys = ON');
    // A write that finds another in progress waits for it, rather than failing at once.
    client.run('PRAGMA busy_timeout = 5000');

    const db = drizzle({ client, relations });
    migrate(db, { migrationsFolder });

    return db;
}
