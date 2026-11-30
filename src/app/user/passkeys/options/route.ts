import { answer, confirmed } from '@/lib/ceremony';
import { registrationOptions } from '@/lib/passkeys';

// Step one of adding a passkey: what the browser's authenticator is asked.
export async function GET() {
    return answer(async () => ({ options: await registrationOptions(await confirmed()) }));
}
