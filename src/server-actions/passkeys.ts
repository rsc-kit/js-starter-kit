'use server';

import { refuse } from '@rsc-kit/core/action';
import { revalidate } from '@rsc-kit/core/revalidate';
import { and, eq } from 'drizzle-orm';
import { db, passkeys } from '@/lib/database';
import { requirePasswordConfirmed } from '@/lib/guards';
import { limits } from '@/lib/rate-limit';

/**
 * Remove one of the signed-in user's passkeys. Called directly rather than
 * through a form, so a refusal rejects and the list shows it.
 */
export async function destroy(id: number): Promise<void> {
    const user = await requirePasswordConfirmed();

    if (!(await limits.passkeyDestroy.attempt(`passkeys|${user.id}`)).allowed) {
        refuse('Too many attempts. Please try again in a minute.', undefined, { status: 429 });
    }

    const removed = await db()
        .delete(passkeys)
        .where(and(eq(passkeys.id, Number(id)), eq(passkeys.user_id, user.id)))
        .returning({ id: passkeys.id });

    if (removed.length === 0) {
        refuse('That passkey is not yours, or was already removed.', undefined, { status: 404 });
    }

    revalidate('page');
}
