import { Browser, PASSWORD } from './support';
import type { UserRow } from '@/lib/database';
import { store } from '@/server-actions/session';

/** A browser signed in as `user`, through the login form's own action. */
export async function session(user: UserRow, browser = new Browser()): Promise<Browser> {
    const { redirect } = await browser.visit('/login', () => store({ email: user.email, password: PASSWORD, remember: '' } as never));

    if (redirect !== '/dashboard' && redirect !== '/two-factor-challenge') {
        throw new Error(`signing in went to ${redirect}`);
    }

    return browser;
}
