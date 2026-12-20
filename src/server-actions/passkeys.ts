'use server';

import { refuse } from '@rsc-kit/core/action';
import { headers } from '@rsc-kit/core/request';
import { revalidate } from '@rsc-kit/core/revalidate';
import type { StandardSchemaV1 } from '@rsc-kit/core/standardSchema';
import { confirmed } from '@/lib/actions';
import { auth } from '@/lib/auth';
import { limits, secondsUntil } from '@/lib/rate-limit';

/** The passkey's id, the one thing the list sends. */
const passkeyId: StandardSchemaV1<number, number> = {
    '~standard': {
        version: 1,
        vendor: 'rsc-kit-js-starter-kit',
        validate: (value: unknown) =>
            Number.isInteger(value) ? { value: value as number } : { issues: [{ message: 'A passkey id is a whole number.' }] },
    },
};

/**
 * Remove one of the signed-in user's passkeys. Called directly rather than
 * through a form; a refusal resolves with its message, which the list shows.
 */
export const destroy = confirmed.input(passkeyId).handler(async ({ input: id, ctx: { user } }) => {
    const attempt = await limits.passkeyDestroy.attempt(`passkeys|${user.id}`);

    if (!attempt.allowed) {
        refuse('Too many attempts. Please try again in a minute.', undefined, { status: 429, retryAfter: secondsUntil(attempt.resetAt) });
    }

    try {
        // Better Auth removes it only when it is the signed-in user's.
        await auth.api.deletePasskey({ body: { id: String(id) }, headers: await headers() });
    } catch {
        refuse('That passkey is not yours, or was already removed.', undefined, { status: 404 });
    }

    revalidate('page');
});
