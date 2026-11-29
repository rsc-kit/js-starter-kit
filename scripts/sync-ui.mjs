// The UI is the Laravel starter kit's: its resources/js is src here and its
// resources/css is src/css, and what is not on the list below is copied byte
// for byte. What is on it is this kit's own - the files where the Laravel kit
// calls rpc() or names Laravel's middleware, and the server code that answers
// instead of a backend.
//
//   node scripts/sync-ui.mjs ../laravel-starter-kit          copy it here
//   node scripts/sync-ui.mjs ../laravel-starter-kit --check  fail on any drift
//
// A change to a shared page is made in the Laravel kit and copied out, so the
// kits cannot drift apart one fix at a time. CI runs --check against its main.
// A change to an own file is made here, and the Laravel kit's version of it is
// the one to read first.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const [source, flag] = process.argv.slice(2);

const own = new Set([
    // What names the backend, the stylesheet's sources, and the welcome
    // page's account of where a read goes.
    'js/kit.ts',
    'js/app/layout.tsx',
    'js/app/page.tsx',
    'css/sources.css',

    // Guards: Laravel's middleware names there, async functions here.
    'js/app/(app)/middleware.ts',
    'js/app/(app)/dashboard/middleware.ts',
    'js/app/(app)/settings/appearance/middleware.ts',
    'js/app/(app)/settings/profile/middleware.ts',
    'js/app/(app)/settings/security/middleware.ts',
    'js/app/(auth)/middleware.ts',
    'js/app/(auth)/two-factor-challenge/middleware.ts',
    'js/app/email/verify/middleware.ts',
    'js/app/user/confirm-password/middleware.ts',

    // Pages and sections that read through rpc() there.
    'js/app/(app)/settings/profile/page.tsx',
    'js/app/(app)/settings/security/page.tsx',
    'js/app/(app)/user-menu.section.tsx',
    'js/app/(auth)/login/page.tsx',
    'js/app/(auth)/register/page.tsx',
    'js/app/(auth)/reset-password/[token]/page.tsx',
    'js/app/email/verify/page.tsx',
    'js/components/auth-status.tsx',
    'js/components/welcome-nav.tsx',

    // Routes Laravel answers itself: the passkey ceremonies and the link a
    // verification email carries.
    'js/app/auth/verify-email/[token]/route.ts',
    'js/app/passkeys/confirm/options/route.ts',
    'js/app/passkeys/confirm/route.ts',
    'js/app/passkeys/login/options/route.ts',
    'js/app/passkeys/login/route.ts',
    'js/app/user/passkeys/options/route.ts',
    'js/app/user/passkeys/route.ts',
]);

// Written by hand here, generated from the backend's manifest there; the
// server code under lib/ is this kit's backend. lib/utils.ts and
// lib/two-factor.ts are the Laravel kit's and stay shared.
const ownTree = (path) =>
    path.startsWith('js/server-actions/') ||
    (path.startsWith('js/lib/') && path !== 'js/lib/utils.ts' && path !== 'js/lib/two-factor.ts') ||
    /^js\/rsc-[^/]*\.d\.ts$/.test(path);

if (!source || !existsSync(join(source, 'resources'))) {
    console.error('usage: node scripts/sync-ui.mjs <laravel-starter-kit> [--check]');
    process.exit(2);
}

function walk(root, prefix, skip = () => false) {
    const out = [];
    const visit = (dir) => {
        if (!existsSync(dir)) return;
        for (const name of readdirSync(dir)) {
            const path = join(dir, name);
            if (skip(path)) continue;
            if (statSync(path).isDirectory()) visit(path);
            else out.push(prefix + relative(root, path));
        }
    };
    visit(root);

    return out;
}

// 'js/...' and 'css/...', in both kits.
const theirs = (path) => join(source, 'resources', path);
const ours = (path) => (path.startsWith('css/') ? join('src', path) : join('src', path.slice('js/'.length)));

const shared = (paths) => paths.filter((path) => !own.has(path) && !ownTree(path));

const there = shared([...walk(join(source, 'resources/js'), 'js/'), ...walk(join(source, 'resources/css'), 'css/')]);
const here = shared([...walk('src', 'js/', (path) => path === join('src', 'css')), ...walk('src/css', 'css/')]);

const drift = [];

for (const path of [...new Set([...there, ...here])].sort()) {
    const a = theirs(path);
    const b = ours(path);

    if (!existsSync(a)) drift.push(['only here', path]);
    else if (!existsSync(b)) drift.push(['missing', path]);
    else if (!readFileSync(a).equals(readFileSync(b))) drift.push(['differs', path]);
}

if (flag === '--check') {
    for (const [what, path] of drift) console.error(`${what}: ${ours(path)}`);
    if (drift.length) {
        console.error(`\n${drift.length} file(s) drifted from the Laravel kit. Make the change there, then run node scripts/sync-ui.mjs <it>.`);
        process.exit(1);
    }
    process.exit(0);
}

for (const [what, path] of drift) {
    if (what === 'only here') rmSync(ours(path));
    else {
        mkdirSync(dirname(ours(path)), { recursive: true });
        cpSync(theirs(path), ours(path));
    }
    console.log(`${what}: ${ours(path)}`);
}
