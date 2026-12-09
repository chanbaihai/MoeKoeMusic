export const isHttpUrl = (url) => /^https?:\/\//i.test(String(url || ''));

export const isBlobUrl = (url) => typeof url === 'string' && url.startsWith('blob:');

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

const fetchOnce = async (url, { method = 'GET', body, onProgress, signal } = {}) => {
    const response = await fetch(url, {
        method,
        cache: 'no-store',
        credentials: 'same-origin',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body,
        signal
    });
    if (!response.ok) {
        throw new Error(`Download failed: ${response.status}`);
    }
    return readBlobWithProgress(response, onProgress, signal);
};

const assertAudioBlob = (blob) => {
    if (!blob || blob.size < 1024) {
        throw new Error('Empty audio');
    }
    const type = String(blob.type || '').toLowerCase();
    if (type.includes('text/html') || type.includes('application/json')) {
        throw new Error('Not audio');
    }
    return blob;
};

export const fetchAudioBlob = async (audioUrl, { onProgress, signal } = {}) => {
    if (typeof audioUrl === 'string' && audioUrl.startsWith('//')) {
        audioUrl = `https:${audioUrl}`;
    }
    if (!isHttpUrl(audioUrl)) {
        throw new Error('Invalid audio url');
    }
    const encoded = encodeURIComponent(audioUrl);
    const payload = JSON.stringify({ url: audioUrl });
    const attempts = [
        { url: '/api/media/offline', method: 'POST', body: payload },
        { url: '/media/offline', method: 'POST', body: payload },
        { url: `/api/media/offline?url=${encoded}`, method: 'GET' },
        { url: `/media/offline?url=${encoded}`, method: 'GET' }
    ];
    let lastError = null;
    for (const attempt of attempts) {
        try {
            return assertAudioBlob(await fetchOnce(attempt.url, {
                method: attempt.method,
                body: attempt.body,
                onProgress,
                signal
            }));
        } catch (error) {
            if (error?.name === 'AbortError') throw error;
            lastError = error;
        }
    }
    throw lastError || new Error('Download failed');
};
