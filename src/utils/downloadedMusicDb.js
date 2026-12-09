const DB_NAME = 'MoeKoeOfflineDB';
const DB_VERSION = 1;
const META_STORE = 'meta';
const AUDIO_STORE = 'audio';
const MAX_OBJECT_URLS = 3;

const objectUrls = new Map();
let dbPromise = null;

const openDb = () => {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
            reject(new Error('IndexedDB is not available'));
            return;
        }
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onerror = () => {
            dbPromise = null;
            reject(request.error);
        };
        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(META_STORE)) {
                db.createObjectStore(META_STORE, { keyPath: 'hash' });
            }
            if (!db.objectStoreNames.contains(AUDIO_STORE)) {
                db.createObjectStore(AUDIO_STORE, { keyPath: 'hash' });
            }
        };
        request.onsuccess = () => {
            const db = request.result;
            db.onversionchange = () => {
                db.close();
                dbPromise = null;
            };
            resolve(db);
        };
    });
    return dbPromise;
};

const requestToPromise = (request) => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
});

const waitForTransaction = (transaction) => new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
});

export const requestPersistentStorage = async () => {
    try {
        if (navigator.storage?.persist) {
            await navigator.storage.persist();
        }
    } catch (_error) {
        /* iOS may ignore persist(); downloads still work in origin quota. */
    }
};

export const estimateStorage = async () => {
    try {
        if (!navigator.storage?.estimate) return null;
        const { quota = 0, usage = 0 } = await navigator.storage.estimate();
        return { quota, usage, remaining: Math.max(0, quota - usage) };
    } catch (_error) {
        return null;
    }
};

export const getDownloadedHashes = async () => {
    const db = await openDb();
    const transaction = db.transaction([META_STORE], 'readonly');
    const keys = await requestToPromise(transaction.objectStore(META_STORE).getAllKeys());
    return (keys || []).map(String);
};

export const hasDownloadedSong = async (hash) => {
    if (!hash) return false;
    const db = await openDb();
    const transaction = db.transaction([META_STORE], 'readonly');
    const row = await requestToPromise(transaction.objectStore(META_STORE).get(hash));
    return Boolean(row);
};

export const getDownloadedMeta = async (hash) => {
    if (!hash) return null;
    const db = await openDb();
    const transaction = db.transaction([META_STORE], 'readonly');
    return requestToPromise(transaction.objectStore(META_STORE).get(hash));
};

export const listDownloadedMeta = async () => {
    const db = await openDb();
    const transaction = db.transaction([META_STORE], 'readonly');
    const rows = await requestToPromise(transaction.objectStore(META_STORE).getAll());
    return (rows || []).sort((left, right) => (right.downloadedAt || 0) - (left.downloadedAt || 0));
};

export const getDownloadedAudio = async (hash) => {
    if (!hash) return null;
    const db = await openDb();
    const transaction = db.transaction([AUDIO_STORE], 'readonly');
    return requestToPromise(transaction.objectStore(AUDIO_STORE).get(hash));
};

const rememberObjectUrl = (hash, blob) => {
    if (objectUrls.has(hash)) return objectUrls.get(hash);
    while (objectUrls.size >= MAX_OBJECT_URLS) {
        const oldest = objectUrls.keys().next().value;
        URL.revokeObjectURL(objectUrls.get(oldest));
        objectUrls.delete(oldest);
    }
    const url = URL.createObjectURL(blob);
    objectUrls.set(hash, url);
    return url;
};

export const getPlayableDownloadedSong = async (hash) => {
    if (!hash) return null;
    const db = await openDb();
    const transaction = db.transaction([META_STORE, AUDIO_STORE], 'readonly');
    const meta = await requestToPromise(transaction.objectStore(META_STORE).get(hash));
    const audio = await requestToPromise(transaction.objectStore(AUDIO_STORE).get(hash));
    if (!meta || !audio?.blob) return null;
    return {
        ...meta,
        url: rememberObjectUrl(hash, audio.blob),
        isDownloaded: true
    };
};

export const saveDownloadedSong = async (meta, audioBlob) => {
    const hash = String(meta?.hash || '');
    const blob = audioBlob instanceof Blob ? audioBlob : null;
    if (!hash || !blob || blob.size <= 0) {
        throw new Error('Invalid offline song');
    }
    const plainMeta = {
        ...meta,
        hash
    };
    const db = await openDb();
    const transaction = db.transaction([META_STORE, AUDIO_STORE], 'readwrite');
    transaction.objectStore(META_STORE).put(plainMeta);
    transaction.objectStore(AUDIO_STORE).put({
        hash,
        blob: blob.slice(0, blob.size, blob.type || meta.mimeType || 'application/octet-stream'),
        mimeType: blob.type || meta.mimeType || '',
        size: blob.size
    });
    await waitForTransaction(transaction);
};

export const deleteDownloadedSong = async (hash) => {
    if (!hash) return 0;
    return deleteDownloadedSongs([hash]);
};

export const deleteDownloadedSongs = async (hashes) => {
    const unique = [...new Set((hashes || []).filter(Boolean).map(String))];
    if (!unique.length) return 0;
    const db = await openDb();
    const transaction = db.transaction([META_STORE, AUDIO_STORE], 'readwrite');
    const metaStore = transaction.objectStore(META_STORE);
    const audioStore = transaction.objectStore(AUDIO_STORE);
    unique.forEach((hash) => {
        metaStore.delete(hash);
        audioStore.delete(hash);
        if (objectUrls.has(hash)) {
            URL.revokeObjectURL(objectUrls.get(hash));
            objectUrls.delete(hash);
        }
    });
    await waitForTransaction(transaction);
    return unique.length;
};

export const emitOfflineMusicChanged = () => {
    window.dispatchEvent(new CustomEvent('offline-music-changed'));
};
