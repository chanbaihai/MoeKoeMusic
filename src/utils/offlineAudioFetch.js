const KUGOU_HOST = /(^|\.)((kugou|kgimg)\.com|kugou\.net)$/i;

export const isHttpUrl = (url) => /^https?:\/\//i.test(String(url || ''));

export const isBlobUrl = (url) => typeof url === 'string' && url.startsWith('blob:');

const canProxyHost = (url) => {
    try {
        return KUGOU_HOST.test(new URL(url).hostname);
    } catch (_error) {
        return false;
    }
};

const readBlobWithProgress = async (response, onProgress, signal) => {
    const total = Number(response.headers.get('content-length')) || 0;
    const mimeType = response.headers.get('content-type') || 'application/octet-stream';
    if (!response.body || !response.body.getReader) {
        const blob = await response.blob();
        onProgress?.(blob.size, total || blob.size);
        return blob;
    }

    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    while (true) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        onProgress?.(received, total);
    }
    return new Blob(chunks, { type: mimeType.split(';')[0] });
};

const fetchOnce = async (url, onProgress, signal) => {
    const response = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        signal
    });
    if (!response.ok) {
        throw new Error(`Download failed: ${response.status}`);
    }
    return readBlobWithProgress(response, onProgress, signal);
};

export const fetchAudioBlob = async (audioUrl, { onProgress, signal } = {}) => {
    if (!isHttpUrl(audioUrl)) {
        throw new Error('Invalid audio url');
    }

    try {
        return await fetchOnce(audioUrl, onProgress, signal);
    } catch (error) {
        if (error?.name === 'AbortError') throw error;
        if (!canProxyHost(audioUrl)) throw error;
        const proxyUrl = `/media/offline?url=${encodeURIComponent(audioUrl)}`;
        return fetchOnce(proxyUrl, onProgress, signal);
    }
};
