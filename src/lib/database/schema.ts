import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// Better Auth's tables, with the columns its twoFactor and passkey plugins add
// and one of the kit's own: sessions.password_confirmed_at. The properties are
// the field names Better Auth asks for; the columns are snake_case. Ids are
// integers the database counts (`generateId: 'serial'`), and times are
// milliseconds.
//
// A change here, or to the plugins in src/lib/auth.ts, is followed by
// `bun run db:generate`: the app applies the migration it writes the next time
// it opens the database.
const timestamps = {
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
};

export const users = sqliteTable('users', {
    id: integer().primaryKey({ autoIncrement: true }),
    name: text().notNull(),
    email: text().notNull().unique(),
    emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
    image: text(),
    twoFactorEnabled: integer('two_factor_enabled', { mode: 'boolean' }).default(false),
    ...timestamps,
});

export const sessions = sqliteTable(
    'sessions',
    {
        id: integer().primaryKey({ autoIncrement: true }),
        userId: integer('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        token: text().notNull().unique(),
        expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
        ipAddress: text('ip_address'),
        userAgent: text('user_agent'),
        // When the password was last given in this session - Laravel's
        // auth.password_confirmed_at - so it ends with the session.
        passwordConfirmedAt: integer('password_confirmed_at', { mode: 'timestamp_ms' }),
        ...timestamps,
    },
    (table) => [index('sessions_user_id').on(table.userId)],
);

// How a user signs in: the "credential" account holds the password's hash.
export const accounts = sqliteTable(
    'accounts',
    {
        id: integer().primaryKey({ autoIncrement: true }),
        userId: integer('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        accountId: text('account_id').notNull(),
        providerId: text('provider_id').notNull(),
        accessToken: text('access_token'),
        refreshToken: text('refresh_token'),
        idToken: text('id_token'),
        accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
        refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
        scope: text(),
        password: text(),
        ...timestamps,
    },
    (table) => [index('accounts_user_id').on(table.userId)],
);

// Values that are good for a while: reset tokens, a login's second factor
// still owed, a passkey challenge.
export const verifications = sqliteTable(
    'verifications',
    {
        id: integer().primaryKey({ autoIncrement: true }),
        identifier: text().notNull(),
        value: text().notNull(),
        expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
        ...timestamps,
    },
    (table) => [index('verifications_identifier').on(table.identifier)],
);

// The TOTP secret and the recovery codes, each encrypted with the app secret.
export const twoFactors = sqliteTable(
    'two_factors',
    {
        id: integer().primaryKey({ autoIncrement: true }),
        userId: integer('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        secret: text().notNull(),
        backupCodes: text('backup_codes').notNull(),
        // False until a code from the app confirms the setup.
        verified: integer({ mode: 'boolean' }).default(true),
        failedVerificationCount: integer('failed_verification_count').default(0),
        lockedUntil: integer('locked_until', { mode: 'timestamp_ms' }),
    },
    (table) => [index('two_factors_user_id').on(table.userId), index('two_factors_secret').on(table.secret)],
);

export const passkeys = sqliteTable(
    'passkeys',
    {
        id: integer().primaryKey({ autoIncrement: true }),
        userId: integer('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        name: text(),
        publicKey: text('public_key').notNull(),
        // base64url, as the browser reports it.
        credentialID: text('credential_id').notNull(),
        counter: integer().notNull(),
        deviceType: text('device_type').notNull(),
        backedUp: integer('backed_up', { mode: 'boolean' }).notNull(),
        transports: text(),
        aaguid: text(),
        createdAt: integer('created_at', { mode: 'timestamp_ms' }),
        // The kit's own: Better Auth does not keep it, and the security page shows it.
        lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' }),
    },
    (table) => [index('passkeys_user_id').on(table.userId), index('passkeys_credential_id').on(table.credentialID)],
);

export type UserRow = typeof users.$inferSelect;
export type PasskeyRow = typeof passkeys.$inferSelect;
