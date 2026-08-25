<script>
  import PostCard from "../lib/ui/PostCard.svelte";
  import { listPosts, setStarred, countPosts } from "../lib/db.js";

  const SEARCH_DEBOUNCE_MS = 200;

  let posts = $state([]);
  let query = $state("");
  let debouncedQuery = $state("");
  let total = $state(0);
  let loading = $state(true);

  // Same reasoning as the history page: an unmatched query scans the whole
  // store, so debounce the typing and abort a search we've superseded.
  $effect(() => {
    const q = query;
    const timer = setTimeout(() => (debouncedQuery = q), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    const q = debouncedQuery;
    const controller = new AbortController();
    loading = true;
    listPosts({ limit: 25, query: q, signal: controller.signal }).then((rows) => {
      if (controller.signal.aborted) return;
      posts = rows;
      loading = false;
    });
    return () => controller.abort();
  });

  countPosts().then((n) => (total = n));

  async function toggleStar(post) {
    const updated = await setStarred(post.id, !post.starred);
    if (updated) posts = posts.map((p) => (p.id === post.id ? updated : p));
  }

  function openHistory() {
    browser.tabs.create({ url: browser.runtime.getURL("history/index.html") });
    window.close();
  }
</script>

<header>
  <input type="search" placeholder="Search what you've seen…" bind:value={query} />
</header>

<div class="list">
  {#each posts as post (post.id)}
    <PostCard {post} onstar={toggleStar} compact />
  {:else}
    <p class="empty">{loading ? "Loading…" : query ? "No matches." : "Nothing recorded yet."}</p>
  {/each}
</div>

<footer>
  <span class="muted">{total.toLocaleString()} posts</span>
  <button class="open" onclick={openHistory}>Open full history →</button>
</footer>

<style>
  :global(body) {
    width: 400px;
    max-height: 560px;
    display: flex;
    flex-direction: column;
  }

  header {
    padding: 10px;
    border-bottom: 1px solid var(--line);
  }

  .list {
    flex: 1;
    overflow-y: auto;
  }

  footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border-top: 1px solid var(--line);
    font-size: 0.9em;
  }

  .open {
    color: var(--accent);
  }
</style>
