import {
    type AuthenticationResponseJSON,
    type AuthenticatorTransport,
    generateAuthenticationOptions,
    generateRegistrationOptions,
    type RegistrationResponseJSON,
    verifyAuthenticationResponse,
    verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { eq, lt } from 'drizzle-orm';
import type { Passkey } from '@/types';
import type { AuthUser } from './auth';
import { config } from './config';
import { db, type PasskeyRow, passkeys, spentChallenges } from './database';
import { type SessionData, session, updateSession } from './session';

/**
 * WebAuthn on @simplewebauthn/server, answering what @laravel/passkeys asks in
 * the browser: `{ options }` for a ceremony, `{ name, credential }` or
 * `{ credential }` back. The challenge waits in the session for five minutes
 * and is spent by the answer, right or wrong.
 */
const CEREMONY_MS = 5 * 60 * 1000;

const relyingParty = () => {
    const { hostname, origin } = new URL(config.url);

    return { rpID: hostname, origin };
};

type Kind = NonNullable<SessionData['ceremony']>['kind'];

async function begin(kind: Kind, challenge: string): Promise<void> {
    await updateSession((data) => ({ ...data, ceremony: { kind, challenge, expires: Date.now() + CEREMONY_MS } }));
}

/**
 * The challenge this answer is for, taken so it cannot be answered twice:
 * dropped from the cookie, and written down as spent, since the cookie it
 * came in can be sent again. Of two answers to one challenge, the second
 * finds the row there and gets nothing.
 */
async function take(kind: Kind): Promise<string | null> {
    const ceremony = (await session()).ceremony;
    await updateSession(({ ceremony: _gone, ...data }) => data);

    if (!ceremony || ceremony.kind !== kind || ceremony.expires <= Date.now()) {
        return null;
    }

    await db().delete(spentChallenges).where(lt(spentChallenges.expires_at, new Date()));

    const spent = await db()
        .insert(spentChallenges)
        .values({ challenge: ceremony.challenge, expires_at: new Date(ceremony.expires) })
        .onConflictDoNothing()
        .returning({ challenge: spentChallenges.challenge });

    return spent.length === 1 ? ceremony.challenge : null;
}

export class CeremonyError extends Error {
    constructor(
        message: string,
        readonly status = 422,
    ) {
        super(message);
    }
}

const EXPIRED = 'The passkey request expired. Please try again.';

export async function registrationOptions(user: AuthUser) {
    const existing = await db().query.passkeys.findMany({ where: { user_id: user.id } });

    const options = await generateRegistrationOptions({
        rpName: config.name,
        rpID: relyingParty().rpID,
        userName: user.email,
        userDisplayName: user.name,
        userID: new TextEncoder().encode(String(user.id)),
        attestationType: 'none',
        excludeCredentials: existing.map((key) => ({
            id: key.credential_id,
            transports: key.transports ?? undefined,
        })),
        authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
    });

    await begin('register', options.challenge);

    return options;
}

export async function register(user: AuthUser, name: unknown, credential: RegistrationResponseJSON): Promise<void> {
    const label = typeof name === 'string' ? name.trim() : '';

    if (label.length < 1 || label.length > 255) {
        throw new CeremonyError('Give the passkey a name of at most 255 characters.');
    }

    const challenge = await take('register');

    if (!challenge) {
        throw new CeremonyError(EXPIRED);
    }

    const { rpID, origin } = relyingParty();
    const result = await verifyRegistrationResponse({
        response: credential,
        expectedChallenge: challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: false,
    }).catch(() => null);

    if (!result?.verified) {
        throw new CeremonyError('This passkey could not be registered.');
    }

    const { credential: key, aaguid } = result.registrationInfo;

    await db()
        .insert(passkeys)
        .values({
            user_id: user.id,
            name: label,
            credential_id: key.id,
            public_key: Buffer.from(key.publicKey).toString('base64url'),
            counter: key.counter,
            transports: key.transports ?? null,
            aaguid,
            created_at: new Date(),
        });
}

export async function authenticationOptions(kind: 'login' | 'confirm', user?: AuthUser) {
    const allow = user ? await db().query.passkeys.findMany({ where: { user_id: user.id } }) : [];

    const options = await generateAuthenticationOptions({
        rpID: relyingParty().rpID,
        userVerification: 'required',
        allowCredentials: allow.map((key) => ({ id: key.credential_id, transports: key.transports ?? undefined })),
    });

    await begin(kind, options.challenge);

    return options;
}

/**
 * The passkey that answered, once it is checked - for `user`'s own when one
 * is given, as a confirmation is - or the message to show.
 */
export async function authenticate(
    kind: 'login' | 'confirm',
    credential: AuthenticationResponseJSON,
    failure: string,
    user?: AuthUser,
): Promise<PasskeyRow> {
    const challenge = await take(kind);

    if (!challenge) {
        throw new CeremonyError(EXPIRED);
    }

    const key = await db().query.passkeys.findFirst({
        where: user ? { credential_id: credential?.id, user_id: user.id } : { credential_id: credential?.id },
    });

    if (!key) {
        throw new CeremonyError(failure);
    }

    const { rpID, origin } = relyingParty();
    const result = await verifyAuthenticationResponse({
        response: credential,
        expectedChallenge: challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: {
            id: key.credential_id,
            publicKey: Buffer.from(key.public_key, 'base64url'),
            counter: key.counter,
            transports: (key.transports ?? undefined) as AuthenticatorTransport[] | undefined,
        },
    }).catch(() => null);

    if (!result?.verified) {
        throw new CeremonyError(failure);
    }

    await db()
        .update(passkeys)
        .set({ counter: result.authenticationInfo.newCounter, last_used_at: new Date() })
        .where(eq(passkeys.id, key.id));

    return key;
}

const authenticators: Record<string, string> = {
    'fbfc3007-154e-4ecc-8c0b-6e020557d7bd': 'iCloud Keychain',
    'dd4ec289-e01d-41c9-bb89-70fa845d4bf2': 'iCloud Keychain (Managed)',
    'ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4': 'Google Password Manager',
    'adce0002-35bc-c60a-648b-0b25f1f05503': 'Chrome on Mac',
    '08987058-cadc-4b81-b6e1-30de50dcbe96': 'Windows Hello',
    '9ddd1817-af5a-4672-a2b9-3e3dd95000a9': 'Windows Hello',
    '6028b017-b1d4-4c02-b4b3-afcdafc96bb2': 'Windows Hello',
    'bada5566-a7aa-401f-bd96-45619a55120d': '1Password',
    'd548826e-79b4-db40-a3d8-11116f7e8349': 'Bitwarden',
    '531126d6-e717-415c-9320-3d9aa6981239': 'Dashlane',
    'b84e4048-15dc-4dd0-8640-f4f60813c8af': 'NordPass',
    '53414d53-554e-4700-0000-000000000000': 'Samsung Pass',
    'cb69481e-8ff7-4039-93ec-0a2729a154a8': 'YubiKey 5',
    'ee882879-721c-4913-9775-3dfcce97072a': 'YubiKey 5',
};

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'always' });

/** "3 minutes ago", as Carbon's diffForHumans says it. */
export function ago(when: Date, now = Date.now()): string {
    const seconds = Math.round((when.getTime() - now) / 1000);
    const steps: [Intl.RelativeTimeFormatUnit, number][] = [
        ['year', 31_536_000],
        ['month', 2_592_000],
        ['week', 604_800],
        ['day', 86_400],
        ['hour', 3600],
        ['minute', 60],
    ];

    for (const [unit, size] of steps) {
        if (Math.abs(seconds) >= size) {
            return relative.format(Math.trunc(seconds / size), unit);
        }
    }

    return relative.format(Math.min(-1, seconds), 'second');
}

/** A passkey as the security page lists it. */
export function shown(key: PasskeyRow): Passkey {
    return {
        id: key.id,
        name: key.name,
        authenticator: (key.aaguid && authenticators[key.aaguid]) || null,
        created_at_diff: ago(key.created_at),
        last_used_at_diff: key.last_used_at ? ago(key.last_used_at) : null,
    };
}
