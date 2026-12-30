// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { mockAPI } from './fixtures';

for (const scope of ['personal', 'instance'] as const) {
  test(`opens the ${scope} dashboard from the hamburger menu`, async ({ page }) => {
    await mockAPI(page, {
      config: { authMode: 'user', userId: 1, canConfigure: scope === 'instance' },
    });
    await page.route('**/api/dashboard', (route) =>
      route.fulfill({
        json: {
          scope,
          doc_count: 7,
          file_count: 2,
          top_domains: [{ term: 'example.com', count: 5 }],
          top_languages: [],
          history: { entry_count: 12, page_count: 8, pinned_count: 1 },
          ...(scope === 'instance'
            ? { user_count: 3, top_users: [{ username: 'alice', doc_count: 4 }] }
            : {}),
        },
      }),
    );

    await page.goto('/');
    const navigation = page.getByRole('navigation', { name: 'Primary' });
    await expect(navigation.getByRole('link', { name: 'History' })).toBeVisible();
    await expect(navigation.getByRole('link', { name: 'Dashboard', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    const menu = page.getByRole('menu');
    if (scope === 'instance') {
      await expect(
        menu.getByRole('menuitem', { name: /^(Instance settings|Dashboard)$/ }),
      ).toHaveText(['Instance settings', 'Dashboard']);
      await expect(menu.getByRole('menuitem', { name: /^(API|About|Help)$/ })).toHaveText([
        'API',
        'About',
        'Help',
      ]);
    }
    await menu.getByRole('menuitem', { name: 'Dashboard', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByText('example.com', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Search history' })).toBeVisible();

    if (scope === 'instance') {
      await expect(page.getByRole('heading', { name: 'Largest user indexes' })).toBeVisible();
      await expect(page.getByText('alice', { exact: true })).toBeVisible();
    } else {
      await expect(page.getByRole('heading', { name: 'Largest user indexes' })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'View history' })).toBeVisible();
    }
  });
}
