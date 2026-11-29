import { currentUser, type AuthUser } from './auth';
import { CeremonyError } from './passkeys';

/**
 * The JSON half of a passkey route: what @laravel/passkeys reads back - the
 * answer, or `{ message }` with the status that goes with it.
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

export async function signedIn(): Promise<AuthUser> {
    const user = await currentUser();

    if (!user) {
        throw new CeremonyError('Unauthenticated.', 401);
    }

    return user;
}

export async function body(request: Request): Promise<Record<string, unknown>> {
    const parsed: unknown = await request.json().catch(() => null);

    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
}
