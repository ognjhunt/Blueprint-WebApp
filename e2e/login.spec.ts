import { test, expect } from '@playwright/test';

test('login page renders core auth UI', async ({ page }) => {
  await page.goto('/sign-in');

  await expect(
    page.getByRole('heading', { level: 1, name: /Sign In/i }),
  ).toBeVisible();
  // C-1 (owner-approved, 2026-11-30): the emailed link leads; the password and Google sit below, under a quiet line.
  await expect(page.getByRole('button', { name: 'Email me a sign-in link' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sign in with a password or Google' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Continue with Google/i }),
  ).toBeVisible();
});
