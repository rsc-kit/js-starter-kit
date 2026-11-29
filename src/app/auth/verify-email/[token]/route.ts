import { prefetching, url } from '@rsc-kit/core/request';
import type { RouteContext } from '@rsc-kit/core/route-schema';
import { eq } from 'drizzle-orm';
import { currentUser } from '@/lib/auth';
import { db, users } from '@/lib/database';
import { updateSession } from '@/lib/session';
import { emailVerification } from '@/lib/tokens';

// The link in the verification email. Signed for the account and the address
// it was sent to, so it stops working once either changes.
export async function GET(_request: Request, { params }: RouteContext<'/auth/verify-email/[token]'>) {
    const { token } = await params;
    const user = await currentUser();

    if (!user) {
        const here = await url();

        if (here && !prefetching()) {
            await updateSession((data) => ({ ...data, intended: new URL(here).pathname }));
        }

        return Response.redirect(new URL('/login', here ?? 'http://localhost'), 303);
    }

    if (!emailVerification.verify(token, user)) {
        return new Response(
            'This verification link is invalid or has expired. Ask for another from the verification page.',
            { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
        );
    }

    if (!user.email_verified_at) {
        await db().update(users).set({ email_verified_at: new Date() }).where(eq(users.id, user.id));
    }

    return new Response(null, { status: 303, headers: { Location: '/dashboard?verified=1' } });
}
