// What makes this kit this kit. Every other file under src is the same in
// each rsc-kit starter kit - Laravel, Go and JavaScript - and is synced
// between them, apart from the few scripts/sync-ui.mjs lists as this kit's
// own; this one says which backend is answering.
export const kit = {
    backend: 'JavaScript',
    repository: 'https://github.com/rsc-kit/js-starter-kit',
    docs: 'https://docs.rsc-kit.dev/hosts/js/starter-kit/',
    where: [
        ['src/app', 'Pages, layouts and middleware.ts guards'],
        ['src/lib', 'What pages read: currentUser() is src/lib/auth.ts, on Drizzle and Better Auth'],
        ['src/server-actions', "What forms submit to: real 'use server' modules"],
    ],
} as const;
