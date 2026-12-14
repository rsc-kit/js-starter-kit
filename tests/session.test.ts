import { afterEach, expect, setSystemTime, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { generateTOTP } from './totp';
import { session as signIn } from './sign-in';
import { Browser, PASSWORD, type Refused, someone } from './support';
import { currentUser, findUser, slideSession } from '@/lib/auth';
import { db, users } from '@/lib/database';
import { passwordRecentlyConfirmed, requireTwoFactorChallenge } from '@/lib/guards';
import { recoveryCodesOf, seal, totp } from '@/lib/two-factor-secrets';
import { confirm } from '@/server-actions/password';
import { destroy as logOut, store as logIn } from '@/server-actions/session';
import { update as changePassword } from '@/server-actions/settings/password';
import { regenerateRecoveryCodes } from '@/server-actions/two-factor';
import { store as challenge } from '@/server-actions/two-factor-challenge';

afterEach(() => {
    setSystemTime();
});

/** Whether the visitor's password counts as recently given, as a guard would ask. */
const confirmed = (browser: Browser) =>
    browser.visit('/settings/security', async () => {
        const user = await currentUser();

        return user !== null && (await passwordRecentlyConfirmed(user));
    });

const givePassword = (browser: Browser) =>
    browser.visit('/user/confirm-password', () => confirm({ password: PASSWORD } as never));

// Sessions are named by the second they began: one begun in the same second
// as the last is, to everything here, the same session.
const aSecondLater = () => new Promise((resolve) => setTimeout(resolve, 1100));

test('a confirmed password is confirmed for the session it was given in, and no other', async () => {
    const user = await someone();
    const browser = await signIn(user);

    expect((await confirmed(browser)).result).toBe(false);
    expect((await givePassword(browser)).redirect).toBe('/dashboard');
    expect((await confirmed(browser)).result).toBe(true);

    // The cookie that says so, kept.
    const kept = browser.cookies.get('kit_session')!;

    await browser.visit('/', () => logOut());
    await aSecondLater();
    await signIn(user, browser);

    // Signed in again: not confirmed, and not by sending the old cookie back.
    expect((await confirmed(browser)).result).toBe(false);

    browser.cookies.set('kit_session', kept);
    expect((await confirmed(browser)).result).toBe(false);
});

test('changing the password leaves this session signed in and still confirmed', async () => {
    const user = await someone();
    const browser = await signIn(user);
    await givePassword(browser);
    await aSecondLater();

    const { result } = await browser.visit('/settings/security', () =>
        changePassword({ current_password: PASSWORD, password: 'another-password', password_confirmation: 'another-password' }),
    );

    expect(result).toEqual({ data: 'Password updated.' });
    expect((await confirmed(browser)).result).toBe(true);
});

/** Two-factor on and confirmed for `user`; the secret to make codes from. */
async function withTwoFactor(id: number): Promise<string> {
    const secret = totp.generateSecret();

    await db()
        .update(users)
        .set({ two_factor_secret: await seal(secret), two_factor_recovery_codes: await seal('[]'), two_factor_confirmed_at: new Date() })
        .where(eq(users.id, id));

    return secret;
}

const code = (browser: Browser, secret: string) =>
    browser.visit('/two-factor-challenge', () => challenge({ code: generateTOTP(secret), recovery_code: '' } as never) as Promise<Refused | undefined>);

const owed = (browser: Browser) => browser.visit('/two-factor-challenge', () => requireTwoFactorChallenge());

test('a password stands for ten minutes while the two-factor code is owed', async () => {
    const user = await someone();
    const secret = await withTwoFactor(user.id);

    const browser = await signIn(user);
    expect((await owed(browser)).redirect).toBeUndefined();

    // The cookie that says the password was given, kept for later.
    setSystemTime(new Date(Date.now() + 11 * 60 * 1000));

    expect((await owed(browser)).redirect).toBe('/login');
    expect((await code(browser, secret)).redirect).toBe('/login');
    expect((await browser.visit('/dashboard', () => currentUser())).result).toBeNull();

    // Starting over, in time, signs in.
    await signIn(user, browser);
    expect((await code(browser, secret)).redirect).toBe('/dashboard');
    expect((await browser.visit('/dashboard', () => currentUser())).result?.id).toBe(user.id);
});

test('recovery codes are not made for an account without two-factor', async () => {
    const user = await someone();
    const browser = await signIn(user);
    await givePassword(browser);

    await browser.visit('/settings/security', () => regenerateRecoveryCodes(undefined as never));
    expect((await findUser(user.id))?.two_factor_recovery_codes).toBeNull();

    // With it on, they are replaced.
    await withTwoFactor(user.id);
    await browser.visit('/settings/security', () => regenerateRecoveryCodes(undefined as never));

    expect(await recoveryCodesOf((await findUser(user.id))!)).toHaveLength(8);
});

const MINUTE = 60 * 1000;

/** Who the visitor is signed in as, as a page would ask. */
const signedInAs = async (browser: Browser) => (await browser.visit('/dashboard', () => currentUser())).result?.id ?? null;

/** A page in the signed-in area, as its middleware runs. */
const browse = (browser: Browser) => browser.visit('/dashboard', () => slideSession());

test('a session in use outlasts two hours, and one left idle for two ends', async () => {
    const start = Date.now();
    const user = await someone();
    const active = await signIn(user);
    const idle = await signIn(user, new Browser());

    for (const minutes of [60, 110, 170, 230]) {
        setSystemTime(new Date(start + minutes * MINUTE));
        await browse(active);
    }

    setSystemTime(new Date(start + 280 * MINUTE));
    expect(await signedInAs(active)).toBe(user.id);
    expect(await signedInAs(idle)).toBeNull();

    // Two hours on from the last page, it ends too.
    setSystemTime(new Date(start + 351 * MINUTE));
    expect(await signedInAs(active)).toBeNull();
});

test('a session is slid at most once a minute, and a remembered one not at all', async () => {
    const start = Date.now();
    const user = await someone();
    const browser = await signIn(user);
    const signedIn = browser.cookies.get('kit_auth');

    setSystemTime(new Date(start + 30 * 1000));
    await browse(browser);
    expect(browser.cookies.get('kit_auth')).toBe(signedIn);

    setSystemTime(new Date(start + 2 * MINUTE));
    await browse(browser);
    expect(browser.cookies.get('kit_auth')).not.toBe(signedIn);

    const remembered = new Browser();
    await remembered.visit('/login', () => logIn({ email: user.email, password: PASSWORD, remember: 'on' } as never));
    const kept = remembered.cookies.get('kit_auth');

    setSystemTime(new Date(start + 3 * 60 * MINUTE));
    await browse(remembered);
    expect(remembered.cookies.get('kit_auth')).toBe(kept);
    expect(await signedInAs(remembered)).toBe(user.id);
});

test('a copy of a logged-out session cannot slide back in', async () => {
    const start = Date.now();
    const user = await someone();
    const browser = await signIn(user);

    // Someone keeps a copy and keeps it in use, past the visitor's last page.
    const copy = new Browser();
    copy.cookies = new Map(browser.cookies);

    setSystemTime(new Date(start + 90 * MINUTE));
    await browse(copy);
    await browser.visit('/', () => logOut());

    expect(await signedInAs(copy)).toBeNull();

    // Long after the session would have ended had it not slid, and after
    // another logout has cleared away the logouts that are over.
    setSystemTime(new Date(start + 150 * MINUTE));
    const other = await signIn(await someone());
    await other.visit('/', () => logOut());
    expect(await signedInAs(copy)).toBeNull();
});

test('guesses at one account spread over many addresses are stopped too', async () => {
    const user = await someone();
    const guess = (browser: Browser) =>
        browser.visit('/login', () => logIn({ email: user.email, password: 'not-it', remember: '' } as never));

    // Twenty wrong guesses, each from an address of its own: none reaches the
    // five a minute for one address, and the account's twenty is spent.
    for (let i = 0; i < 20; i++) {
        const { result } = await guess(new Browser());

        expect((result as Refused).validationErrors?.email?.[0]).toBe('These credentials do not match our records.');
    }

    const { result } = await guess(new Browser());

    expect((result as Refused).validationErrors?.email?.[0]).toMatch(/^Too many login attempts\. Please try again in \d+ seconds\.$/);
});
