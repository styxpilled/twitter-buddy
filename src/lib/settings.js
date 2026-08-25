/**
 * Extension settings, in browser.storage.local so the background script and
 * the UI pages see the same values and get change notifications. (The post log
 * itself lives in IndexedDB — see db.js — but these are two small scalars that
 * both sides need to observe, which is exactly what storage.local is good at.)
 */

/** A day and a half. Long enough to catch up on a timeline you left overnight. */
export const DEFAULT_RETENTION_HOURS = 36;

/** Stored as 0 to mean "never prune". */
export const KEEP_FOREVER = 0;

export const RETENTION_CHOICES = [
  { hours: 6, label: "6 hours" },
  { hours: 12, label: "12 hours" },
  { hours: 24, label: "1 day" },
  { hours: 36, label: "1½ days" },
  { hours: 72, label: "3 days" },
  { hours: 168, label: "1 week" },
  { hours: 720, label: "30 days" },
  { hours: KEEP_FOREVER, label: "Forever" },
];

export async function getRetentionHours() {
  const { retentionHours } = await browser.storage.local.get("retentionHours");
  return typeof retentionHours === "number" ? retentionHours : DEFAULT_RETENTION_HOURS;
}

export async function setRetentionHours(hours) {
  await browser.storage.local.set({ retentionHours: hours });
}

/** Call `fn(hours)` whenever the retention window changes, in any context. */
export function onRetentionChange(fn) {
  const listener = (changes, area) => {
    if (area === "local" && changes.retentionHours) {
      fn(changes.retentionHours.newValue ?? DEFAULT_RETENTION_HOURS);
    }
  };
  browser.storage.onChanged.addListener(listener);
  return () => browser.storage.onChanged.removeListener(listener);
}

/**
 * The cutoff timestamp for a retention window — anything last seen before this
 * is expired. Returns null when nothing should be pruned.
 */
export function cutoffFor(hours) {
  return hours === KEEP_FOREVER ? null : Date.now() - hours * 3600_000;
}
