import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import { answer, body, signedIn } from '@/lib/ceremony';
import { confirmPassword, intended } from '@/lib/guards';
import { authenticate } from '@/lib/passkeys';

export async function POST(request: Request) {
    return answer(async () => {
        const user = await signedIn();
        const { credential } = await body(request);

        await authenticate('confirm', credential as AuthenticationResponseJSON, 'This passkey could not confirm it is you.', user);
        await confirmPassword(user);

        return { redirect: await intended() };
    });
}
