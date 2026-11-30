import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// The Laravel kit's users table, with the columns Fortify adds for two-factor.
// Times are unix seconds. There is no sessions table: the session is a sealed
// cookie (ideal-auth), so nothing about a visitor is stored until they sign up.
export const users = sqliteTable('users', {
    id: integer().primaryKey({ autoIncrement: true }),
    name: text().notNull(),
    email: text().notNull().unique(),
    email_verified_at: integer({ mode: 'timestamp' }),
    password: text().notNull(),
    two_factor_secret: text(),
    two_factor_recovery_codes: text(),
    two_factor_confirmed_at: integer({ mode: 'timestamp' }),
    // The TOTP time step of the last code accepted, so no code works twice.
    two_factor_last_used: integer(),
    // Sessions begun before this are over: set when the password changes,
    // so a cookie someone else is holding stops working with it.
    sessions_valid_from: integer({ mode: 'timestamp' }),
    created_at: integer({ mode: 'timestamp' }).notNull(),
    updated_at: integer({ mode: 'timestamp' }).notNull(),
});

export const passkeys = sqliteTable(
    'passkeys',
    {
        id: integer().primaryKey({ autoIncrement: true }),
        user_id: integer()
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        name: text().notNull(),
        // base64url, as the browser reports it.
        credential_id: text().notNull().unique(),
        public_key: text().notNull(),
        counter: integer().notNull().default(0),
        transports: text({ mode: 'json' }).$type<string[]>(),
        aaguid: text(),
        created_at: integer({ mode: 'timestamp' }).notNull(),
        last_used_at: integer({ mode: 'timestamp' }),
    },
    (table) => [index('passkeys_user_id').on(table.user_id)],
);

// Sessions ended one at a time. The cookie is the whole session and nothing
// can be deleted to end it, so a logout is written down here instead: the
// user and the second the session began name it, as ideal-auth's guide has
// it, and the row can go once the session would have expired anyway.
export const revokedSessions = sqliteTable(
    'revoked_sessions',
    {
        id: integer().primaryKey({ autoIncrement: true }),
        user_id: integer()
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        issued_at: integer({ mode: 'timestamp' }).notNull(),
        expires_at: integer({ mode: 'timestamp' }).notNull(),
    },
    (table) => [index('revoked_sessions_user_issued').on(table.user_id, table.issued_at)],
);

// Passkey challenges that were answered. The challenge waits in a sealed
// cookie, and a cookie can be kept and sent again with the answer it was
// given: what makes a challenge good for one answer is this row, which can
// go once the challenge would have expired anyway.
export const spentChallenges = sqliteTable('spent_challenges', {
    challenge: text().primaryKey(),
    expires_at: integer({ mode: 'timestamp' }).notNull(),
});

export type UserRow = typeof users.$inferSelect;
export type PasskeyRow = typeof passkeys.$inferSelect;
