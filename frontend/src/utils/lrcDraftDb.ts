import type { LrcGenMetadata, SyncLine } from './lrc';

export type LrcDraftStage = 'setup' | 'syncing' | 'converted';

export interface LrcSyncDraft {
  stage: LrcDraftStage;
  rawLyrics: string;
  keepBlankLines: boolean;
  metadata: LrcGenMetadata;
  showMetadata: boolean;
  titleManuallyEdited: boolean;
  artistManuallyEdited: boolean;
  lines: SyncLine[];
  activeIdx: number;
  currentTime: number;
  playbackRate: number;
  volume: number;
  spacebarNextLine: boolean;
  generatedLrc: string;
  audioBlob: Blob | null;
  audioName: string | null;
  audioType: string | null;
  updatedAt: number;
}

const DB_NAME = 'phynex-studio-db';
const DB_VERSION = 1;
const STORE_NAME = 'lrc_drafts';
const DRAFT_KEY = 'active-lrc-sync';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveLrcSyncDraft(draft: LrcSyncDraft): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(draft, DRAFT_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Ignore storage quota/privacy mode errors gracefully
  }
}

export async function loadLrcSyncDraft(): Promise<LrcSyncDraft | null> {
  try {
    const db = await openDb();
    return await new Promise<LrcSyncDraft | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(DRAFT_KEY);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as LrcSyncDraft | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return null;
  }
}

export async function clearLrcSyncDraft(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(DRAFT_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Ignore
  }
}
