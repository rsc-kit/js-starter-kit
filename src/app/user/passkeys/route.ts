import { headers } from '@rsc-kit/core/request';
import { auth } from '@/lib/auth';
import { answer, body, ceremony, confirmed } from '@/lib/ceremony';
import { CeremonyError } from '@/lib/passkeys';

// Step two: the new credential, named, stored for the signed-in user.
export async function POST(request: Request) {
    return answer(async () => {
        await confirmed();

        const { name, credential } = await body(request);
        const label = typeof name === 'string' ? name.trim() : '';

        if (label.length < 1 || label.length > 255) {
            throw new CeremonyError('Give the passkey a name of at most 255 characters.');
        }

        await ceremony(
            async () =>
                auth.api.verifyPasskeyRegistration({
                    body: { response: credential as never, name: label },
                    headers: await headers(),
                }),
            'This passkey could not be registered.',
        );
    });
}
