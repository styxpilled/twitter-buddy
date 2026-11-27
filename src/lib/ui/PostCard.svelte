<script>
  import { relativeTime } from "./format.js";

  let { post, onstar, ondelete, compact = false } = $props();
</script>

{#snippet media(urls)}
  {#if urls?.length}
    <div class="media">
      {#each urls.slice(0, 4) as url (url)}
        <img src={url} alt="" loading="lazy" />
      {/each}
    </div>
  {/if}
{/snippet}

<article class="card" class:compact>
  {#if post.avatar}
    <img class="avatar" src={post.avatar} alt="" loading="lazy" />
  {:else}
    <div class="avatar placeholder"></div>
  {/if}

  <div class="body">
    <header>
      <a class="who" href={post.href} target="_blank" rel="noreferrer">
        <strong>{post.name || post.handle}</strong>
        <span class="muted">@{post.handle}</span>
      </a>
      <span class="muted dot">·</span>
      <span class="muted" title={new Date(post.firstSeen).toLocaleString()}>
        seen {relativeTime(post.firstSeen)}
      </span>
      {#if post.seenCount > 1}
        <span class="muted">· {post.seenCount}×</span>
      {/if}
    </header>

    {#if post.repostedBy}
      <p class="muted context">{post.repostedBy}</p>
    {/if}

    <p class="text">{post.text}</p>

    {#if post.quoted}
      <blockquote>
        {#if post.quoted.handle}<span class="muted">@{post.quoted.handle}</span>{/if}
        {post.quoted.text}
        {@render media(post.quoted.media)}
      </blockquote>
    {/if}

    {@render media(post.media)}
  </div>

  <div class="actions">
    <button
      class="star"
      class:on={post.starred}
      title={post.starred ? "Unstar" : "Star"}
      aria-pressed={post.starred}
      onclick={() => onstar?.(post)}>{post.starred ? "★" : "☆"}</button
    >
    {#if ondelete}
      <button class="muted" title="Forget this post" onclick={() => ondelete(post)}>✕</button>
    {/if}
  </div>
</article>

<style>
  .card {
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 10px;
    padding: 12px 14px;
    border-bottom: 1px solid var(--line);
  }

  .avatar {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: var(--bg-soft);
  }

  .compact .avatar {
    width: 28px;
    height: 28px;
  }

  .body {
    min-width: 0;
  }

  header {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    align-items: baseline;
    font-size: 0.9em;
  }

  .who {
    color: inherit;
    text-decoration: none;
    display: flex;
    gap: 4px;
  }

  .who:hover strong {
    text-decoration: underline;
  }

  .dot {
    margin-left: -2px;
  }

  .context {
    margin: 2px 0 0;
    font-size: 0.85em;
  }

  .text {
    margin: 2px 0 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .compact .text {
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  blockquote {
    margin: 8px 0 0;
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: 10px;
    font-size: 0.92em;
  }

  .media {
    display: flex;
    gap: 6px;
    margin-top: 8px;
  }

  .media img {
    width: 96px;
    height: 96px;
    object-fit: cover;
    border-radius: 10px;
    background: var(--bg-soft);
  }

  .compact .media img {
    width: 56px;
    height: 56px;
    border-radius: 8px;
  }

  .actions {
    display: flex;
    flex-direction: column;
    gap: 2px;
    align-items: center;
  }

  .star.on {
    color: var(--star);
  }
</style>
