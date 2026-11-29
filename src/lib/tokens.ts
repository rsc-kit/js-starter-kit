import { createHash } from 'node:crypto';
import { createTokenVerifier } from 'ideal-auth';
import { config } from './config';
import type { UserRow } from './database';

/**
 * The tokens in the links this app emails: signed, purpose-bound, an hour
 * long, and kept nowhere. Each signs more than the user id, so a link stops
 * working once it no longer describes the account: a reset link once the
 * password changes, a verification link once the email does.
 */
const verifier = (purpose: string) => createTokenVerifier({ secret: config.secret, purpose, expiryMs: 60 * 60 * 1000 });

function fingerprint(passwordHash: string): string {
    return createHash('sha256').update(passwordHash).digest('hex').slice(0, 16);
}

function subjectOf(token: string, purpose: string): [string, string] | null {
    const verified = verifier(purpose).verifyToken(token);
    const [id, bound] = verified?.userId.split('|') ?? [];

    return id && bound ? [id, bound] : null;
}

export const passwordReset = {
    create: (user: UserRow) => verifier('password-reset').createToken(`${user.id}|${fingerprint(user.password)}`),
    /** The user id the token was made for, if it is still good for this user. */
    verify(token: string, user: UserRow | undefined): boolean {
        const subject = subjectOf(token, 'password-reset');

        return !!user && !!subject && subject[0] === String(user.id) && subject[1] === fingerprint(user.password);
    },
};

export const emailVerification = {
    create: (user: { id: number; email: string }) =>
        verifier('email-verification').createToken(`${user.id}|${user.email.toLowerCase()}`),
    verify(token: string, user: { id: number; email: string }): boolean {
        const subject = subjectOf(token, 'email-verification');

        return !!subject && subject[0] === String(user.id) && subject[1] === user.email.toLowerCase();
    },
};
