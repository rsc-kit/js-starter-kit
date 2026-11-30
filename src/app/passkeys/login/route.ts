import { requestClientIp } from '@rsc-kit/core/request';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import { login } from '@/lib/auth';
import { answer, body } from '@/lib/ceremony';
import { intended } from '@/lib/guards';
import { authenticate, CeremonyError } from '@/lib/passkeys';
import { limits } from '@/lib/rate-limit';

// A passkey is both factors at once: it signs in past two-factor. It is not a
// password just given - the security settings still ask, as Laravel's do.
//
// Ten tries a minute for one passkey from one address, as Fortify counts
// them: by address alone, everyone behind one was a single count.
export async function POST(request: Request) {
    return answer(async () => {
        const { credential } = await body(request);
        const id = (credential as { id?: unknown } | null)?.id;

        if (!(await limits.passkeyLogin.attempt(`passkey-login|${typeof id === 'string' ? id : ''}|${requestClientIp() ?? ''}`)).allowed) {
            throw new CeremonyError('Too many attempts. Please try again in a minute.', 429);
        }

        const key = await authenticate('login', credential as AuthenticationResponseJSON, 'This passkey could not sign you in.');

        const to = await intended();
        await login(key.user_id);

        return { redirect: to };
    });
}
