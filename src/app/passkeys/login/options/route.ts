import { answer } from '@/lib/ceremony';
import { authenticationOptions } from '@/lib/passkeys';

// Any passkey this site knows: the browser offers the visitor theirs.
export async function GET() {
    return answer(async () => ({ options: await authenticationOptions('login') }));
}
