import { afterEach, expect, spyOn, test } from 'bun:test';
import { session as signIn } from './sign-in';
import { Browser, PASSWORD, type Refused, someone } from './support';
import { db } from '@/lib/database';
import { confirm, email } from '@/server-actions/password';
import { destroy } from '@/server-actions/settings/profile';

const SENT = 'rsc-flash';

/** Who was mailed: without MAIL_HOST a message is written to the output. */
function mailed() {
    const log = spyOn(console, 'log').mockImplementation(() => {});

    return () => log.mock.calls.map(([text]) => /--- mail to (\S+):/.exec(String(text))?.[1]).filter(Boolean);
}

afterEach(() => {
    spyOn(console, 'log').mockRestore();
});

const ask = (browser: Browser, address: string) =>
    browser.visit('/forgot-password', () => email({ email: address } as never) as Promise<Refused | undefined>);

test('a reset link is answered the same for any address', async () => {
    const sent = mailed();
    const user = await someone();

    const answers = [];

    // An account, no account, and the account again within the minute: no
    // second mail, and no saying so.
    for (const address of [user.email, 'nobody@example.com', user.email]) {
        const browser = new Browser('198.51.100.1');
        const outcome = await ask(browser, address);

        answers.push({ ...outcome, flash: decodeURIComponent(browser.cookies.get(SENT) ?? '') });
    }

    for (const answer of answers) {
        expect(answer.redirect).toBe('/forgot-password');
        expect(answer.result).toBeUndefined();
        expect(answer.flash).toContain('We have emailed your password reset link.');
    }

    expect(sent()).toEqual([user.email]);
});

test('reset links are limited by address before anyone is looked up', async () => {
    const sent = mailed();
    const browser = new Browser('198.51.100.2');

    for (let i = 0; i < 6; i++) {
        expect((await ask(browser, 'nobody@example.com')).redirect).toBe('/forgot-password');
    }

    // The seventh in a minute, for an account that exists: refused, unsent.
    const user = await someone();
    const refused = await ask(browser, user.email);

    expect(refused.redirect).toBeUndefined();
    expect(refused.result?.serverError).toBe('Too many attempts. Please try again in a minute.');
    expect(sent()).toEqual([]);

    // Someone elsewhere is not kept waiting by it.
    expect((await ask(new Browser('198.51.100.3'), user.email)).redirect).toBe('/forgot-password');
    expect(sent()).toEqual([user.email]);
});

test('confirming the password is limited', async () => {
    const user = await someone();
    const browser = await signIn(user);

    const guess = (password: string) =>
        browser.visit('/user/confirm-password', () => confirm({ password } as never) as Promise<Refused | undefined>);

    for (let i = 0; i < 6; i++) {
        expect((await guess('a-guess')).result?.validationErrors?.password).toEqual(['The provided password was incorrect.']);
    }

    // Even the right one, once the tries are spent.
    const refused = await guess(PASSWORD);

    expect(refused.redirect).toBeUndefined();
    expect(refused.result?.validationErrors?.password?.[0]).toMatch(/^Too many attempts\. Please try again in \d+ seconds\.$/);
});

test('deleting the account is limited', async () => {
    const user = await someone();
    const browser = await signIn(user);

    const guess = (password: string) =>
        browser.visit('/settings/profile', () => destroy({ password } as never) as Promise<Refused | undefined>);

    for (let i = 0; i < 6; i++) {
        expect((await guess('a-guess')).result?.validationErrors?.password).toEqual(['The password is incorrect.']);
    }

    const refused = await guess(PASSWORD);

    expect(refused.redirect).toBeUndefined();
    expect(refused.result?.validationErrors?.password?.[0]).toStartWith('Too many attempts.');
    expect(await db().query.users.findFirst({ where: { id: user.id } })).toBeDefined();
});
