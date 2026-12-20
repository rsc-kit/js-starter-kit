import { headers } from '@rsc-kit/core/request';
import { eq } from 'drizzle-orm';
import { auth, currentSession, passkeyConfirmation } from '@/lib/auth';
import { answer, body, ceremony, signedIn } from '@/lib/ceremony';
import { db, sessions } from '@/lib/database';
import { confirmPassword, intended } from '@/lib/guards';

// Better Auth's passkey sign-in, held to the signed-in user's own passkeys:
// it starts a session, which takes the place of the one this was asked in,
// and that new session is the one past password.confirm.
export async function POST(request: Request) {
    return answer(async () => {
        const user = await signedIn();
        const before = (await currentSession())?.session.token;
        const { credential } = await body(request);

        passkeyConfirmation().for = String(user.id);

        const { session } = await ceremony(
            async () => auth.api.verifyPasskeyAuthentication({ body: { response: credential as never }, headers: await headers() }),
            'This passkey could not confirm it is you.',
        );

        if (before) {
            await db().delete(sessions).where(eq(sessions.token, before));
        }

        await confirmPassword(session.token);

        return { redirect: await intended() };
    });
}
