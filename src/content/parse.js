/**
 * Pull a post record out of an <article> on x.com.
 *
 * Everything here is best-effort: x.com's markup changes without notice and
 * parts of a post hydrate late, so any field can come back empty. The one
 * thing we refuse to guess is the tweet id — without it we skip the post
 * entirely rather than store a row we can't dedupe or link back to.
 *
 * Two markups exist. x.com's own uses data-testid hooks. A rebranding
 * extension replaces it with markup that has no hooks, where a quoted post is a
 * nested <article>.
 */
const PERMALINK = /^\/([^/]+)\/status\/(\d+)$/;
const TWITTER_EPOCH = 1288834974657;

export function parsePost(article) {
  return article.matches('[data-testid="tweet"]') ? parseTestid(article) : parseNested(article);
}

/** Every query skips the elements inside `quote`. */
function scoped(root, quote) {
  return (selector) => [...root.querySelectorAll(selector)].filter((el) => !quote?.contains(el));
}

function record({ id, handle, name, avatar, text, media, quoted, repostedBy }) {
  return {
    id,
    href: `https://x.com/${handle}/status/${id}`,
    handle,
    name,
    avatar,
    text,
    media,
    quoted,
    repostedBy,
    postedAt: snowflakeTime(id),
    firstSeen: Date.now(),
  };
}

/** Tweet ids hold their creation time in the top bits. */
function snowflakeTime(id) {
  return Number(BigInt(id) >> 22n) + TWITTER_EPOCH;
}

function mediaUrls(own) {
  const urls = new Set();
  for (const img of own('img[src*="/media/"]')) urls.add(img.src);
  for (const video of own("video[poster]")) urls.add(video.poster);
  return [...urls];
}

// x.com's own markup. A quoted post is a div[role="link"] with its own
// User-Name, and it has no link of its own.
function parseTestid(article) {
  const quote = [...article.querySelectorAll('div[role="link"]')].find((el) =>
    el.querySelector('[data-testid="User-Name"]'),
  );
  const own = scoped(article, quote);
  const permalink = own('a[href*="/status/"]').find((a) => a.querySelector("time"));
  const [, handle, id] = permalink?.getAttribute("href").match(/\/([^/]+)\/status\/(\d+)/) ?? [];
  if (!id) return null;

  return record({
    id,
    handle,
    name: own('[data-testid="User-Name"] a span')[0]?.textContent.trim() ?? "",
    avatar: own('[data-testid^="Tweet-User-Avatar"] img')[0]?.src ?? "",
    text: own('[data-testid="tweetText"]')[0]?.textContent ?? "",
    media: mediaUrls(own),
    quoted: quote
      ? {
          handle: quote.querySelector('[data-testid="User-Name"]').textContent.match(/@(\w+)/)?.[1] ?? "",
          text: quote.querySelector('[data-testid="tweetText"]')?.textContent ?? "",
          media: mediaUrls(scoped(quote)),
        }
      : null,
    repostedBy: own('[data-testid="socialContext"]')[0]?.textContent ?? null,
  });
}

// The rebranded markup. A repost starts with a "<name> reposted" link to the
// reposter's profile. Sometimes the post is in an inner <article> and only that
// link is in the outer one.
function parseNested(article) {
  const quote = article.querySelector("article");
  const own = scoped(article, quote);
  const permalink = own('a[href*="/status/"]').find((a) => PERMALINK.test(a.getAttribute("href")));
  if (!permalink) {
    const post = quote?.parentElement === article ? parseNested(quote) : null;
    return post && { ...post, repostedBy: repostLabel(own, post.handle) };
  }
  const [, handle, id] = permalink.getAttribute("href").match(PERMALINK);
  const quoted = quote ? parseNested(quote) : null;

  return record({
    id,
    handle,
    name: own(`a[href="/${handle}"] div[dir="auto"]`)[0]?.textContent.trim() ?? "",
    avatar: own("img").find((img) => img.alt === `@${handle}`)?.src ?? "",
    text: own('div[dir="auto"]').find((el) => !el.closest("a"))?.textContent ?? "",
    media: mediaUrls(own),
    quoted: quoted ? { handle: quoted.handle, text: quoted.text, media: quoted.media } : null,
    repostedBy: repostLabel(own, handle),
  });
}

/** In other posts, the first link is the author's avatar. */
function repostLabel(own, handle) {
  const first = own("a")[0];
  if (!first || first.getAttribute("href") === `/${handle}`) return null;
  return first.textContent.trim() || null;
}
