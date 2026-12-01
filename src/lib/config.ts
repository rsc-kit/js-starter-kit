/**
 * What the app is told by its environment. Read when asked rather than at
 * import, so a value set after the module loaded - a test, a platform that
 * injects env late - is still the one used.
 */
export const config = {
    get name(): string {
        return process.env.APP_NAME || 'rsc-kit';
    },
    get url(): string {
        return (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
    },
    /**
     * Seals the session and signs every link this app emails. Too short, it
     * is refused here, by name: left to the libraries it is handed to, every
     * session read as a guest's and nothing said why.
     *
     * The build runs the app, so it asks too. A build machine that is not
     * given the secret sets SKIP_ENV_VALIDATION=1, as rsc-kit's own env.ts
     * has it; the server that runs the build is not to.
     */
    get secret(): string {
        const secret = process.env.IDEAL_AUTH_SECRET ?? '';

        if (secret.length < 32 && process.env.SKIP_ENV_VALIDATION !== '1') {
            throw new Error(
                'IDEAL_AUTH_SECRET must be at least 32 characters. Set it in .env: `npm run setup` writes one, and `openssl rand -base64 32` prints one.',
            );
        }

        return secret;
    },
    /** APP_ENV, as Laravel reads it: unset is production. */
    get production(): boolean {
        return (process.env.APP_ENV || 'production') === 'production';
    },
    /**
     * The shortest password accepted: 12 in production, 8 elsewhere - the
     * Laravel kit's Password::defaults() length, without its complexity
     * rules, which NIST 800-63B advises against.
     */
    get passwordMin(): number {
        return this.production ? 12 : 8;
    },
    /** Cookies are Secure when the app is served over https. */
    get secureCookies(): boolean {
        return this.url.startsWith('https://');
    },
};

/** Asks for what the server cannot run without: called at start-up, so a missing one is said then. */
export function checkEnvironment(): void {
    if (!config.secret && process.env.SKIP_ENV_VALIDATION !== '1') {
        throw new Error('IDEAL_AUTH_SECRET is not set.');
    }
}
