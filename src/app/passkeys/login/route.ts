import { headers, requestClientIp } from '@rsc-kit/core/request';
import { auth } from '@/lib/auth';
import { answer, body, ceremony } from '@/lib/ceremony';
import { intended } from '@/lib/guards';
import { CeremonyError } from '@/lib/passkeys';
import { limits, rateKey } from '@/lib/rate-limit';

// A passkey is both factors at once: it signs in past two-factor. It is not a
// password just given - the security settings still ask, as Laravel's do.
//
// Ten failed answers a minute for one passkey from one address, as Fortify
// counts them: by address alone, everyone behind one was a single count. Only
// an answer that failed counts - a credential's ID is no secret, and counting
// every post let anyone who had one hold that passkey at its limit. Without
// an address (none forwarded) it is the passkey's count alone.
export async function POST(request: Request) {
    return answer(async () => {
        const { credential } = await body(request);
        const id = (credential as { id?: unknown } | null)?.id;
        const ip = rateKey(requestClientIp());
        const limit = `passkey-login|${typeof id === 'string' ? id : ''}${ip ? `|${ip}` : ''}`;

        if (limits.passkeyLogin.tooMany(limit)) {
            throw new CeremonyError('Too many attempts. Please try again in a minute.', 429);
        }

        try {
            // Better Auth checks the answer and starts the session.
            await ceremony(
                async () => auth.api.verifyPasskeyAuthentication({ body: { response: credential as never }, headers: await headers() }),
                'This passkey could not sign you in.',
            );
        } catch (error) {
            if (error instanceof CeremonyError) await limits.passkeyLogin.attempt(limit);
            throw error;
        }

        await limits.passkeyLogin.reset(limit);

        return { redirect: await intended() };
    });
}
