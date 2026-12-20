import { expect, test } from '@playwright/test';
import { enableTwoFactor, logIn, logOut, nextTotpWindow, onSecurityPage, signedUp, totp } from '../support/kit';

test('two-factor asks for the app code at sign-in', async ({ page }) => {
    test.setTimeout(90_000);
    const user = await signedUp(page);

    await onSecurityPage(page, user);
    const { secret } = await enableTwoFactor(page);
    await expect(page.getByRole('button', { name: 'Disable 2FA' })).toBeVisible();

    await logOut(page);
    await logIn(page, user);
    await expect(page).toHaveURL(/\/two-factor-challenge/);

    // The code that confirmed the setup is spent; an app shows the next one.
    await nextTotpWindow(page);
    await page.locator('input[name="code"]').filter({ visible: true }).fill(totp(secret));
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page).toHaveURL(/\/dashboard/);
});

test('a wrong app code is refused at sign-in', async ({ page }) => {
    const user = await signedUp(page);

    await onSecurityPage(page, user);
    await enableTwoFactor(page);

    await logOut(page);
    await logIn(page, user);
    await expect(page).toHaveURL(/\/two-factor-challenge/);

    await page.locator('input[name="code"]').filter({ visible: true }).fill('000000');
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByText(/provided two factor authentication code was invalid/)).toBeVisible();
    await expect(page).toHaveURL(/\/two-factor-challenge/);
});

test('a recovery code signs in once', async ({ page }) => {
    const user = await signedUp(page);

    await onSecurityPage(page, user);
    const { recoveryCodes } = await enableTwoFactor(page);
    const code = recoveryCodes[0]!;

    await logOut(page);

    for (const attempt of ['first', 'again'] as const) {
        await logIn(page, user);
        await expect(page).toHaveURL(/\/two-factor-challenge/);
        await page.getByRole('button', { name: 'login using a recovery code' }).click();
        await page.getByPlaceholder('Enter recovery code').fill(code);
        await page.getByRole('button', { name: 'Continue' }).click();

        if (attempt === 'first') {
            await expect(page).toHaveURL(/\/dashboard/);
            await logOut(page);
        } else {
            await expect(page.getByText(/provided two factor recovery code was invalid/)).toBeVisible();
        }
    }
});

test('turning two-factor off signs in with the password alone', async ({ page }) => {
    const user = await signedUp(page);

    await onSecurityPage(page, user);
    await enableTwoFactor(page);
    await page.getByRole('button', { name: 'Disable 2FA' }).click();
    await expect(page.getByRole('button', { name: 'Enable 2FA' })).toBeVisible();

    await logOut(page);
    await logIn(page, user);
    await expect(page).toHaveURL(/\/dashboard/);
});
