import { expect, test } from '@playwright/test';
import { linkMailedTo, logIn, logOut, register, signedUp, someone } from '../support/kit';

test('a new account verifies its email before it reaches the dashboard', async ({ page }) => {
    const user = someone();

    await register(page, user);
    await expect(page).toHaveURL(/\/email\/verify/);

    // Signed in, but not verified: the dashboard sends them back.
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/email\/verify/);

    await page.goto(await linkMailedTo(user.email, /verify/));
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByTestId('sidebar-menu-button')).toContainText(user.name);
});

test('registering with a taken email is refused beside the field', async ({ page }) => {
    const user = await signedUp(page);

    await logOut(page);
    await register(page, { ...someone(), email: user.email });

    await expect(page.getByText('The email has already been taken.')).toBeVisible();
    await expect(page).toHaveURL(/\/register/);
});

test('a guest asking for the dashboard signs in and lands on it', async ({ page }) => {
    const user = await signedUp(page);

    await logOut(page);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);

    await page.getByLabel('Email address').filter({ visible: true }).fill(user.email);
    await page.getByLabel('Password', { exact: true }).filter({ visible: true }).fill(user.password);
    await page.getByTestId('login-button').click();

    await expect(page).toHaveURL(/\/dashboard/);
});

test('a wrong password is refused, and the email is kept', async ({ page }) => {
    const user = await signedUp(page);

    await logOut(page);
    await logIn(page, { email: user.email, password: 'not-the-password' });

    await expect(page.getByText('These credentials do not match our records.')).toBeVisible();
    await expect(page.getByLabel('Email address').filter({ visible: true })).toHaveValue(user.email);
});

test('a signed-in visitor is sent from the login page to the dashboard', async ({ page }) => {
    await signedUp(page);

    await page.goto('/login');
    await expect(page).toHaveURL(/\/dashboard/);
});

test('logging out ends the session', async ({ page }) => {
    await signedUp(page);
    await logOut(page);

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
});

test('a field keeps its label after the visitor moves between pages', async ({ page }) => {
    // A page the visitor left stays mounted, hidden. Fields with fixed ids
    // collided with it, and the label named the hidden one: a screen reader
    // found no name, and clicking the label did nothing.
    await page.goto('/login');
    await page.getByRole('link', { name: 'Forgot your password?' }).click();

    const email = page.getByRole('textbox', { name: 'Email address' });

    await expect(email).toBeVisible();
    await page.getByText('Email address', { exact: true }).filter({ visible: true }).click();
    await expect(email).toBeFocused();
});
