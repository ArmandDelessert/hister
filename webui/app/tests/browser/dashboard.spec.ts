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
          doc_count: 2000,
          file_count: 2,
          top_domains: [{ term: 'example.com', count: 500 }],
          top_languages: [
            { term: 'en', count: 600 },
            { term: 'hu', count: 200 },
            { term: 'unknown', count: 1 },
            { term: 'legacy_tag', count: 1 },
          ],
          history: { entry_count: 12, page_count: 8, pinned_count: 1 },
          ...(scope === 'instance'
            ? { user_count: 3, top_users: [{ username: 'alice', doc_count: 400 }] }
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
    await expect(page.getByText('Total indexed', { exact: true })).toBeVisible();
    await expect(page.getByText('example.com', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /^(Search history|Top domains|Top languages)$/ }),
    ).toHaveText(['Search history', 'Top domains', 'Top languages']);
    await expect(page.getByRole('button', { name: 'Show all domains' })).toHaveCount(0);

    const domains = page.getByRole('region', { name: 'Top domains' });
    await expect(domains.getByText('25%', { exact: true })).toBeVisible();
    await expect(
      domains.getByRole('meter', { name: 'Share of indexed documents' }),
    ).toHaveAttribute('aria-valuenow', '25');
    const languages = page.getByRole('region', { name: 'Top languages' });
    const english = languages.getByRole('listitem').filter({ hasText: 'English' });
    await expect(english.getByText('30%', { exact: true })).toBeVisible();
    await expect(languages.getByText('No languages identified yet.')).toHaveCount(0);
    const unknown = languages.getByRole('listitem').filter({ hasText: 'Unknown language' });
    await expect(unknown.getByText('<0.1%', { exact: true })).toBeVisible();

    if (scope === 'instance') {
      const users = page.getByRole('region', { name: 'Largest user indexes' });
      await expect(users.getByText('alice', { exact: true })).toBeVisible();
      await expect(users.getByText('20%', { exact: true })).toBeVisible();
    } else {
      await expect(page.getByRole('heading', { name: 'Largest user indexes' })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'View history' })).toBeVisible();
    }

    const ownerFilter = scope === 'personal' ? ' user_id:1' : '';
    for (const [label, filter] of [
      ['Files', 'type:file'],
      ['example.com', 'domain:example.com'],
      ['English', 'language_exact:en'],
      ['Hungarian', 'language_exact:hu'],
      ['Unknown language', 'language_exact:unknown'],
      ['legacy_tag', 'language_exact:legacy_tag'],
    ]) {
      const link = page.getByRole('link', { name: label, exact: true });
      const params = new URLSearchParams({ q: `${filter}${ownerFilter}` });
      await expect(link).toHaveAttribute('href', `/?${params}`);
      if (scope === 'instance') {
        await expect(link).toHaveAccessibleDescription(
          'Search links show your documents and shared documents.',
        );
      }
    }
    await page.getByRole('link', { name: 'example.com', exact: true }).click();
    await expect(page.getByRole('searchbox')).toHaveValue(`domain:example.com${ownerFilter}`);
  });
}

test('offers to add a URL when the dashboard index is empty', async ({ page }) => {
  await mockAPI(page, { config: { authMode: 'user', userId: 1, canConfigure: false } });
  await page.route('**/api/dashboard', (route) =>
    route.fulfill({
      json: {
        scope: 'personal',
        doc_count: 0,
        file_count: 0,
        top_domains: [],
        top_languages: [],
        history: { entry_count: 2, page_count: 1, pinned_count: 0 },
      },
    }),
  );

  await page.goto('/dashboard');
  const addURL = page.getByRole('link', { name: 'Add a URL' });
  await expect(addURL).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No documents indexed yet' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'View history' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Top languages' })).toHaveCount(0);
  await addURL.click();
  await expect(page).toHaveURL(/\/add$/);
  await expect(page.getByLabel('URL', { exact: true })).toBeVisible();
});

for (const taggedUnknown of [false, true]) {
  test(`explains why languages are missing from a populated index (${taggedUnknown ? 'unknown tag' : 'no tags'})`, async ({
    page,
  }) => {
    await mockAPI(page, { config: { authMode: 'user', userId: 1, canConfigure: false } });
    await page.route('**/api/dashboard', (route) =>
      route.fulfill({
        json: {
          scope: 'personal',
          doc_count: 1,
          file_count: 0,
          top_domains: [{ term: 'example.com', count: 1 }],
          top_languages: taggedUnknown ? [{ term: 'unknown', count: 1 }] : [],
          history: { entry_count: 0, page_count: 0, pinned_count: 0 },
        },
      }),
    );

    await page.goto('/dashboard');
    const languages = page.getByRole('region', { name: 'Top languages' });
    await expect(languages.getByText('No languages identified yet.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Add a URL' })).toHaveCount(0);
    if (taggedUnknown) {
      await expect(languages.getByRole('link', { name: 'Unknown language' })).toBeVisible();
    }
  });
}

test('previews five domains and languages with independent controls to show more', async ({
  page,
}) => {
  await mockAPI(page, { config: { authMode: 'user', userId: 1, canConfigure: false } });
  await page.route('**/api/dashboard', (route) =>
    route.fulfill({
      json: {
        scope: 'personal',
        doc_count: 21,
        file_count: 0,
        top_domains: ['a', 'b', 'c', 'd', 'e', 'f'].map((name, i) => ({
          term: `${name}.example`,
          count: 6 - i,
        })),
        top_languages: ['en', 'de', 'fr', 'es', 'it', 'hu'].map((term, i) => ({
          term,
          count: 6 - i,
        })),
        history: { entry_count: 0, page_count: 0, pinned_count: 0 },
      },
    }),
  );

  await page.goto('/dashboard');
  const domains = page.getByRole('region', { name: 'Top domains' });
  const languages = page.getByRole('region', { name: 'Top languages' });
  const domainEntries = domains.getByRole('listitem');
  const languageEntries = languages.getByRole('listitem');
  await expect(domainEntries).toHaveCount(5);
  await expect(languageEntries).toHaveCount(5);

  const showDomains = domains.getByRole('button', { name: 'Show all domains' });
  await expect(showDomains).not.toHaveCSS('border-top-width', '0px');
  await expect(showDomains).toHaveAttribute('aria-expanded', 'false');
  await showDomains.click();
  const hideDomains = domains.getByRole('button', { name: 'Show fewer domains' });
  await expect(hideDomains).not.toHaveCSS('border-top-width', '0px');
  await expect(hideDomains).toHaveAttribute('aria-expanded', 'true');
  await expect(domainEntries).toHaveCount(6);
  await expect(languageEntries).toHaveCount(5);

  await languages.getByRole('button', { name: 'Show all languages' }).click();
  await expect(languageEntries).toHaveCount(6);
  await hideDomains.click();
  await expect(domainEntries).toHaveCount(5);
  await expect(languageEntries).toHaveCount(6);
});
