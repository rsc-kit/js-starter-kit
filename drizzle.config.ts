import { defineConfig } from 'drizzle-kit';

// `npm run db:generate` after a change to the schema writes the SQL here; the
// app applies what it has not yet applied the first time it opens the
// database, under either runtime.
export default defineConfig({
    dialect: 'sqlite',
    schema: './src/lib/database/schema.ts',
    out: './database/migrations',
});
