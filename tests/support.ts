import { withCache } from '@rsc-kit/core/cache';
import { isRedirectSignal } from '@rsc-kit/core/redirect';
import { markAction, takeAfterWork, withRequest, withResponseDraft } from '@rsc-kit/core/request';
import { auth } from '@/lib/auth';
import { db, type UserRow } from '@/lib/database';

export const PASSWORD = 'correct-horse-battery';

let made = 0;
let hashed: Promise<string> | null = null;

/** A verified account of its own, made as Better Auth makes one, its password hashed once for the run. */
export async function someone(): Promise<UserRow> {
    const context = await auth.$context;
    hashed ??= context.password.hash(PASSWORD);

    const created = await context.internalAdapter.createUser(
        {
        name: 'Ada',
        email: `ada-${++made}-${Date.now()}@example.com`,
        emailVerified: true,
    }, { method: 'email-password' });

    await context.internalAdapter.linkAccount({
        userId: created.id,
        providerId: 'credential',
        accountId: created.id,
        password: await hashed,
    });

    return (await db().query.users.findFirst({ where: { id: Number(created.id) } }))!;
}

export interface Outcome<T> {
    /** What the call returned, when it returned. */
    result?: T;
    /** Where it sent the visitor, when it redirected. */
    redirect?: string;
}

let addresses = 0;

/**
 * One visitor: an address, and the cookies they hold. Each call is a request
 * of its own, and what it sets is what the next one sends - unless the test
 * keeps a copy of the cookies and sends that instead, as someone holding a
 * stolen or saved cookie would.
 */
export class Browser {
    cookies = new Map<string, string>();

    // An address of its own unless one is given: the limits count by it.
    constructor(readonly ip: string | null = `203.0.113.${++addresses}`) {}

    /** Run what a request to `path` runs - an action, a route's handler, a guard. */
    async visit<T>(path: string, run: () => Promise<T> | T): Promise<Outcome<T>> {
        const url = `http://localhost:3000${path}`;
        const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');

        // As the server opens a request: its headers, what is remembered for
        // the length of it, and a response that can still take a cookie.
        return withRequest({ url, headers: cookie ? { cookie } : {}, ip: this.ip ?? undefined }, () => withCache(() =>
            withResponseDraft(async ({ taken }) => {
                markAction(true);

                const outcome: Outcome<T> = {};

                try {
                    outcome.result = await run();
                } catch (error) {
                    if (!isRedirectSignal(error)) throw error;

                    outcome.redirect = error.location;
                }

                // What was put off until the answer left: the mail.
                await takeAfterWork();

                for (const line of taken().getSetCookie()) {
                    const [pair, ...attributes] = line.split('; ');
                    const [name, value] = [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)];

                    if (value === '' || attributes.some((attribute) => /^max-age=0$/i.test(attribute))) this.cookies.delete(name);
                    else this.cookies.set(name, value);
                }

                return outcome;
            }),
        ));
    }

    /** POST a JSON body to a route.ts handler, and read its JSON answer. */
    async post(path: string, handler: (request: Request) => Promise<Response>, body: unknown) {
        const { result } = await this.visit(path, () =>
            handler(new Request(`http://localhost:3000${path}`, { method: 'POST', body: JSON.stringify(body) })),
        );

        return { status: result!.status, body: (await result!.json()) as Record<string, unknown> };
    }

    async get(path: string, handler: () => Promise<Response>) {
        const { result } = await this.visit(path, handler);

        return { status: result!.status, body: (await result!.json()) as Record<string, unknown> };
    }
}

/** What an action's client returns when it refuses. */
export interface Refused {
    serverError?: string;
    validationErrors?: Record<string, string[] | undefined>;
}

/** Who was mailed, and what: without MAIL_HOST a message is written to the output. */
export function mailbox(log: { mock: { calls: unknown[][] } }) {
    return log.mock.calls
        .map(([text]) => /--- mail to (\S+): (.+) ---\n([\s\S]*)/.exec(String(text)))
        .filter((match) => match !== null)
        .map(([, to, subject, body]) => ({ to, subject, link: /https?:\/\/\S+/.exec(body)?.[0] ?? '' }));
}
