import { Database as Sqlite } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import type { relations as Relations } from './relations';

export function open(file: string, relations: typeof Relations, migrationsFolder: string) {
    const client = new Sqlite(file, { create: true });
    client.run('PRAGMA journal_mode = WAL');
    client.run('PRAGMA foreign_keys = ON');

    const db = drizzle({ client, relations });
    migrate(db, { migrationsFolder });

    return db;
}
