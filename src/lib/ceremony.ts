import { isAPIError } from 'better-auth/api';
import { currentUser, type AuthUser } from './auth';
import { passwordRecentlyConfirmed } from './guards';
import { CeremonyError } from './passkeys';

/**
 * The JSON half of a passkey route: what src/lib/passkey-client.ts reads back
 * - the answer, or `{ message }` with the status that goes with it.
 */
export async function answer(run: () => Promise<unknown>): Promise<Response> {
    try {
        return Response.json((await run()) ?? {});
    } catch (error) {
        if (error instanceof CeremonyError) {
            return Response.json({ message: error.message }, { status: error.status });
        }

        throw error;
    }
}

/**
 * A Better Auth passkey call, its refusal said in the kit's words: a
 * challenge that is gone has expired, anything else is `failure`.
 */
export async function ceremony<T>(call: () => Promise<T>, failure: string): Promise<T> {
    try {
        return await call();
    } catch (error) {
        if (isAPIError(error) && error.body?.code === 'CHALLENGE_NOT_FOUND') {
            throw new CeremonyError('The passkey request expired. Please try again.');
        }

        if (isAPIError(error)) {
            throw new CeremonyError(failure);
        }

        throw error;
    }
}

export async function signedIn(): Promise<AuthUser> {
    const user = await currentUser();

    if (!user) {
        throw new CeremonyError('Unauthenticated.', 401);
    }

    return user;
}

/**
 * Signed in, and the password given in the last three hours. A passkey is a
 * way in that outlives the password, and the page that offers one asks for
 * this - but the page is not the only thing that can post here.
 */
export async function confirmed(): Promise<AuthUser> {
    const user = await signedIn();

    if (!(await passwordRecentlyConfirmed(user))) {
        throw new CeremonyError('Confirm your password to add a passkey.', 403);
    }

    return user;
}

export async function body(request: Request): Promise<Record<string, unknown>> {
    const parsed: unknown = await request.json().catch(() => null);

    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
}
