const PLAYBACK_STATES = new Set(['none', 'paused', 'playing']);

const hasMediaSession = () =>
    typeof navigator !== 'undefined' && 'mediaSession' in navigator && !!navigator.mediaSession;

const toAbsoluteUrl = (src) => {
    if (!src || typeof src !== 'string') return '';
    try {
        return new URL(src, window.location.href).href;
    } catch {
        return src;
    }
};

const guessArtworkType = (src) => {
    const path = String(src).split('?')[0].toLowerCase();
    if (path.endsWith('.png')) return 'image/png';
    if (path.endsWith('.webp')) return 'image/webp';
    if (path.endsWith('.gif')) return 'image/gif';
    return 'image/jpeg';
};

const ARTWORK_SIZES = ['96x96', '128x128', '192x192', '256x256', '384x384', '512x512'];

const buildArtwork = (src) => {
    const url = toAbsoluteUrl(src);
    if (!url) return [];
    const type = guessArtworkType(url);
    return ARTWORK_SIZES.map((sizes) => ({ src: url, sizes, type }));
};

const setActionHandler = (action, handler) => {
    if (!hasMediaSession()) return false;
    try {
        navigator.mediaSession.setActionHandler(action, handler || null);
        return true;
    } catch {
        return false;
    }
};

const configureAudioSession = () => {
    const session = typeof navigator !== 'undefined' ? navigator.audioSession : null;
    if (!session) return;
    try {
        session.type = 'playback';
    } catch {
        // Safari 旧版本没有 AudioSession
    }
};

export default function useMediaSession() {
    const initMediaSession = (handlers = {}) => {
        if (!hasMediaSession()) return;
        configureAudioSession();

        setActionHandler('play', typeof handlers.play === 'function' ? () => handlers.play() : null);
        setActionHandler('pause', typeof handlers.pause === 'function' ? () => handlers.pause() : null);
        setActionHandler('stop', typeof handlers.stop === 'function' ? () => handlers.stop() : null);
        setActionHandler('previoustrack', typeof handlers.playPrevious === 'function' ? () => handlers.playPrevious() : null);
        setActionHandler('nexttrack', typeof handlers.playNext === 'function' ? () => handlers.playNext() : null);

        setActionHandler('seekbackward', (details) => {
            handlers.seekBackward?.(Number(details?.seekOffset) || 10);
        });
        setActionHandler('seekforward', (details) => {
            handlers.seekForward?.(Number(details?.seekOffset) || 10);
        });
        setActionHandler('seekto', (details) => {
            if (details?.fastSeek && typeof handlers.seekTo === 'function') {
                handlers.seekTo(details.seekTime, true);
                return;
            }
            if (details?.seekTime !== undefined) {
                handlers.seekTo?.(details.seekTime);
            }
        });
    };

    const changeMediaSession = (song) => {
        if (!hasMediaSession() || !song) return;

        const defaultArtwork = toAbsoluteUrl('./assets/images/logo.png');
        const cover = song.img || song.cover || defaultArtwork;
        const artwork = [
            ...buildArtwork(cover),
            ...buildArtwork(defaultArtwork)
        ];

        try {
            navigator.mediaSession.metadata = new MediaMetadata({
                title: song.name || song.title || 'MoeKoe Music',
                artist: song.author || song.artist || 'MoeKoe',
                album: song.album || song.albumname || song.albumName || 'MoeKoe',
                artwork
            });
        } catch (error) {
            console.error('[MediaSession] 更新元数据失败:', error);
        }
    };

    const updatePositionState = (currentTime, duration, playbackRate = 1.0) => {
        if (!hasMediaSession()) return;
        if (typeof navigator.mediaSession.setPositionState !== 'function') return;

        const time = Number(currentTime);
        const total = Number(duration);
        const rate = Number(playbackRate) || 1;
        if (!Number.isFinite(time) || !Number.isFinite(total) || total <= 0) return;

        try {
            navigator.mediaSession.setPositionState({
                duration: total,
                playbackRate: rate > 0 ? rate : 1,
                position: Math.max(0, Math.min(time, total))
            });
        } catch (error) {
            console.error('[MediaSession] 更新播放进度失败:', error);
        }
    };

    const clearPositionState = () => {
        if (!hasMediaSession() || typeof navigator.mediaSession.setPositionState !== 'function') return;
        try {
            navigator.mediaSession.setPositionState(null);
        } catch {
            try {
                navigator.mediaSession.setPositionState({ duration: 0, playbackRate: 1, position: 0 });
            } catch (error) {
                console.error('[MediaSession] 清除播放进度失败:', error);
            }
        }
    };

    const setPlaybackState = (state) => {
        if (!hasMediaSession()) return;
        const next = PLAYBACK_STATES.has(state) ? state : 'none';
        try {
            navigator.mediaSession.playbackState = next;
        } catch (error) {
            console.error('[MediaSession] 更新播放状态失败:', error);
        }
    };

    return {
        initMediaSession,
        changeMediaSession,
        updatePositionState,
        clearPositionState,
        setPlaybackState
    };
}
