import { headers, url } from '@rsc-kit/core/request';
import type { RouteContext } from '@rsc-kit/core/route-schema';
import { auth, currentUser } from '@/lib/auth';
import { rememberIntended } from '@/lib/guards';

/** Who a verification token was made for: its payload, read but not trusted. */
function emailIn(token: string): string | null {
    try {
        const payload: unknown = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString());

        return payload && typeof payload === 'object' && 'email' in payload && typeof payload.email === 'string' ? payload.email : null;
    } catch {
        return null;
    }
}

// The link in the verification email: a token Better Auth signed for the
// address it was sent to, so it stops working once the address changes. It
// is followed signed in, as Laravel's is, and only by the account it is for.
export async function GET(_request: Request, { params }: RouteContext<'/auth/verify-email/[token]'>) {
    const { token } = await params;
    const user = await currentUser();

    if (!user) {
        await rememberIntended();

        return Response.redirect(new URL('/login', (await url()) ?? 'http://localhost'), 303);
    }

    try {
        if (emailIn(token)?.toLowerCase() !== user.email.toLowerCase()) {
            throw new Error('The link is for another address.');
        }

        // Checks the signature and the hour, and marks the address verified.
        await auth.api.verifyEmail({ query: { token }, headers: await headers() });
    } catch {
        return new Response(
            'This verification link is invalid or has expired. Ask for another from the verification page.',
            { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
        );
    }

    return new Response(null, { status: 303, headers: { Location: '/dashboard?verified=1' } });
}
