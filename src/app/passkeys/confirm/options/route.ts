import { answer, signedIn } from '@/lib/ceremony';
import { authenticationOptions } from '@/lib/passkeys';

// Confirming it is you, with one of your own passkeys instead of the password.
export async function GET() {
    return answer(async () => ({ options: await authenticationOptions('confirm', await signedIn()) }));
}
