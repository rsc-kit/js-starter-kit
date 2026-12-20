import { defineConfig, devices } from '@playwright/test';

// The kit's journeys in a browser, against the app serving E2E_BASE_URL. Start
// it yourself - `bun run build && bun start` from the kit - with MAIL_HOST and
// MAIL_PORT pointed at the sink started here (127.0.0.1, 2525), and APP_URL
// set to E2E_BASE_URL, which links and passkeys are bound to.
//
//   E2E_BASE_URL=http://localhost:3000 npx playwright test
//
// E2E_CHANNEL=chrome runs the installed Google Chrome instead of Playwright's
// own Chromium, for a machine that has not downloaded it.
export default defineConfig({
    testDir: './tests',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    // Rate limits are per process and keyed by ip and email; every test signs
    // up its own account, but the login limit is shared by the ip.
    workers: 2,
    reporter: process.env.CI ? [['github'], ['list']] : 'list',
    use: {
        baseURL: process.env.E2E_BASE_URL || 'http://localhost:3000',
        trace: 'retain-on-failure',
        // The kit's own attribute, as Laravel's kits name it.
        testIdAttribute: 'data-test',
    },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: process.env.E2E_CHANNEL || undefined } }],
    webServer: {
        command: 'node support/mail-sink.mjs',
        url: `http://127.0.0.1:${process.env.E2E_MAIL_PORT || 2526}/messages`,
        reuseExistingServer: !process.env.CI,
    },
});
