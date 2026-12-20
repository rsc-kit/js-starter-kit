import type { Passkey } from '@/types';
import type { PasskeyRow } from './database';

/**
 * What the security page says about a passkey. The ceremonies are Better
 * Auth's passkey plugin's - see src/lib/auth.ts and the routes under
 * src/app/passkeys and src/app/user/passkeys.
 */
export class CeremonyError extends Error {
    constructor(
        message: string,
        readonly status = 422,
    ) {
        super(message);
    }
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
        name: key.name ?? 'Passkey',
        authenticator: (key.aaguid && authenticators[key.aaguid]) || null,
        created_at_diff: ago(key.createdAt ?? new Date()),
        last_used_at_diff: key.lastUsedAt ? ago(key.lastUsedAt) : null,
    };
}
