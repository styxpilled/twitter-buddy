<script>
  import PostCard from "../lib/ui/PostCard.svelte";
  import { dayLabel } from "../lib/ui/format.js";
  import { listPosts, setStarred, deletePost, countPosts, pageToken } from "../lib/db.js";
  import { send } from "../lib/messages.js";
  import {
    getRetentionHours,
    setRetentionHours,
    RETENTION_CHOICES,
    KEEP_FOREVER,
  } from "../lib/settings.js";

  const PAGE = 50;
  const SEARCH_DEBOUNCE_MS = 200;

  let posts = $state([]);
  let query = $state("");
  let debouncedQuery = $state("");
  let starredOnly = $state(false);
  let loading = $state(true);
  let exhausted = $state(false);
  let total = $state(0);
  let retention = $state(null); // null until loaded, so we don't flash a wrong value
  let pruning = $state(false);
  let reloads = $state(0); // bump to force the query below to re-run

  // Hold off on searching until typing pauses. Each search is a full scan in
  // the worst case, so one per keystroke is one too many.
  $effect(() => {
    const q = query;
    const timer = setTimeout(() => (debouncedQuery = q), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  });

  // Re-run the query from scratch whenever the filters change. Reading the
  // filters here is what subscribes this effect to them. The cleanup aborts a
  // scan that's been superseded, so a stale walk doesn't keep churning
  // through the store after we've stopped caring about its answer.
  $effect(() => {
    const q = debouncedQuery;
    const s = starredOnly;
    reloads;
    const controller = new AbortController();
    loading = true;
    listPosts({ limit: PAGE, query: q, starredOnly: s, signal: controller.signal }).then((rows) => {
      if (controller.signal.aborted) return;
      posts = rows;
      exhausted = rows.length < PAGE;
      loading = false;
    });
    return () => controller.abort();
  });

  getRetentionHours().then((h) => (retention = h));
  countPosts().then((n) => (total = n));

  /**
   * Pruning is the background script's job — it owns the retention policy and
   * runs the same pass on a timer. We just ask, then re-read.
   */
  async function pruneNow() {
    pruning = true;
    try {
      await send({ type: "prune" });
    } finally {
      pruning = false;
    }
    total = await countPosts();
    reloads++;
  }

  async function changeRetention(hours) {
    retention = hours;
    await setRetentionHours(hours);
    // The background also prunes on its own when this setting changes, but
    // asking directly means we know when it's done and can refresh the list.
    await pruneNow();
  }

  async function loadMore() {
    if (loading || exhausted) return;
    loading = true;
    const rows = await listPosts({
      limit: PAGE,
      after: pageToken(posts.at(-1)),
      query: debouncedQuery,
      starredOnly,
    });
    posts = [...posts, ...rows];
    exhausted = rows.length < PAGE;
    loading = false;
  }

  async function toggleStar(post) {
    const updated = await setStarred(post.id, !post.starred);
    if (updated) posts = posts.map((p) => (p.id === post.id ? updated : p));
  }

  async function forget(post) {
    await deletePost(post.id);
    posts = posts.filter((p) => p.id !== post.id);
    total--;
  }

  /** Group the loaded page into day headings without re-sorting it. */
  let groups = $derived(
    posts.reduce((acc, post) => {
      const label = dayLabel(post.firstSeen);
      if (acc.at(-1)?.label !== label) acc.push({ label, posts: [] });
      acc.at(-1).posts.push(post);
      return acc;
    }, []),
  );

  function onScroll(event) {
    const el = event.target.scrollingElement ?? event.target;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 600) loadMore();
  }
</script>

<svelte:window on:scroll={onScroll} />

<header class="top">
  <div class="bar">
    <h1>Posts you've seen</h1>
    <span class="muted">{total.toLocaleString()} recorded</span>
  </div>
  <div class="bar">
    <input type="search" placeholder="Search text, name or @handle…" bind:value={query} />
    <button class="filter" class:on={starredOnly} onclick={() => (starredOnly = !starredOnly)}>
      ★ Starred
    </button>
  </div>
  <div class="bar settings">
    <label for="retention">Keep posts for</label>
    <select
      id="retention"
      value={retention}
      disabled={retention === null}
      onchange={(e) => changeRetention(Number(e.currentTarget.value))}
    >
      {#each RETENTION_CHOICES as choice (choice.hours)}
        <option value={choice.hours}>{choice.label}</option>
      {/each}
    </select>
    <span class="muted note">
      {#if retention === KEEP_FOREVER}
        Nothing is deleted automatically.
      {:else}
        Counted from when you last saw a post. Starred posts are always kept.
      {/if}
    </span>
    <button class="filter" onclick={pruneNow} disabled={pruning}>
      {pruning ? "Pruning…" : "Prune now"}
    </button>
  </div>
</header>

<main>
  {#each groups as group (group.label)}
    <h2 class="day">{group.label}</h2>
    {#each group.posts as post (post.id)}
      <PostCard {post} onstar={toggleStar} ondelete={forget} />
    {/each}
  {/each}

  {#if loading}
    <p class="empty">Loading…</p>
  {:else if !posts.length}
    <p class="empty">
      {query || starredOnly
        ? "Nothing matches that."
        : "Nothing recorded yet — scroll a timeline and come back."}
    </p>
  {:else if exhausted}
    <p class="empty">That's everything.</p>
  {/if}
</main>

<style>
  .top {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: 12px 14px;
    background: var(--bg);
    border-bottom: 1px solid var(--line);
    backdrop-filter: blur(8px);
  }

  .bar {
    display: flex;
    gap: 10px;
    align-items: center;
    max-width: 680px;
    margin: 0 auto;
  }

  .bar + .bar {
    margin-top: 10px;
  }

  h1 {
    flex: 1;
    margin: 0;
    font-size: 1.15rem;
  }

  .filter {
    flex: none;
    padding: 8px 14px;
    border: 1px solid var(--line);
    border-radius: 999px;
    white-space: nowrap;
  }

  .filter.on {
    color: var(--star);
    border-color: currentColor;
  }

  .filter:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .settings {
    font-size: 0.85rem;
  }

  .settings select {
    font: inherit;
    color: inherit;
    padding: 5px 8px;
    background: var(--bg-soft);
    border: 1px solid var(--line);
    border-radius: 8px;
  }

  .note {
    flex: 1;
    min-width: 0;
  }

  main {
    max-width: 680px;
    margin: 0 auto;
  }

  .day {
    margin: 0;
    padding: 16px 14px 6px;
    font-size: 0.8rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--fg-muted);
  }
</style>
