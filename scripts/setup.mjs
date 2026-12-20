// `bun run setup`: a .env with its secret filled, the dependencies installed
// and the app built - what `composer setup` is to the Laravel kit. Running it
// again changes nothing that is already set. The database needs no step: its
// migrations are applied when the server first opens it.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

if (!existsSync('.env')) copyFileSync('.env.example', '.env');

const secrets = {
    BETTER_AUTH_SECRET: () => randomBytes(32).toString('base64url'),
};

let env = readFileSync('.env', 'utf8').replace(/^(\w+)=[ \t]*$/gm, (line, name) =>
    secrets[name] ? `${name}=${secrets[name]()}` : line,
);

// A .env from before a secret was added - IDEAL_AUTH_SECRET's, say - is given it.
for (const [name, make] of Object.entries(secrets)) {
    if (!new RegExp(`^${name}=`, 'm').test(env)) env = `${env.replace(/\n*$/, '\n')}${name}=${make()}\n`;
}

writeFileSync('.env', env);

// Bun unless the setup itself was started by Node. No build: `dev` writes the
// server-action stubs as it starts, and a build is for when the app is deployed.
const bun = Boolean(process.versions.bun) || process.env.npm_config_user_agent?.startsWith('bun');

execFileSync(bun ? 'bun' : 'npm', ['install'], { stdio: 'inherit' });
