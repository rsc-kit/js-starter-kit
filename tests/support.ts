import { withCache } from '@rsc-kit/core/cache';
import { isRedirectSignal } from '@rsc-kit/core/redirect';
import { postedFrom, takeAfterWork, withRequest, withResponseDraft } from '@rsc-kit/core/request';
import { prehash } from 'ideal-auth';
import { db, users, type UserRow } from '@/lib/database';

export const PASSWORD = 'correct-horse-battery';

let made = 0;

/** A verified account of its own, its password hashed cheaply. */
export async function someone(): Promise<UserRow> {
    const now = new Date();
    const [user] = await db()
        .insert(users)
        .values({
            name: 'Ada',
            email: `ada-${++made}-${Date.now()}@example.com`,
            email_verified_at: now,
            password: await Bun.password.hash(prehash(PASSWORD), { algorithm: 'bcrypt', cost: 4 }),
            created_at: now,
            updated_at: now,
        })
        .returning();

    return user;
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
                postedFrom({ url, params: {} });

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

/** The fields a form posts to a plain "use server" function. */
export function form(values: Record<string, string>): FormData {
    const data = new FormData();

    for (const [name, value] of Object.entries(values)) data.set(name, value);

    return data;
}
