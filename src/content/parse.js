/**
 * Pull a post record out of an <article> on x.com.
 *
 * Everything here is best-effort: x.com's markup changes without notice and
 * parts of a post hydrate late, so any field can come back empty. The one
 * thing we refuse to guess is the tweet id — without it we skip the post
 * entirely rather than store a row we can't dedupe or link back to.
 *
 * A quoted post is a nested <article>, so every query is limited to elements
 * that belong to this article and not to the quote inside it.
 */
const PERMALINK = /^\/([^/]+)\/status\/(\d+)$/;
const TWITTER_EPOCH = 1288834974657;

export function parsePost(article) {
  const permalink = own(article, 'a[href*="/status/"]').find((a) => PERMALINK.test(a.getAttribute("href")));
  if (!permalink) return null;
  const [, handle, id] = permalink.getAttribute("href").match(PERMALINK);
  const quote = article.querySelector("article");
  const quoted = quote ? parsePost(quote) : null;

  return {
    id,
    href: `https://x.com/${handle}/status/${id}`,
    handle,
    name: own(article, `a[href="/${handle}"] div[dir="auto"]`)[0]?.textContent.trim() ?? "",
    avatar: own(article, "img").find((img) => img.alt === `@${handle}`)?.src ?? "",
    text: own(article, 'div[dir="auto"]').find((el) => !el.closest("a"))?.textContent ?? "",
    media: mediaUrls(article),
    quoted: quoted ? { handle: quoted.handle, text: quoted.text, media: quoted.media } : null,
    repostedBy: repostedBy(article),
    postedAt: snowflakeTime(id),
    firstSeen: Date.now(),
  };
}

function own(article, selector) {
  return [...article.querySelectorAll(selector)].filter((el) => el.closest("article") === article);
}

/** Tweet ids hold their creation time in the top bits. */
function snowflakeTime(id) {
  return Number(BigInt(id) >> 22n) + TWITTER_EPOCH;
}

// Not checked against the new markup: no repost was available to inspect.
function repostedBy(article) {
  const label = own(article, "span, a, div").find(
    (el) => !el.children.length && /reposted$/i.test(el.textContent.trim()),
  );
  return label?.textContent.trim() ?? null;
}

function mediaUrls(article) {
  const urls = new Set();
  for (const img of own(article, 'img[src*="/media/"]')) urls.add(img.src);
  for (const video of own(article, "video[poster]")) urls.add(video.poster);
  return [...urls];
}
