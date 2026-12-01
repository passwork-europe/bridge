// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type Page } from '@playwright/test';

// docs/specs/shared.md: SHARED-LINE-02 and SHARED-TAB-01. What the phone's bar and the framed app show of "Shared".

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'mobile', 'one project drives the sizes itself');
});

async function openApp(page: Page, platform: 'ios' | 'ipados', width: number, height: number, shared: boolean): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.addInitScript(
    ({ platform: shell, withShared }) => {
      window.bridgeApp = { platform: shell, server: location.origin };
      if (withShared) {
        window.localStorage.setItem('bridge.links', JSON.stringify([{ bridgeId: 'x'.repeat(27), kind: 'password', expiresAt: Date.now() + 3_600_000, maxViews: 1 }]));
      }
    },
    { platform, withShared: shared },
  );
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-app', platform);
}

test('the phone: the Shared tab is in the bar with nothing shared, and the line is not shown', async ({ page }) => {
  await openApp(page, 'ios', 390, 844, false);
  await expect(page.getByTestId('app-shared-row')).toBeVisible();
  await expect(page.getByTestId('shared-line')).toHaveCount(0);
  await page.getByTestId('app-shared-row').click();
  await expect(page.getByTestId('shared-empty')).toBeVisible();
});

test('the phone: the bar stays on the Shared page, with Shared marked, and Scan, Settings and Why it is safe still in it', async ({ page }) => {
  await openApp(page, 'ios', 390, 844, false);
  await page.getByTestId('app-shared-row').click();
  await expect(page.getByTestId('shared-empty')).toBeVisible();
  for (const id of ['app-scan-row', 'app-shared-row', 'app-settings-row', 'app-how-row']) await expect(page.getByTestId(id)).toBeVisible();
  await expect(page.getByTestId('app-shared-row')).toHaveAttribute('aria-current', 'page');
  // the bar lies under the content, never over the page's card
  const bar = await page.getByTestId('app-shared-row').boundingBox();
  const card = await page.getByTestId('shared-card').boundingBox();
  expect((card?.y ?? 0) + (card?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
  // a tool's own screen still has no bar
  await page.goto('/?do=password');
  await expect(page.getByTestId('app-shared-row')).toBeHidden();
});

test('the phone: with a link made, the bar still carries the tab and the line stays hidden', async ({ page }) => {
  await openApp(page, 'ios', 390, 844, true);
  await expect(page.getByTestId('app-shared-row')).toBeVisible();
  await expect(page.getByTestId('shared-line')).toBeHidden();
});

for (const [name, platform, width, height] of [
  ['an iPad on its side', 'ipados', 1133, 744],
  ['a phone on its side', 'ios', 852, 393],
  ['iPhone Duo, inner display standing', 'ios', 669, 951],
] as const) {
  test(`${name}: the rail keeps its six buttons and the quiet line stands in the tab's place`, async ({ page }) => {
    await openApp(page, platform, width, height, true);
    await expect(page.getByTestId('app-rail')).toBeVisible();
    await expect(page.locator('[data-testid^="rail-"]')).toHaveCount(6);
    await expect(page.getByTestId('rail-shared')).toHaveCount(0);
    const line = page.getByTestId('shared-line');
    await expect(line).toBeVisible();
    const box = await line.boundingBox();
    expect(box).not.toBeNull();
    // inside the screen, not over the rail
    expect((box?.x ?? -1) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
    await line.click();
    await expect(page.getByTestId('shared-card')).toBeVisible();
  });
}
