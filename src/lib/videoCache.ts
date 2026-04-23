import { openDB, type IDBPDatabase } from "idb";

const DB_NAME = "tablet-video-cache";
const STORE = "videos";
const VERSION = 1;

interface CachedVideo {
  id: string;
  url: string;
  hash: string | null;
  blob: Blob;
  size: number;
  cachedAt: number;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDB() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: "id" });
        }
      },
    });
  }
  return dbPromise;
}

export async function getCached(id: string): Promise<CachedVideo | undefined> {
  const db = await getDB();
  return (await db.get(STORE, id)) as CachedVideo | undefined;
}

export async function listCachedIds(): Promise<string[]> {
  const db = await getDB();
  return (await db.getAllKeys(STORE)) as string[];
}

export async function saveVideo(
  id: string,
  url: string,
  hash: string | null,
  onProgress?: (loaded: number, total: number) => void
): Promise<CachedVideo> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const total = Number(res.headers.get("Content-Length") ?? 0);
  let loaded = 0;
  const chunks: Uint8Array[] = [];

  if (res.body && onProgress && total > 0) {
    const reader = res.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.length;
        onProgress(loaded, total);
      }
    }
  } else {
    const buf = new Uint8Array(await res.arrayBuffer());
    chunks.push(buf);
    loaded = buf.length;
  }

  const blob = new Blob(chunks as BlobPart[], {
    type: res.headers.get("Content-Type") ?? "video/mp4",
  });

  const entry: CachedVideo = {
    id,
    url,
    hash,
    blob,
    size: blob.size,
    cachedAt: Date.now(),
  };

  const db = await getDB();
  await db.put(STORE, entry);
  return entry;
}

export async function deleteVideo(id: string): Promise<void> {
  const db = await getDB();
  await db.delete(STORE, id);
}

export async function pruneExcept(keepIds: string[]): Promise<void> {
  const db = await getDB();
  const all = (await db.getAllKeys(STORE)) as string[];
  const keep = new Set(keepIds);
  await Promise.all(all.filter((id) => !keep.has(id)).map((id) => db.delete(STORE, id)));
}

export async function getTotalSize(): Promise<number> {
  const db = await getDB();
  const all = (await db.getAll(STORE)) as CachedVideo[];
  return all.reduce((s, v) => s + (v.size ?? 0), 0);
}
