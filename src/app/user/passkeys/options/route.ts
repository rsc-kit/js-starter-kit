import { headers } from '@rsc-kit/core/request';
import { auth } from '@/lib/auth';
import { answer, ceremony, confirmed } from '@/lib/ceremony';

// Step one of adding a passkey: what the browser's authenticator is asked.
export async function GET() {
    return answer(async () => {
        await confirmed();

        const options = await ceremony(
            async () => auth.api.generatePasskeyRegistrationOptions({ headers: await headers() }),
            'This passkey could not be registered.',
        );

        return { options };
    });
}
