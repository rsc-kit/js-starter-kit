// `bun run setup`: a .env with its secret filled, the dependencies installed
// and the app built - what `composer setup` is to the Laravel kit. Running it
// again changes nothing that is already set. The database needs no step: its
// migrations are applied when the server first opens it.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

if (!existsSync('.env')) copyFileSync('.env.example', '.env');

const secrets = {
    IDEAL_AUTH_SECRET: () => randomBytes(32).toString('base64url'),
};

const env = readFileSync('.env', 'utf8').replace(/^(\w+)=[ \t]*$/gm, (line, name) =>
    secrets[name] ? `${name}=${secrets[name]()}` : line,
);

writeFileSync('.env', env);

// Bun unless the setup itself was started by Node: `npm run setup` builds
// for Node, `bun run setup` for Bun.
const bun = Boolean(process.versions.bun) || process.env.npm_config_user_agent?.startsWith('bun');
const run = (command, args) => execFileSync(command, args, { stdio: 'inherit' });

if (bun) {
    run('bun', ['install']);
    run('bun', ['run', 'build']);
} else {
    run('npm', ['install']);
    run('npm', ['run', 'build:node']);
}
