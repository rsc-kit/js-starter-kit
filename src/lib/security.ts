import { connection } from '@rsc-kit/core/request';
import { db } from './database';
import { requireUser } from './guards';
import { shown } from './passkeys';

/** What the security settings show: the visitor's two-factor state and passkeys. */
export async function currentSecuritySettings() {
    await connection();

    const user = await requireUser();
    const keys = await db().query.passkeys.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });

    return {
        canManageTwoFactor: true,
        requiresConfirmation: true,
        twoFactorEnabled: user.twoFactorEnabled === true,
        canManagePasskeys: true,
        passkeys: keys.map(shown),
    };
}
