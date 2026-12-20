import { headers } from '@rsc-kit/core/request';
import { auth } from '@/lib/auth';
import { answer, ceremony } from '@/lib/ceremony';

// Any passkey this site knows: the browser offers the visitor theirs.
export async function GET() {
    return answer(async () => ({
        options: await ceremony(
            async () => auth.api.generatePasskeyAuthenticationOptions({ headers: await headers() }),
            'This passkey could not sign you in.',
        ),
    }));
}
