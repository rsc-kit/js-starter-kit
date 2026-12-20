import { expect, test, type Page } from '@playwright/test';
import { logOut, onSecurityPage, signedUp } from '../support/kit';

/**
 * A platform authenticator that says yes without asking, through Chromium's
 * DevTools protocol: the ceremony a person would do with Touch ID.
 */
async function authenticator(page: Page) {
    const cdp = await page.context().newCDPSession(page);

    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
        options: {
            protocol: 'ctap2',
            transport: 'internal',
            hasResidentKey: true,
            hasUserVerification: true,
            isUserVerified: true,
            automaticPresenceSimulation: true,
        },
    });

    return {
        credentials: async () => (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials,
    };
}

test('a passkey registered in settings signs in without the password', async ({ page }) => {
    const device = await authenticator(page);
    const user = await signedUp(page);

    await onSecurityPage(page, user);
    await page.getByRole('button', { name: 'Add passkey' }).click();
    await page.getByLabel('Passkey name').filter({ visible: true }).fill('Test device');
    await page.getByRole('button', { name: 'Register passkey' }).click();

    await expect(page.getByText('Test device', { exact: true })).toBeVisible();
    expect(await device.credentials()).toHaveLength(1);

    await logOut(page);
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign in with a passkey' }).click();

    await expect(page).toHaveURL(/\/dashboard/);
});

test('a removed passkey is gone from settings', async ({ page }) => {
    await authenticator(page);
    const user = await signedUp(page);

    await onSecurityPage(page, user);
    await page.getByRole('button', { name: 'Add passkey' }).click();
    await page.getByLabel('Passkey name').filter({ visible: true }).fill('Old device');
    await page.getByRole('button', { name: 'Register passkey' }).click();
    await expect(page.getByText('Old device', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Remove' }).click();
    await page.getByRole('dialog').getByRole('button', { name: /Remove/ }).click();

    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByText('Old device', { exact: true })).toBeHidden();
    await expect(page.getByText('No passkeys yet')).toBeVisible();
});
