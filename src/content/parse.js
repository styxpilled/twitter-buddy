/**
 * Pull a post record out of an <article> on x.com.
 *
 * Everything here is best-effort: x.com's markup changes without notice and
 * parts of a post hydrate late, so any field can come back empty. The one
 * thing we refuse to guess is the tweet id — without it we skip the post
 * entirely rather than store a row we can't dedupe or link back to.
 */
export function parsePost(article) {
  const permalink = findPermalink(article);
  if (!permalink) return null;

  const id = permalink.href.match(/\/status\/(\d+)/)?.[1];
  if (!id) return null;

  const handle = permalink.href.match(/(?:x|twitter)\.com\/([^/]+)\/status\//)?.[1] ?? "";
  const time = permalink.querySelector("time");
  const textNodes = article.querySelectorAll('div[data-testid="tweetText"]');

  return {
    id,
    href: `https://x.com/${handle}/status/${id}`,
    handle,
    name: displayName(article),
    avatar: article.querySelector('div[data-testid^="Tweet-User-Avatar"] img')?.src ?? "",
    text: textNodes[0]?.textContent ?? "",
    media: mediaUrls(article),
    // A second tweetText inside the same article is the embedded quote.
    quoted: textNodes.length > 1 ? { handle: quotedHandle(article), text: textNodes[1].textContent } : null,
    repostedBy: article.querySelector('span[data-testid="socialContext"]')?.textContent ?? null,
    postedAt: time?.dateTime ? Date.parse(time.dateTime) : null,
    firstSeen: Date.now(),
  };
}

/** The timestamp link is the only anchor guaranteed to point at this post. */
function findPermalink(article) {
  for (const a of article.querySelectorAll('a[href*="/status/"]')) {
    if (a.querySelector("time")) return a;
  }
  return null;
}

function displayName(article) {
  const el = article.querySelector('div[data-testid="User-Name"]');
  if (!el) return "";
  // User-Name holds "Name", "@handle" and the timestamp; the name is the
  // first link's text.
  return el.querySelector("a span")?.textContent?.trim() ?? el.textContent.split("@")[0].trim();
}

function quotedHandle(article) {
  const links = [...article.querySelectorAll('a[href*="/status/"]')];
  const inner = links[links.length - 1]?.getAttribute("href") ?? "";
  return inner.match(/^\/([^/]+)\/status\//)?.[1] ?? "";
}

function mediaUrls(article) {
  const urls = new Set();
  for (const img of article.querySelectorAll('img[src*="/media/"]')) urls.add(img.src);
  for (const video of article.querySelectorAll("video[poster]")) urls.add(video.poster);
  return [...urls];
}
