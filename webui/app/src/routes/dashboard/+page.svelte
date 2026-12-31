<script lang="ts">
  import { resolve } from '$app/paths';
  import { PageHeader } from '@nogon/components';
  import { Button } from '@nogon/components/ui/button';
  import { ArrowRight, Files, Layers3, UsersRound } from '@lucide/svelte';
  import { fetchConfig, fetchDashboard, type Dashboard } from '#lib/api.js';
  import { literalQueryValue } from '#lib/query-filters.js';
  import { publicConfig } from '#lib/stores.js';

  const numbers = new Intl.NumberFormat();
  const percentages = new Intl.NumberFormat(undefined, {
    style: 'percent',
    maximumFractionDigits: 1,
  });
  const smallestDisplayedShare = 0.001;
  const languageNames = new Intl.DisplayNames('en', { type: 'language', fallback: 'none' });
  const unknownLanguageTag = 'unknown';
  const noIdentifiedLanguages = 'No languages identified yet.';
  const config = $derived($publicConfig);
  const identity = $derived(
    config && [config.authMode, config.authenticated, config.userId, config.canConfigure].join('/'),
  );
  let dashboard = $state<Dashboard | null>(null);
  let failed = $state(false);
  let retry = $state(0);
  const rankingPreviewSize = 5;
  let expandedRankings = $state({ domains: false, languages: false });
  const instanceWithUserAccounts = $derived(
    dashboard?.scope === 'instance' && config?.authMode === 'user',
  );

  $effect(() => {
    const configReady = identity !== null;
    void retry;
    const request = new AbortController();
    dashboard = null;
    failed = false;
    expandedRankings = { domains: false, languages: false };

    async function load() {
      try {
        if (!configReady) {
          await fetchConfig();
          return;
        }
        const result = await fetchDashboard(request.signal);
        if (!request.signal.aborted) dashboard = result;
      } catch {
        if (!request.signal.aborted) failed = true;
      }
    }

    void load();
    return () => request.abort();
  });

  const panel = 'border-brutal-border bg-card-surface min-w-0 border-2 p-4 sm:p-5';
  const metricLabel = 'font-space text-text-brand-secondary text-sm font-semibold';
  const metricValue = 'font-outfit text-text-brand text-3xl font-bold tabular-nums sm:text-4xl';

  function languageName(tag: string): string {
    if (tag === unknownLanguageTag) return 'Unknown language';
    try {
      return languageNames.of(tag) ?? tag;
    } catch {
      return tag;
    }
  }

  function searchHref(filter: string): string | undefined {
    let query = filter;
    if (dashboard?.scope === 'personal') {
      if (!config?.userId) return;
      query += ` user_id:${config.userId}`;
    }
    const params = new URLSearchParams({ q: query });
    return `${resolve('/')}?${params}`;
  }
</script>

<svelte:head><title>Nogon | Dashboard</title></svelte:head>

{#snippet searchLink(label: string, filter: string)}
  {const href = $derived(searchHref(filter))}
  {#if href}
    <a
      class="underline underline-offset-2"
      {href}
      aria-describedby={instanceWithUserAccounts ? 'dashboard-search-scope' : undefined}
    >
      {label}
    </a>
  {:else}
    {label}
  {/if}
{/snippet}

{#snippet rankingToggle(name: keyof typeof expandedRankings, count: number)}
  {#if count > rankingPreviewSize}
    {const expanded = $derived(expandedRankings[name])}
    <Button
      variant="outline"
      size="sm"
      class="border-brutal-border dark:border-brutal-border border-2"
      aria-controls={`dashboard-${name}-list`}
      aria-expanded={expanded}
      onclick={() => (expandedRankings[name] = !expanded)}
    >
      {expanded ? 'Show fewer' : 'Show all'}<span class="sr-only"> {name}</span>
    </Button>
  {/if}
{/snippet}

{#snippet ranking(
  items: { label: string; count: number }[],
  empty: string,
  color: string,
  name?: keyof typeof expandedRankings,
)}
  {#if items.length}
    {const visibleItems = $derived(
      name && !expandedRankings[name] ? items.slice(0, rankingPreviewSize) : items,
    )}
    <ol id={name ? `dashboard-${name}-list` : undefined} class="mt-4 space-y-3" role="list">
      {#each visibleItems as item (item.label)}
        {const label = $derived(name === 'languages' ? languageName(item.label) : item.label)}
        {const share = $derived(dashboard?.doc_count ? item.count / dashboard.doc_count : 0)}
        {const smallShare = $derived(share > 0 && share < smallestDisplayedShare)}
        {const shareLabel = $derived(
          percentages.format(smallShare ? smallestDisplayedShare : share),
        )}
        <li>
          <div class="flex items-baseline justify-between gap-4 text-sm">
            <span class="min-w-0 font-medium break-words">
              {#if name}
                {@render searchLink(
                  label,
                  `${name === 'domains' ? 'domain' : 'language_exact'}:${literalQueryValue(item.label)}`,
                )}
                {#if name === 'languages' && label !== item.label && item.label !== unknownLanguageTag}
                  <span class="text-text-brand-secondary text-xs">{item.label}</span>
                {/if}
              {:else}
                {item.label}
              {/if}
            </span>
            <span class="flex shrink-0 items-baseline gap-2 tabular-nums">
              <span class="font-semibold">{numbers.format(item.count)}</span>
              <span class="text-text-brand-secondary text-xs" aria-hidden="true">
                {smallShare ? `<${shareLabel}` : shareLabel}
              </span>
            </span>
          </div>
          <div
            class="bg-border-brand-muted mt-1.5 h-1"
            role="meter"
            aria-label="Share of indexed documents"
            aria-valuenow={share * 100}
            aria-valuetext={smallShare ? `Less than ${shareLabel}` : shareLabel}
          >
            <div
              class="h-full"
              style:width={`${share * 100}%`}
              style:background-color={`var(--${color})`}
            ></div>
          </div>
        </li>
      {/each}
    </ol>
  {:else}
    <p class="text-text-brand-secondary mt-4 text-sm">{empty}</p>
  {/if}
{/snippet}

<div class="flex-1 overflow-y-auto">
  <div class="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
    <div class="mb-6">
      <PageHeader color="nogon-amber" size="lg">Dashboard</PageHeader>
      {#if dashboard}
        <p class="text-text-brand-secondary mt-2 text-sm">
          {dashboard.scope === 'instance' ? 'Entire instance' : 'Your account'}
        </p>
        {#if instanceWithUserAccounts}
          <p id="dashboard-search-scope" class="text-text-brand-secondary mt-1 text-sm">
            Search links show your documents and shared documents.
          </p>
        {/if}
      {/if}
    </div>

    {#if failed}
      <div class="{panel} flex flex-wrap items-center justify-between gap-3">
        <p role="alert">Could not load the dashboard.</p>
        <Button variant="outline" onclick={() => retry++}>Retry</Button>
      </div>
    {:else if !dashboard}
      <p class="text-text-brand-secondary text-sm" role="status">Loading dashboard…</p>
    {:else}
      <dl
        class={[
          'mb-4 grid grid-cols-2 gap-3 sm:gap-4',
          dashboard.user_count !== undefined && 'sm:grid-cols-3',
        ]}
      >
        <div class={panel}>
          <dt class="{metricLabel} flex items-center gap-2">
            <Layers3 class="text-nogon-indigo size-4 shrink-0" aria-hidden="true" />
            Total indexed
          </dt>
          <dd class="{metricValue} mt-2">{numbers.format(dashboard.doc_count)}</dd>
        </div>
        <div class={panel}>
          <dt class="{metricLabel} flex items-center gap-2">
            <Files class="text-nogon-teal size-4 shrink-0" aria-hidden="true" />
            {@render searchLink('Files', 'type:file')}
          </dt>
          <dd class="{metricValue} mt-2">{numbers.format(dashboard.file_count)}</dd>
        </div>
        {#if dashboard.user_count !== undefined}
          <div class="{panel} col-span-2 sm:col-span-1">
            <dt class="{metricLabel} flex items-center gap-2">
              <UsersRound class="text-nogon-amber size-4 shrink-0" aria-hidden="true" />
              User accounts
            </dt>
            <dd class="{metricValue} mt-2">{numbers.format(dashboard.user_count)}</dd>
          </div>
        {/if}
      </dl>

      {#if dashboard.doc_count === 0}
        <section
          class="{panel} mb-4 flex flex-wrap items-center justify-between gap-3"
          aria-labelledby="dashboard-empty-index"
        >
          <PageHeader tag="h2" size="sm" color="nogon-coral">
            <span id="dashboard-empty-index">No documents indexed yet</span>
          </PageHeader>
          {#if config?.canWrite}
            <Button href={resolve('/add')} size="sm">
              Add a URL
              <ArrowRight class="size-4" aria-hidden="true" />
            </Button>
          {/if}
        </section>
      {/if}

      <section class="{panel} mb-4" aria-labelledby="dashboard-history">
        <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <PageHeader tag="h2" size="sm" color="nogon-indigo">
            <span id="dashboard-history">Search history</span>
          </PageHeader>
          <a class="flex items-center gap-1 text-sm font-semibold" href={resolve('/history')}>
            {instanceWithUserAccounts ? 'My history' : 'View history'}
            <ArrowRight class="size-4" aria-hidden="true" />
          </a>
        </div>
        <dl class="mt-4 grid grid-cols-3 gap-3">
          {#each [['History entries', dashboard.history.entry_count], ['Unique pages', dashboard.history.page_count], ['Pinned entries', dashboard.history.pinned_count]] as const as [label, count] (label)}
            <div class="flex min-w-0 flex-col justify-between gap-1">
              <dt class={metricLabel}>{label}</dt>
              <dd class="font-outfit text-xl font-bold tabular-nums">{numbers.format(count)}</dd>
            </div>
          {/each}
        </dl>
      </section>

      {#if dashboard.doc_count > 0}
        <div class="grid items-start gap-4 md:grid-cols-2">
          <section class={panel} aria-labelledby="dashboard-domains">
            <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <PageHeader tag="h2" size="sm" color="nogon-indigo">
                <span id="dashboard-domains">Top domains</span>
              </PageHeader>
              {@render rankingToggle('domains', dashboard.top_domains.length)}
            </div>
            {@render ranking(
              dashboard.top_domains.map(({ term, count }) => ({ label: term, count })),
              'No indexed domains yet.',
              'nogon-indigo',
              'domains',
            )}
          </section>
          <section class={panel} aria-labelledby="dashboard-languages">
            <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <PageHeader tag="h2" size="sm" color="nogon-teal">
                <span id="dashboard-languages">Top languages</span>
              </PageHeader>
              {@render rankingToggle('languages', dashboard.top_languages.length)}
            </div>
            {#if dashboard.top_languages.length === 1 && dashboard.top_languages[0].term === unknownLanguageTag}
              <p class="text-text-brand-secondary mt-4 text-sm">{noIdentifiedLanguages}</p>
            {/if}
            {@render ranking(
              dashboard.top_languages.map(({ term, count }) => ({ label: term, count })),
              noIdentifiedLanguages,
              'nogon-teal',
              'languages',
            )}
          </section>
          {#if dashboard.user_count !== undefined}
            <section class={panel} aria-labelledby="dashboard-users">
              <PageHeader tag="h2" size="sm" color="nogon-amber">
                <span id="dashboard-users">Largest user indexes</span>
              </PageHeader>
              <p class="text-text-brand-secondary mt-1 text-sm">Indexed documents per user</p>
              {@render ranking(
                (dashboard.top_users ?? []).map(({ username, doc_count }) => ({
                  label: username,
                  count: doc_count,
                })),
                'No user indexes yet.',
                'nogon-amber',
              )}
            </section>
          {/if}
        </div>
      {/if}
    {/if}
  </div>
</div>
