# rsc-kit JavaScript Starter Kit

React Server Components with nothing behind them but JavaScript, rendered by
[rsc-kit](https://docs.rsc-kit.dev). The UI is the one the Laravel starter kit
ships, with the same routes and the same forms; here a page reads by calling
an async function, a `middleware.ts` guard is an async function that
redirects, and a form submits to a `"use server"` module. There is no backend
process and no `rpc()`.

It includes registration, login, email verification, password reset, password
confirmation, two-factor authentication with recovery codes, passkeys, profile
and security settings, appearance and account deletion. Users live in SQLite
through [Drizzle](https://orm.drizzle.team), sessions and passwords are
[ideal-auth](https://www.npmjs.com/package/ideal-auth)'s, and passkeys are
[SimpleWebAuthn](https://simplewebauthn.dev)'s.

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
| `src/app` | Pages, layouts, `middleware.ts` guards and `route.ts` routes: the passkey ceremonies and the email verification link |
| `src/server-actions` | What forms submit to, one `"use server"` module per form's subject |
| `src/lib` | Users, sessions, guards, passwords, TOTP, passkeys, rate limits, signed links and mail |
| `src/lib/database` | The Drizzle schema, and the one file per runtime that opens SQLite |
| `database/migrations` | Applied in order when the server first opens the database; `bun run db:generate` writes the next one from the schema |

Everything else under `src` is the Laravel kit's, byte for byte.
`node scripts/sync-ui.mjs ../laravel-starter-kit` copies it in, and `--check`
fails on any drift; the files that are this kit's own are listed at the top of
the script.

## Production

```bash
bun run build
bun start
```

`bun start` runs `.output/server/index.mjs`, which reads `.env`. Set
`APP_URL` to the address visitors use, since links and passkeys are bound to
it and cookies are marked secure when it is `https`, and `IDEAL_AUTH_SECRET`
to at least 32 random characters. `PORT` is where it listens, 3000 by default.
`APP_ENV` is `production` unless set: a password is then at least 12
characters, as the Laravel kit's are in production; `local`, as `.env.example`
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

Only two files know which runtime they are on: `src/lib/database/index.ts`
opens SQLite with `bun:sqlite` or `node:sqlite`, and `src/lib/hash.ts` checks
a password hashed before with bcrypt using `Bun.password` or bcryptjs. New
hashes are scrypt from `node:crypto` on both, off the main thread, so a
database moves between them with every password still good.

## License

MIT.
