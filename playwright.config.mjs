import { defineConfig, devices } from '@playwright/test';

// BROWSER_CHANNEL=chrome uses an installed Chrome instead of Playwright's own Chromium.
const channel = process.env.BROWSER_CHANNEL;
const PHONE = /phone\.spec/;

export default defineConfig({
    testDir: 'e2e',
    timeout: 30_000,
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    // GitHub's machines freeze for seconds at times. A test that needs its second try is listed as flaky.
    retries: process.env.CI ? 1 : 0,
    reporter: 'list',
    use: { viewport: { width: 1280, height: 800 }, trace: 'retain-on-failure' },
    projects: [
        { name: 'chromium', testIgnore: PHONE, use: { browserName: 'chromium', ...(channel ? { channel } : {}) } },
        { name: 'firefox', testIgnore: PHONE, use: { browserName: 'firefox' } },
        { name: 'webkit', testIgnore: PHONE, use: { browserName: 'webkit' } },
        { name: 'iphone', testMatch: PHONE, use: { ...devices['iPhone 17'], browserName: 'webkit' } },
    ],
});
