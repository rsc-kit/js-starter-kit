import { expect, test } from '@playwright/test';
import { linkMailedTo, logIn, logOut, signedUp } from '../support/kit';

test('a forgotten password is reset from the emailed link', async ({ page }) => {
    const user = await signedUp(page);

    await logOut(page);
    await page.goto('/login');
    await page.getByRole('link', { name: 'Forgot your password?' }).click();
    await expect(page.getByRole('heading', { name: 'Forgot password' })).toBeVisible();

    await page.getByLabel('Email address').filter({ visible: true }).fill(user.email);
    await page.getByTestId('email-password-reset-link-button').click();
    await expect(page.getByText('We have emailed your password reset link.')).toBeVisible();

    await page.goto(await linkMailedTo(user.email, /reset-password/));
    await expect(page.getByLabel('Email').filter({ visible: true })).toHaveValue(user.email);
    await page.getByLabel('Password', { exact: true }).filter({ visible: true }).fill('a-brand-new-password');
    await page.getByLabel('Confirm password').filter({ visible: true }).fill('a-brand-new-password');
    await page.getByTestId('reset-password-button').click();

    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText('Your password has been reset.')).toBeVisible();

    await logIn(page, { email: user.email, password: user.password });
    await expect(page.getByText('These credentials do not match our records.')).toBeVisible();

    await logIn(page, { email: user.email, password: 'a-brand-new-password' });
    await expect(page).toHaveURL(/\/dashboard/);
});

test('a reset with a confirmation that does not match is refused beside the field', async ({ page }) => {
    const user = await signedUp(page);

    await logOut(page);
    await page.goto('/forgot-password');
    await page.getByLabel('Email address').filter({ visible: true }).fill(user.email);
    await page.getByTestId('email-password-reset-link-button').click();
    await expect(page.getByText('We have emailed your password reset link.')).toBeVisible();

    await page.goto(await linkMailedTo(user.email, /reset-password/));
    await page.getByLabel('Password', { exact: true }).filter({ visible: true }).fill('a-brand-new-password');
    await page.getByLabel('Confirm password').filter({ visible: true }).fill('something-else-entirely');
    await page.getByTestId('reset-password-button').click();

    await expect(page.getByText(/confirmation does not match/)).toBeVisible();
});
