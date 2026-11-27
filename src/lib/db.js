/**
 * IndexedDB access, shared by the background script (writes) and the
 * extension pages (reads). Content scripts must NOT import this: they run on
 * the page's origin, so they'd get x.com's database, not ours. They message
 * the background script instead.
 *
 * A post record looks like:
 *   {
 *     id:        "1234567890",              // tweet id, primary key
 *     href:      "https://x.com/user/status/1234567890",
 *     handle:    "user",                    // without the @
 *     name:      "Display Name",
 *     avatar:    "https://…_normal.jpg",
 *     text:      "the post body",
 *     media:     ["https://…"],             // image / video-poster urls
 *     quoted:    { handle, text, media } | null,
 *     repostedBy:"someone else" | null,
 *     postedAt:  1724500000000,             // when the post was written
 *     firstSeen: 1724600000000,             // when we first showed it to you
 *     lastSeen:  1724600500000,
 *     seenCount: 3,
 *     starred:   false,
 *   }
 */

const DB_NAME = "twitter-buddy";
const DB_VERSION = 2;
const STORE = "posts";

let dbPromise = null;

export function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    // Written to be idempotent so it works both as a fresh install and as an
    // upgrade from any earlier version.
    req.onupgradeneeded = () => {
      const db = req.result;
      const store = db.objectStoreNames.contains(STORE)
        ? req.transaction.objectStore(STORE)
        : db.createObjectStore(STORE, { keyPath: "id" });

      // v2: paging key. `firstSeen` alone is not unique — two posts captured
      // in the same millisecond share it, and an exclusive range bound over a
      // non-unique index skips the duplicates entirely, so those posts became
      // unreachable through pagination. Appending the (unique) id makes every
      // key distinct, and IndexedDB compares arrays element-wise, so this
      // still orders by firstSeen first.
      if (!store.indexNames.contains("seen")) store.createIndex("seen", ["firstSeen", "id"]);
      if (store.indexNames.contains("firstSeen")) store.deleteIndex("firstSeen");

      if (!store.indexNames.contains("lastSeen")) store.createIndex("lastSeen", "lastSeen");
      if (!store.indexNames.contains("handle")) store.createIndex("handle", "handle");
      if (!store.indexNames.contains("starred")) store.createIndex("starred", "starred");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(db, mode) {
  return db.transaction(STORE, mode).objectStore(STORE);
}

function promisify(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Upsert a batch of freshly-seen posts in a single transaction. Posts we've
 * already recorded only get their sighting counters bumped — the captured
 * content stays as it was the first time we saw it.
 */
export async function recordSightings(posts) {
  if (!posts.length) return { added: 0, updated: 0 };
  const db = await openDb();
  const store = tx(db, "readwrite");
  let added = 0;
  let updated = 0;

  await Promise.all(
    posts.map(async (post) => {
      const existing = await promisify(store.get(post.id));
      if (existing) {
        existing.lastSeen = post.firstSeen;
        existing.seenCount = (existing.seenCount || 1) + 1;
        // Backfill anything that was missing (or empty) at first capture —
        // x.com hydrates parts of a post lazily.
        for (const key of ["text", "name", "avatar", "postedAt", "href"]) {
          if (!existing[key] && post[key]) existing[key] = post[key];
        }
        if (!existing.media?.length && post.media?.length) {
          existing.media = post.media;
        }
        if (post.quoted && !existing.quoted?.media?.length) {
          existing.quoted = post.quoted;
        }
        store.put(existing);
        updated++;
      } else {
        store.put({ ...post, lastSeen: post.firstSeen, seenCount: 1, starred: false });
        added++;
      }
    }),
  );

  await new Promise((resolve, reject) => {
    store.transaction.oncomplete = resolve;
    store.transaction.onerror = () => reject(store.transaction.error);
  });
  return { added, updated };
}

/**
 * Newest-first page of posts, optionally filtered by a free-text query.
 * Filtering happens as we walk the cursor so we never hold the whole log in
 * memory at once.
 *
 * `after` is the paging token from `pageToken(lastPostOfPreviousPage)`. Pass
 * `signal` to stop a walk that's no longer wanted: an unmatched query has to
 * scan the whole store before it can report "no more", and without this every
 * keystroke would leave another full scan running to completion.
 */
export async function listPosts({
  limit = 50,
  after = null,
  query = "",
  starredOnly = false,
  signal = null,
} = {}) {
  const db = await openDb();
  const store = tx(db, "readonly");
  const range = after ? IDBKeyRange.upperBound(after, true) : null;
  const needle = query.trim().toLowerCase();

  return new Promise((resolve, reject) => {
    const out = [];
    const req = store.index("seen").openCursor(range, "prev");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor || out.length >= limit || signal?.aborted) return resolve(out);
      const post = cursor.value;
      if ((!starredOnly || post.starred) && matches(post, needle)) out.push(post);
      cursor.continue();
    };
  });
}

/**
 * Paging token for the last post of a page — the compound key that `listPosts`
 * resumes from. Callers shouldn't need to know its shape.
 */
export function pageToken(post) {
  return post ? [post.firstSeen, post.id] : null;
}

function matches(post, needle) {
  if (!needle) return true;
  return (
    post.text?.toLowerCase().includes(needle) ||
    post.handle?.toLowerCase().includes(needle) ||
    post.name?.toLowerCase().includes(needle) ||
    post.quoted?.text?.toLowerCase().includes(needle)
  );
}

export async function setStarred(id, starred) {
  const db = await openDb();
  const store = tx(db, "readwrite");
  const post = await promisify(store.get(id));
  if (!post) return null;
  post.starred = starred;
  store.put(post);
  return post;
}

export async function deletePost(id) {
  const db = await openDb();
  await promisify(tx(db, "readwrite").delete(id));
}

export async function countPosts() {
  const db = await openDb();
  return promisify(tx(db, "readonly").count());
}

/** Drop unstarred posts we haven't seen since `cutoff`. */
export async function pruneBefore(cutoff) {
  const db = await openDb();
  const store = tx(db, "readwrite");
  return new Promise((resolve, reject) => {
    let removed = 0;
    const req = store.index("lastSeen").openCursor(IDBKeyRange.upperBound(cutoff));
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return resolve(removed);
      if (!cursor.value.starred) {
        cursor.delete();
        removed++;
      }
      cursor.continue();
    };
  });
}
