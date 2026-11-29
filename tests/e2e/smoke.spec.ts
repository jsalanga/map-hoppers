import { test, expect, type Page } from '@playwright/test';

/** All projects emulate touch devices, so interactions use taps (as on a real iPad/iPhone). */
/** Tap the 3D state with the given postal code (positions come from the ?test helper). */
async function tapState(page: Page, code: string) {
  const p = await page.evaluate((c) => (window as any).__mh.screenPos(c), code);
  await page.touchscreen.tap(p.x, p.y);
}

async function codeForName(page: Page, name: string) {
  return page.evaluate((n) => [...(window as any).__mh.app.pack.byCode.values()].find((e: any) => e.name === n)?.code as string, name);
}

test('create a profile, finish World 1’s first level, and keep progress after reload', async ({ page }) => {
  await page.goto('./?test');
  await page.getByTestId('tap-to-play').tap({ force: true });

  // first launch goes straight to profile creation
  await page.getByTestId('name-input').fill('Robin');
  await page.getByTestId('age-8').tap();
  await page.getByTestId('create-profile').tap();

  // overworld → World 1 → first level (Meet)
  await page.waitForTimeout(1500);
  await page.getByTestId('world-w1').tap({ force: true });
  await expect(page.getByTestId('level-meet')).toBeVisible();
  await page.waitForTimeout(1200); // camera swoop
  await page.getByTestId('level-meet').tap({ force: true });

  // the guided tour has one card per state
  for (let i = 0; i < 5; i++) {
    await expect(page.getByTestId('meet-card')).toBeVisible();
    await page.getByTestId('meet-next').tap({ force: true });
  }

  // 3-question warm-up: find each named state on the map
  for (let q = 0; q < 3; q++) {
    const prompt = page.getByTestId('prompt').locator('b');
    await expect(prompt).toBeVisible();
    const name = (await prompt.textContent())!;
    const code = await codeForName(page, name);
    await page.waitForTimeout(400);
    await tapState(page, code);
    if (q < 2) await expect(prompt).not.toHaveText(name, { timeout: 10_000 });
  }

  await expect(page.getByTestId('results')).toBeVisible({ timeout: 15_000 });
  const saved = await page.evaluate(() => (window as any).__mh.profile().levels['w1:meet']);
  expect(saved).toBeGreaterThanOrEqual(1);
  await page.getByTestId('to-map').tap({ force: true });

  // reload: progress must come back from IndexedDB
  await page.reload();
  await page.getByTestId('tap-to-play').tap({ force: true });
  await expect(page.locator('.profile-card', { hasText: 'Robin' })).toBeVisible();
  await page.locator('.profile-card', { hasText: 'Robin' }).tap();
  await page.waitForFunction(() => (window as any).__mh?.profile());
  const after = await page.evaluate(() => {
    const p = (window as any).__mh.profile();
    return { meet: p.levels['w1:meet'], cards: Object.keys(p.srs).length, coins: p.coins };
  });
  expect(after.meet).toBe(saved);
  expect(after.cards).toBeGreaterThan(0);
  expect(after.coins).toBeGreaterThan(0);
  // iOS user agents get a one-time "Add to Home Screen" guide after the first level
  const gotIt = page.getByRole('button', { name: 'Got it!' });
  if (await gotIt.waitFor({ timeout: 4000 }).then(() => true, () => false)) await gotIt.tap();
  // the next node (Blaster) is now unlocked
  await page.waitForTimeout(1500); // let the camera settle so the pin is where we click
  await page.getByTestId('world-w1').tap({ force: true });
  await expect(page.getByTestId('level-blaster')).toHaveAttribute('aria-label', 'Blaster');
});

test('works offline after the first load', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright WebKit does not support offline service-worker emulation reliably');
  await page.goto('./');
  await page.waitForFunction(async () => !!(await navigator.serviceWorker?.ready), null, { timeout: 30_000 });
  // give the service worker a moment to finish precaching
  await page.waitForTimeout(1500);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('tap-to-play')).toBeVisible({ timeout: 20_000 });
  await context.setOffline(false);
});

test('manifest and iOS meta tags are present', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('link[rel=manifest]')).toHaveCount(1);
  await expect(page.locator('meta[name=apple-mobile-web-app-capable]')).toHaveAttribute('content', 'yes');
  await expect(page.locator('link[rel=apple-touch-icon]')).toHaveCount(1);
  const manifest = await (await page.request.get('./manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ display: 'standalone', orientation: 'any', short_name: 'Map Hoppers' });
  expect(manifest.icons.some((i: any) => i.purpose === 'maskable')).toBe(true);
});
