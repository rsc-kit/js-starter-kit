// What the welcome page says about this kit: which backend is answering, and
// where things are. The UI is this kit's own; it began as the Laravel kit's
// and is no longer kept in step with it.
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
