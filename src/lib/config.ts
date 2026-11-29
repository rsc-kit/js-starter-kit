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
    /** Seals the session and signs every link this app emails. */
    get secret(): string {
        return process.env.IDEAL_AUTH_SECRET ?? '';
    },
    /** Cookies are Secure when the app is served over https. */
    get secureCookies(): boolean {
        return this.url.startsWith('https://');
    },
};
