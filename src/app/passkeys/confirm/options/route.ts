import { headers } from '@rsc-kit/core/request';
import { auth } from '@/lib/auth';
import { answer, ceremony, signedIn } from '@/lib/ceremony';

// Confirming it is you, with one of your own passkeys instead of the password:
// signed in, Better Auth offers only the visitor's.
export async function GET() {
    return answer(async () => {
        await signedIn();

        return {
            options: await ceremony(
                async () => auth.api.generatePasskeyAuthenticationOptions({ headers: await headers() }),
                'This passkey could not confirm it is you.',
            ),
        };
    });
}
