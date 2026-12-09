import { computed, onMounted, shallowRef } from 'vue';
import { get } from '../utils/request';
import { MoeAuthStore } from '../stores/store';
import {
    deleteDownloadedSongs,
    emitOfflineMusicChanged,
    estimateStorage,
    getDownloadedHashes,
    getPlayableDownloadedSong,
    hasDownloadedSong,
    listDownloadedMeta,
    requestPersistentStorage,
    saveDownloadedSong
} from '../utils/downloadedMusicDb';
import { fetchAudioBlob, isBlobUrl, isHttpUrl } from '../utils/offlineAudioFetch';

const downloadedHashes = shallowRef(new Set());
const downloadingHash = shallowRef('');
const downloadRatio = shallowRef(0);
let hashesReady = null;
let activeAbort = null;

const replaceHashes = (next) => {
    downloadedHashes.value = new Set(next);
};

export const ensureDownloadedHashes = () => {
    if (!hashesReady) {
        hashesReady = getDownloadedHashes()
            .then((keys) => {
                replaceHashes(keys);
                return downloadedHashes.value;
            })
            .catch((error) => {
                hashesReady = null;
                throw error;
            });
    }
    return hashesReady;
};

const isDownloadedHash = (hash) => !!hash && downloadedHashes.value.has(hash);

const pickUrl = (response) => {
    const urls = response?.url;
    if (Array.isArray(urls) && urls[0]) return urls[0];
    if (typeof urls === 'string' && urls) return urls;
    return '';
};

const requestSongUrl = async (payload) => {
    try {
        return await get('/song/url', payload);
    } catch (error) {
        return error?.response?.data || null;
    }
};

const toSource = (song, response, fallbackUrl = '') => {
    const url = pickUrl(response) || fallbackUrl;
    if (!isHttpUrl(url)) return null;
    return {
        url,
        timeLength: response?.timeLength || song.timeLength || 0,
        extName: response?.extName || song.extName || '',
        playHash: song.playHash || song.hash,
        quality: song.resolvedQuality || '',
        loudnessNormalization: response ? {
            volume: response.volume || 0,
            volumeGain: response.volume_gain || 0,
            volumePeak: response.volume_peak || 1
        } : (song.loudnessNormalization || null)
    };
};

const resolveAudioSource = async (song) => {
    if (isHttpUrl(song.url) && !isBlobUrl(song.url)) {
        return {
            url: song.url,
            timeLength: song.timeLength || 0,
            extName: song.extName || '',
            playHash: song.playHash || song.hash,
            quality: song.resolvedQuality || '',
            loudnessNormalization: song.loudnessNormalization || null
        };
    }

    const hash = song.playHash || song.hash;
    const isAuth = !!MoeAuthStore()?.isAuthenticated;
    const payloads = [];
    if (isAuth && song.resolvedQuality) {
        payloads.push({ hash, quality: song.resolvedQuality });
    }
    payloads.push({ hash, free_part: 1 });
    payloads.push({ hash });

    for (const payload of payloads) {
        const response = await requestSongUrl(payload);
        const source = toSource(song, response);
        if (source) return source;
    }
    throw new Error('Song url unavailable');
};

const coverUrlOnly = (img) => {
    if (typeof img !== 'string' || !img || isBlobUrl(img)) return '';
    return img;
};

const toPlain = (value) => {
    if (value == null) return null;
    try {
        return JSON.parse(JSON.stringify(value));
    } catch (_error) {
        return null;
    }
};

export const downloadOnlineSong = async (song, { lyrics = '', liveUrl = '' } = {}) => {
    if (!song?.hash) throw new Error('Missing song hash');
    await ensureDownloadedHashes();
    if (isDownloadedHash(song.hash)) return { already: true };

    await requestPersistentStorage();
    const estimate = await estimateStorage();
    if (estimate?.remaining && estimate.remaining < 2 * 1024 * 1024) {
        throw new Error('quota');
    }

    if (activeAbort) activeAbort.abort();
    const controller = new AbortController();
    activeAbort = controller;
    downloadingHash.value = song.hash;
    downloadRatio.value = 0;

    const tryFetch = async (source) => fetchAudioBlob(source.url, {
        signal: controller.signal,
        onProgress: (received, total) => {
            downloadRatio.value = total ? Math.min(1, received / total) : 0;
        }
    });

    try {
        let source = await resolveAudioSource({
            ...song,
            url: isHttpUrl(liveUrl) ? liveUrl : song.url
        });
        let blob;
        try {
            blob = await tryFetch(source);
        } catch (error) {
            if (error?.name === 'AbortError') throw error;
            source = await resolveAudioSource({ ...song, url: '' });
            blob = await tryFetch(source);
        }
        if (estimate?.remaining && blob.size > estimate.remaining) {
            throw new Error('quota');
        }

        const meta = toPlain({
            hash: String(song.hash),
            playHash: String(source.playHash || song.hash),
            name: song.name || '',
            author: song.author || '',
            album: song.album || '',
            img: coverUrlOnly(song.img),
            timeLength: Number(source.timeLength || song.timeLength || 0) || 0,
            mixsongid: Number.isSafeInteger(Number(song.mixsongid)) ? Number(song.mixsongid) : null,
            quality: source.quality || '',
            qualityLabel: song.qualityLabel || '',
            qualityOptions: Array.isArray(song.qualityOptions) ? song.qualityOptions.map((option) => ({
                value: option.value,
                hash: option.hash,
                label: option.label
            })) : [],
            extName: source.extName || '',
            mimeType: blob.type || '',
            fileSize: blob.size,
            loudnessNormalization: toPlain(source.loudnessNormalization || song.loudnessNormalization),
            lyrics: lyrics || '',
            downloadedAt: Date.now(),
            source: 'kugou'
        });
        await saveDownloadedSong(meta, blob);
        const next = new Set(downloadedHashes.value);
        next.add(song.hash);
        replaceHashes(next);
        emitOfflineMusicChanged();
        return { ok: true };
    } finally {
        if (activeAbort === controller) activeAbort = null;
        downloadingHash.value = '';
        downloadRatio.value = 0;
    }
};

export const removeDownloadedSong = async (hash) => {
    await removeDownloadedSongs([hash]);
};

export const removeDownloadedSongs = async (hashes) => {
    const unique = [...new Set((hashes || []).filter(Boolean).map(String))];
    if (!unique.length) return 0;
    const removed = await deleteDownloadedSongs(unique);
    const next = new Set(downloadedHashes.value);
    unique.forEach((hash) => next.delete(hash));
    replaceHashes(next);
    emitOfflineMusicChanged();
    return removed;
};

export function useDownloadedMusic() {
    onMounted(() => {
        void ensureDownloadedHashes();
    });

    const isCurrentDownloading = (hash) => !!hash && downloadingHash.value === hash;
    const isCurrentDownloaded = (hash) => isDownloadedHash(hash);

    return {
        downloadedHashes: computed(() => downloadedHashes.value),
        downloadingHash,
        downloadRatio,
        isCurrentDownloading,
        isCurrentDownloaded,
        downloadOnlineSong,
        removeDownloadedSong,
        removeDownloadedSongs,
        listDownloadedMeta,
        getPlayableDownloadedSong,
        hasDownloadedSong
    };
}
