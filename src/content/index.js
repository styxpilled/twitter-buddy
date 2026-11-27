/**
 * Watches whatever timeline you're looking at and records the posts that
 * actually cross your screen.
 *
 * Two deliberate departures from a plain MutationObserver-on-added-nodes
 * approach:
 *
 *  - x.com virtualises its timeline, recycling and re-inserting the same DOM
 *    nodes as you scroll. Reacting only to addedNodes therefore both misses
 *    posts (already in the DOM when we start) and double-counts others. We
 *    instead treat every mutation as a hint to re-sweep the articles that
 *    currently exist, and dedupe on tweet id.
 *  - "Saw it" should mean it was on screen, not merely in the document. An
 *    IntersectionObserver plus a short dwell timer keeps posts you blew past
 *    at 4000px/s out of the log.
 */
import { parsePost } from "./parse.js";
import { send } from "../lib/messages.js";

const DWELL_MS = 600; // how long a post must stay on screen to count
const FLUSH_MS = 1500; // batch window before we hand posts to the background
const VISIBLE_RATIO = 0.5;

const tracked = new WeakSet(); // articles already handed to the observer
const recorded = new Set(); // tweet ids logged this page-load
const dwelling = new WeakMap(); // article -> dwell timer
const pending = new Map(); // tweet id -> post record, awaiting flush

let flushTimer = null;

const visibility = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        if (dwelling.has(entry.target)) continue;
        dwelling.set(
          entry.target,
          setTimeout(() => {
            dwelling.delete(entry.target);
            capture(entry.target);
          }, DWELL_MS),
        );
      } else {
        clearTimeout(dwelling.get(entry.target));
        dwelling.delete(entry.target);
      }
    }
  },
  { threshold: VISIBLE_RATIO },
);

function capture(article) {
  if (!article.isConnected) return;
  const post = parsePost(article);
  if (!post || recorded.has(post.id)) return;
  recorded.add(post.id);
  pending.set(post.id, post);
  if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_MS);
}

async function flush() {
  flushTimer = null;
  const posts = [...pending.values()];
  pending.clear();
  if (!posts.length) return;
  try {
    await send({ type: "posts", posts });
  } catch (err) {
    // Background asleep or extension reloading — let these posts be
    // re-captured on the next sweep rather than losing them silently.
    for (const post of posts) recorded.delete(post.id);
    console.warn("[twitter-buddy] could not save posts:", err);
  }
}

function sweep() {
  for (const article of document.querySelectorAll("article:not(article article)")) {
    if (tracked.has(article)) continue;
    tracked.add(article);
    visibility.observe(article);
  }
}

// One observer on <body> survives client-side navigation between the home
// timeline, a profile, search results and so on — the timeline container
// itself is torn down and rebuilt on every route change.
const mutations = new MutationObserver(() => {
  if (!sweepQueued) {
    sweepQueued = true;
    requestAnimationFrame(() => {
      sweepQueued = false;
      sweep();
    });
  }
});
let sweepQueued = false;

mutations.observe(document.body, { childList: true, subtree: true });
sweep();
window.addEventListener("pagehide", flush);

console.info("[twitter-buddy] watching timeline");
