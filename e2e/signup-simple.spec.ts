import { mockExternalFonts } from "./helpers/static-assets";
import { test, expect } from '@playwright/test';
test.beforeEach(mockExternalFonts);
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("blueprint_cookie_consent", JSON.stringify({ necessary: true, analytics: false, marketing: false })));
});
for (const width of [1440, 390]) {
  test(`public signup requires an invitation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/signup/business?buyerType=robot_team');
    await expect(page.getByRole('heading', { name: 'Access by invitation', exact: true })).toBeVisible();
    await expect(page.getByLabel('Work email', { exact: true })).toHaveCount(0);
    await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toHaveCount(0);
    // In the page itself: the public header around it has its own (Bench, 2026-12-11).
    await expect(page.getByRole('main').getByRole('link', { name: 'Check my job' })).toHaveAttribute('href', '/post');
    await expect(page.getByRole('link', { name: 'Request access' })).toHaveAttribute('href', '/jobs#partner-application');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
for (const width of [1440, 390]) {
  test(`site signup starts with the job at ${width}px without an invitation or staff approval`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/signup/business?buyerType=site_operator');
    await expect(page).toHaveURL(url => url.pathname === '/');
    await expect(page.getByRole('heading', { level: 1, name: 'Could a robot handle this task?' })).toBeVisible();
    await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0);
    // Posting is off until both sides are ready (owner, 2026-12-21): the page's one button is the check.
    await expect(page.getByRole('button', { name: 'Check my job', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Post/ })).toHaveCount(0);
    await expect(page.locator('#start-footage')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^(Send video|Next: film the job)$/ })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
test('valid invitations fix the email and team type despite query overrides', async ({ page }) => {
  await page.route('**/api/csrf', route => route.fulfill({ json: { csrfToken: 'test' } }));
  await page.route('**/api/account-invitations/inspect', route => route.fulfill({ json: { email: 'approved@example.com', name: 'Alex', organization: 'Approved Co', workspaceType: 'robot_team', returnTo: '/contact/robot-team' } }));
  await page.goto('/signup/business?invitation=fixture&buyerType=site_operator&email=other@example.com');
  await expect(page.getByRole('heading', { name: 'Create your account', exact: true })).toBeVisible();
  await expect(page.getByLabel('Work email')).toHaveValue('approved@example.com');
  await expect(page.getByLabel('Work email')).toHaveAttribute('readonly', '');
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByLabel('Your name')).toHaveValue('Alex');
  await expect(page.getByLabel('Company')).toHaveValue('Approved Co');
  await expect(page.getByText(/^By pressing/)).toHaveText("By pressing Accept and see jobs or Continue with Google, you agree to the Terms and Privacy Policy and confirm you are authorized to create this company’s account.");
  await expect(page.getByRole('button', { name: 'Accept and see jobs' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
});
test('expired or revoked invitations expose no account-creation form', async ({ page }) => {
  await page.route('**/api/csrf', route => route.fulfill({ json: { csrfToken: 'test' } }));
  await page.route('**/api/account-invitations/inspect', route => route.fulfill({ status: 403, json: { error: 'This invitation link no longer works. Use the link on this page to get a new one.' } }));
  await page.goto('/signup/business?invitation=expired');
  await expect(page.getByRole('alert')).toContainText('This invitation link no longer works.');
  await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Email me a new link' })).toBeVisible();
});
