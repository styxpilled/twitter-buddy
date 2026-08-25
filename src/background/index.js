/**
 * Sole writer to the extension's IndexedDB, and the only place that decides
 * when posts expire. Content scripts live on x.com's origin and can't reach
 * our database, so everything they capture arrives here as a message.
 * Extension pages (popup, history) read the database directly — they already
 * share this origin — but they route pruning back through here so the
 * retention policy has exactly one implementation.
 */
import { recordSightings, countPosts, pruneBefore } from "../lib/db.js";
import { getRetentionHours, cutoffFor, onRetentionChange } from "../lib/settings.js";

const ALARM = "prune";
const PERIOD_MINUTES = 30;

/**
 * Drop everything unstarred that hasn't been seen inside the retention
 * window. Starred posts are kept regardless — that's the whole point of
 * starring one.
 */
async function pruneExpired() {
  const cutoff = cutoffFor(await getRetentionHours());
  if (cutoff === null) return 0;
  const removed = await pruneBefore(cutoff);
  if (removed) console.debug(`[twitter-buddy] pruned ${removed} expired posts`);
  return removed;
}

browser.runtime.onMessage.addListener((message) => {
  switch (message?.type) {
    case "posts":
      return recordSightings(message.posts).then((result) => {
        console.debug(`[twitter-buddy] +${result.added} new, ${result.updated} re-seen`);
        return result;
      });
    case "count":
      return countPosts();
    case "prune":
      return pruneExpired();
    default:
      return undefined;
  }
});

// Created on install/startup rather than at top level: this is an event page,
// so top-level code re-runs every time it wakes, and re-creating an alarm
// resets its period — a frequently-woken page would never reach the deadline.
function scheduleAlarm() {
  browser.alarms.create(ALARM, { periodInMinutes: PERIOD_MINUTES });
}

browser.runtime.onInstalled.addListener(() => {
  scheduleAlarm();
  pruneExpired();
});

browser.runtime.onStartup.addListener(() => {
  scheduleAlarm();
  pruneExpired();
});

browser.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) pruneExpired();
});

// Shortening the window should take effect now, not up to 30 minutes from now.
onRetentionChange(() => pruneExpired());
