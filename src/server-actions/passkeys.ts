'use server';

import { refuse } from '@rsc-kit/core/action';
import type { StandardSchemaV1 } from '@rsc-kit/core/standardSchema';
import { revalidate } from '@rsc-kit/core/revalidate';
import { and, eq } from 'drizzle-orm';
import { db, passkeys } from '@/lib/database';
import { confirmed } from '@/lib/actions';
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

    const removed = await db()
        .delete(passkeys)
        .where(and(eq(passkeys.id, Number(id)), eq(passkeys.user_id, user.id)))
        .returning({ id: passkeys.id });

    if (removed.length === 0) {
        refuse('That passkey is not yours, or was already removed.', undefined, { status: 404 });
    }

    revalidate('page');
});
