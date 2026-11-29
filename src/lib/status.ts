import { cache } from '@rsc-kit/core/cache';
import { cookies, prefetching } from '@rsc-kit/core/request';
import { config } from './config';

/**
 * The one-line status a page shows once - "We have emailed your password
 * reset link." - as Laravel's `session('status')`.
 *
 * Set by an action as a short-lived cookie; read by the page it lands on. A
 * render cannot clear a cookie, its headers have gone, so the middleware.ts
 * of each page that shows one spends it on the way in: the response tells
 * the browser to drop it while the render still reads the copy the request
 * carried. A prefetch spends nothing - the visitor has not opened the page
 * yet. Not a root middleware: that would put every page, the welcome page
 * included, behind one, and none could be cached at the edge.
 */
const COOKIE = 'kit_status';

// What the middleware took, for the render of the same request: the jar it
// deleted from is the one the render reads.
const spent = cache((): { message: string | null } => ({ message: null }));

export async function flashStatus(message: string): Promise<void> {
    (await cookies()).set(COOKIE, message, {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        secure: config.secureCookies,
        maxAge: 60,
    });
}

export async function status(): Promise<string | null> {
    return spent().message ?? (await cookies()).get(COOKIE)?.value ?? null;
}

export async function spendStatus(): Promise<void> {
    if (prefetching()) {
        return;
    }

    const jar = await cookies();

    const message = jar.get(COOKIE)?.value;

    if (message) {
        spent().message = message;
        jar.delete(COOKIE, { path: '/' });
    }
}
