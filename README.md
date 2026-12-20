# rsc-kit JavaScript Starter Kit

React Server Components with nothing behind them but JavaScript, rendered by
[rsc-kit](https://docs.rsc-kit.dev). The UI is the kit's own, with the routes
and forms of a Laravel starter kit; a page reads by calling
an async function, a `middleware.ts` guard is an async function that
redirects, and a form submits to a `"use server"` module. There is no backend
process and no `rpc()`.

It includes registration, login, email verification, password reset, password
confirmation, two-factor authentication with recovery codes, passkeys, profile
and security settings, appearance and account deletion. Users live in SQLite
through [Drizzle](https://orm.drizzle.team), and authentication is
[Better Auth](https://www.better-auth.com)'s: email and password, email
verification, its two-factor and passkey plugins, and sessions in the same
database. `src/lib/auth.ts` configures it, with rsc-kit's `rscKitCookies()`
last among the plugins, and `src/app/api/auth/[...all]/route.ts` mounts its
handler.

## Getting started

```bash
bun create rsc-kit my-app --kit js
cd my-app
bun run dev
```

Open the app at [localhost:3000](http://localhost:3000). With `MAIL_HOST`
unset, emails, including verification and reset links, are written to the dev
server's output.

Cloned rather than created, run `bun install && bun run setup` first: it
writes `.env` with a fresh secret and installs the dependencies.

The guide is at
[docs.rsc-kit.dev/hosts/js/starter-kit](https://docs.rsc-kit.dev/hosts/js/starter-kit/).

## Where things are

| | |
|---|---|
| `src/app` | Pages, layouts, `middleware.ts` guards and `route.ts` routes: the passkey ceremonies, the email verification link and Better Auth's handler under `/api/auth` |
| `src/server-actions` | What forms submit to, one `"use server"` module per form's subject |
| `src/lib` | Better Auth's configuration, guards, two-factor settings, the passkey ceremonies in the browser, rate limits and mail |
| `src/lib/database` | The Drizzle schema, and the one file per runtime that opens SQLite |
| `database/migrations` | Applied in order when the server first opens the database; `bun run db:generate` writes the next one from the schema |

The UI is this kit's own: change any of it. It began as the Laravel kit's and
is no longer synced with it.

## End-to-end tests

`e2e/` drives the kit in a browser with Playwright: signing up and verifying,
signing in, password reset, settings, two-factor and passkeys. Start the
built app with mail pointed at the suite's sink, then run it:

```bash
APP_URL=http://localhost:3000 MAIL_HOST=127.0.0.1 MAIL_PORT=2525 bun start
cd e2e && npm install && npx playwright install chromium && npx playwright test
```

`E2E_CHANNEL=chrome npx playwright test` uses the installed Google Chrome
instead of downloading Chromium.

## Production

```bash
bun run build
bun start
```

`bun start` runs `.output/server/index.mjs`, which reads `.env`. Set
`APP_URL` to the address visitors use, since links and passkeys are bound to
it and cookies are marked secure when it is `https`, and `BETTER_AUTH_SECRET`
to at least 32 random characters. Better Auth's base url is `APP_URL`, so
`BETTER_AUTH_URL` need not be set. `PORT` is where it listens, 3000 by default.
`APP_ENV` is `production` unless set: a password is then at least 12
characters; `local`, as `.env.example`
has it, accepts 8.

To ship one file instead, compile the app into a binary. It reads `.env`
from the directory it runs in:

```bash
bun run compile     # builds, then dist/app
./dist/app
```

`bun run compile:aot`, after a build, compiles the same binary to machine
code with Bun 1.5's experimental `--aot`: about half the size and a faster
start. Build it on the platform you deploy to.

Rate limits are kept in memory, so they are per process. Run more than one,
and give `src/lib/rate-limit.ts` a shared store.

## Running on Node

The same app runs on Node 24, with nothing to change:

```bash
npm install
npm run dev:node
npm run build:node
npm run start:node
```

Only `src/lib/database/index.ts` knows which runtime it is on: it opens
SQLite with `bun:sqlite` or `node:sqlite`. Passwords are Better Auth's scrypt
hashes on both, so a database moves between them with every password still
good.

## Upgrading from a kit on ideal-auth

Kits before Better Auth kept users, passwords and two-factor secrets in
another shape. Their migrations are replaced, not added to: start from a new
database. Existing users' password hashes, two-factor secrets and passkeys are
not migrated, so they register again.

## License

MIT.
