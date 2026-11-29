import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/node-sqlite';
import { migrate } from 'drizzle-orm/node-sqlite/migrator';
import type { relations as Relations } from './relations';

export function open(file: string, relations: typeof Relations, migrationsFolder: string) {
    const client = new DatabaseSync(file);
    client.exec('PRAGMA journal_mode = WAL');
    client.exec('PRAGMA foreign_keys = ON');

    const db = drizzle({ client, relations });
    migrate(db, { migrationsFolder });

    return db;
}
