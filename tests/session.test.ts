import { afterEach, expect, setSystemTime, spyOn, test } from 'bun:test';
import { generateTOTP } from './totp';
import { session as signIn } from './sign-in';
import { Browser, mailbox, PASSWORD, type Refused, someone } from './support';
import { GET as followVerificationLink } from '@/app/auth/verify-email/[token]/route';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/database';
import { passwordRecentlyConfirmed, requireTwoFactorChallenge } from '@/lib/guards';
import { recoveryCodesOf, secretKeyOf } from '@/lib/two-factor-secrets';
import { confirm, email as askForReset, reset } from '@/server-actions/password';
import { store as register } from '@/server-actions/registration';
import { destroy as logOut, store as logIn } from '@/server-actions/session';
import { update as changePassword } from '@/server-actions/settings/password';
import { destroy as deleteAccount } from '@/server-actions/settings/profile';
import { confirm as confirmTwoFactor, enable, regenerateRecoveryCodes } from '@/server-actions/two-factor';
import { store as challenge } from '@/server-actions/two-factor-challenge';

afterEach(() => {
    setSystemTime();
    spyOn(console, 'log').mockRestore();
});

const SESSION = 'better-auth.session_token';

/** Who the visitor is signed in as, as a page would ask. */
const signedInAs = async (browser: Browser) => (await browser.visit('/dashboard', () => currentUser())).result?.id ?? null;

/** Whether the visitor's password counts as recently given, as a guard would ask. */
const confirmed = (browser: Browser) =>
    browser.visit('/settings/security', async () => {
        const user = await currentUser();

        return user !== null && (await passwordRecentlyConfirmed(user));
    });

const givePassword = (browser: Browser) =>
    browser.visit('/user/confirm-password', () => confirm({ password: PASSWORD } as never));

const userOf = (email: string) => db().query.users.findFirst({ where: { email } });

test('signing up makes the account, signs it in and mails the verification link, which verifies it', async () => {
    const log = spyOn(console, 'log').mockImplementation(() => {});
    const email = `grace-${Date.now()}@example.com`;
    const browser = new Browser();

    const { redirect } = await browser.visit('/register', () =>
        register({ name: 'Grace', email, password: PASSWORD, password_confirmation: PASSWORD } as never),
    );

    expect(redirect).toBe('/dashboard');
    expect(browser.cookies.has(SESSION)).toBe(true);

    const user = (await userOf(email))!;
    expect(await signedInAs(browser)).toBe(user.id);
    expect(user.emailVerified).toBe(false);

    // The same address again is taken.
    const again = await new Browser().visit('/register', () =>
        register({ name: 'Grace', email, password: PASSWORD, password_confirmation: PASSWORD } as never) as Promise<Refused>,
    );
    expect(again.result?.validationErrors?.email).toEqual(['The email has already been taken.']);

    const [mail] = mailbox(log).filter((message) => message.to === email);
    const path = new URL(mail.link).pathname;
    const token = path.split('/').pop()!;
    const follow = (by: Browser) =>
        by.visit(path, () => followVerificationLink(new Request(mail.link), { params: Promise.resolve({ token }) } as never));

    // Not signed in: to the login page first.
    expect((await follow(new Browser())).result?.status).toBe(303);
    expect((await userOf(email))!.emailVerified).toBe(false);

    // Someone else's account cannot use it.
    expect((await follow(await signIn(await someone()))).result?.status).toBe(403);

    const followed = (await follow(browser)).result!;
    expect(followed.status).toBe(303);
    expect(followed.headers.get('location')).toBe('/dashboard?verified=1');
    expect((await userOf(email))!.emailVerified).toBe(true);
});

test('signing in sets the session cookie; a wrong password does not', async () => {
    const user = await someone();

    const wrong = new Browser();
    const { result } = await wrong.visit('/login', () => logIn({ email: user.email, password: 'not-it', remember: '' } as never));

    expect((result as Refused).validationErrors?.email).toEqual(['These credentials do not match our records.']);
    expect(wrong.cookies.has(SESSION)).toBe(false);

    const browser = await signIn(user);
    expect(browser.cookies.has(SESSION)).toBe(true);
    expect(await signedInAs(browser)).toBe(user.id);

    await browser.visit('/', () => logOut());
    expect(await signedInAs(browser)).toBeNull();
});

test('a confirmed password is confirmed for the session it was given in, and no other', async () => {
    const user = await someone();
    const browser = await signIn(user);

    expect((await confirmed(browser)).result).toBe(false);
    expect((await givePassword(browser)).redirect).toBe('/dashboard');
    expect((await confirmed(browser)).result).toBe(true);

    // Another session of the same account is not.
    expect((await confirmed(await signIn(user))).result).toBe(false);

    // Three hours on, it is asked for again.
    setSystemTime(new Date(Date.now() + 3 * 60 * 60 * 1000 + 1000));
    expect((await confirmed(browser)).result).toBe(false);
});

test('changing the password leaves this session signed in and still confirmed, and ends the others', async () => {
    const user = await someone();
    const other = await signIn(user);
    const browser = await signIn(user);
    await givePassword(browser);

    const { result } = await browser.visit('/settings/security', () =>
        changePassword({ current_password: PASSWORD, password: 'another-password', password_confirmation: 'another-password' }),
    );

    expect(result).toEqual({ data: 'Password updated.' });
    expect(await signedInAs(browser)).toBe(user.id);
    expect((await confirmed(browser)).result).toBe(true);
    expect(await signedInAs(other)).toBeNull();
});

/** Two-factor turned on through the settings, as the modal does; the secret to make codes from. */
async function withTwoFactor(browser: Browser, id: number): Promise<string> {
    await givePassword(browser);
    await browser.visit('/settings/security', () => enable(undefined as never));

    const secret = (await secretKeyOf(id))!;
    const { result } = await browser.visit('/settings/security', () => confirmTwoFactor({ code: generateTOTP(secret) } as never));

    expect(result).toEqual({ data: undefined });

    return secret;
}

const code = (browser: Browser, value: string, recovery = '') =>
    browser.visit('/two-factor-challenge', () =>
        challenge({ code: recovery ? '' : value, recovery_code: recovery } as never) as Promise<Refused | undefined>,
    );

const owed = (browser: Browser) => browser.visit('/two-factor-challenge', () => requireTwoFactorChallenge());

test('with two-factor on, the password leads to the challenge, and a code signs in', async () => {
    const user = await someone();
    const secret = await withTwoFactor(await signIn(user), user.id);

    const browser = await signIn(user);
    expect(browser.cookies.has(SESSION)).toBe(false);
    expect((await owed(browser)).redirect).toBeUndefined();
    expect(await signedInAs(browser)).toBeNull();

    // A wrong code is refused, and the challenge stands.
    expect((await code(browser, '000000')).result?.validationErrors?.code).toEqual(['The provided two factor authentication code was invalid.']);

    expect((await code(browser, generateTOTP(secret))).redirect).toBe('/dashboard');
    expect(await signedInAs(browser)).toBe(user.id);

    // Nobody who skipped the password is asked for a code.
    expect((await owed(new Browser())).redirect).toBe('/login');
});

test('a recovery code signs in once', async () => {
    const user = await someone();
    await withTwoFactor(await signIn(user), user.id);
    const [first] = await recoveryCodesOf(user.id);

    const browser = await signIn(user);
    expect((await code(browser, '', first)).redirect).toBe('/dashboard');
    expect(await recoveryCodesOf(user.id)).not.toContain(first);

    const again = await signIn(user);
    expect((await code(again, '', first)).result?.validationErrors?.recovery_code).toEqual(['The provided two factor recovery code was invalid.']);
});

test('the challenge lasts ten minutes', async () => {
    const user = await someone();
    const secret = await withTwoFactor(await signIn(user), user.id);
    const browser = await signIn(user);

    setSystemTime(new Date(Date.now() + 11 * 60 * 1000));

    expect((await code(browser, generateTOTP(secret))).redirect).toBe('/login');
    expect(await signedInAs(browser)).toBeNull();
});

test('recovery codes are not made for an account without two-factor, and replaced with it', async () => {
    const user = await someone();
    const browser = await signIn(user);
    await givePassword(browser);

    await browser.visit('/settings/security', () => regenerateRecoveryCodes(undefined as never));
    expect(await recoveryCodesOf(user.id)).toEqual([]);

    await withTwoFactor(browser, user.id);
    const before = await recoveryCodesOf(user.id);
    await browser.visit('/settings/security', () => regenerateRecoveryCodes(undefined as never));
    const after = await recoveryCodesOf(user.id);

    expect(after).toHaveLength(8);
    expect(after).not.toEqual(before);
});

test('a reset link sets a new password once, for the address it was sent to', async () => {
    const log = spyOn(console, 'log').mockImplementation(() => {});
    const user = await someone();
    const signedIn = await signIn(user);

    await new Browser().visit('/forgot-password', () => askForReset({ email: user.email } as never));

    const [mail] = mailbox(log).filter((message) => message.to === user.email);
    const link = new URL(mail.link);
    const token = link.pathname.split('/').pop()!;
    const resetWith = (email: string) =>
        new Browser().visit(link.pathname, () =>
            reset({ token, email, password: 'a-new-password', password_confirmation: 'a-new-password' } as never) as Promise<Refused | undefined>,
        );

    expect(link.searchParams.get('email')).toBe(user.email);

    // Someone else's address with the token: refused.
    const stranger = await someone();
    expect((await resetWith(stranger.email)).result?.validationErrors?.email).toEqual(['This password reset token is invalid.']);

    expect((await resetWith(user.email)).redirect).toBe('/login');

    // The old password is gone, the new one signs in, and the old sessions are ended.
    const old = await new Browser().visit('/login', () => logIn({ email: user.email, password: PASSWORD, remember: '' } as never));
    expect((old.result as Refused).validationErrors?.email).toEqual(['These credentials do not match our records.']);
    expect(await signedInAs(signedIn)).toBeNull();

    const browser = new Browser();
    expect((await browser.visit('/login', () => logIn({ email: user.email, password: 'a-new-password', remember: '' } as never))).redirect).toBe('/dashboard');

    // Spent.
    expect((await resetWith(user.email)).result?.validationErrors?.email).toEqual(['This password reset token is invalid.']);
});

test('deleting the account takes the password, and signs out', async () => {
    const user = await someone();
    const browser = await signIn(user);

    const wrong = await browser.visit('/settings/profile', () => deleteAccount({ password: 'not-it' } as never) as Promise<Refused | undefined>);
    expect(wrong.result?.validationErrors?.password).toEqual(['The password is incorrect.']);

    const { redirect } = await browser.visit('/settings/profile', () => deleteAccount({ password: PASSWORD } as never));

    expect(redirect).toBe('/');
    expect(await userOf(user.email)).toBeUndefined();
    expect(await signedInAs(browser)).toBeNull();
});

test('guesses at one account from one address are stopped at five a minute', async () => {
    const user = await someone();
    const browser = new Browser();
    const guess = (password: string) => browser.visit('/login', () => logIn({ email: user.email, password, remember: '' } as never));

    for (let i = 0; i < 5; i++) {
        expect(((await guess('not-it')).result as Refused).validationErrors?.email).toEqual(['These credentials do not match our records.']);
    }

    const { result } = await guess(PASSWORD);

    expect((result as Refused).validationErrors?.email?.[0]).toMatch(/^Too many login attempts\. Please try again in \d+ seconds\.$/);
    expect(browser.cookies.has(SESSION)).toBe(false);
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
