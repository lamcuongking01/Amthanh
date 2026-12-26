const DB_NAME = 'thanh_am_audio_db';
const DB_VERSION = 1;
const STORE_AUDIO = 'audio_blobs';
const STORE_SCRIPTS = 'full_scripts';

function openAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO);
      }
      if (!db.objectStoreNames.contains(STORE_SCRIPTS)) {
        db.createObjectStore(STORE_SCRIPTS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Không thể mở bộ nhớ âm thanh cục bộ.'));
  });
}

export async function saveAudioLocally(conversionId: string, blob: Blob, fullText: string): Promise<void> {
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_AUDIO, STORE_SCRIPTS], 'readwrite');
      tx.objectStore(STORE_AUDIO).put(blob, conversionId);
      tx.objectStore(STORE_SCRIPTS).put(fullText, conversionId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Lỗi lưu âm thanh cục bộ.'));
    });
    db.close();
  } catch (err) {
    console.warn('Local audio cache skipped:', err);
  }
}

export async function getLocalAudioBlob(conversionId: string): Promise<Blob | null> {
  try {
    const db = await openAudioDb();
    const result = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readonly');
      const req = tx.objectStore(STORE_AUDIO).get(conversionId);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function getLocalScript(conversionId: string): Promise<string | null> {
  try {
    const db = await openAudioDb();
    const result = await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_SCRIPTS, 'readonly');
      const req = tx.objectStore(STORE_SCRIPTS).get(conversionId);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteLocalAudio(conversionId: string): Promise<void> {
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_AUDIO, STORE_SCRIPTS], 'readwrite');
      tx.objectStore(STORE_AUDIO).delete(conversionId);
      tx.objectStore(STORE_SCRIPTS).delete(conversionId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore cleanup failures
  }
}
