import type { RegistrationResponseJSON } from '@simplewebauthn/server';
import { answer, body, confirmed } from '@/lib/ceremony';
import { register } from '@/lib/passkeys';

// Step two: the new credential, named, stored for the signed-in user.
export async function POST(request: Request) {
    return answer(async () => {
        const user = await confirmed();
        const { name, credential } = await body(request);

        await register(user, name, credential as RegistrationResponseJSON);
    });
}
