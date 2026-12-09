import { onMounted } from 'vue';
import { syncBrowserThemeColor } from '../utils/utils';

const FALLBACK_LIGHT = '#FFF0F5';
const FALLBACK_DARK = '#121212';

const themeFallback = () => (
    document.documentElement.classList.contains('dark') ? FALLBACK_DARK : FALLBACK_LIGHT
);

const readPageBackground = () => {
    if (document.documentElement.classList.contains('dark')) return FALLBACK_DARK;
    return getComputedStyle(document.documentElement)
        .getPropertyValue('--background-color')
        .trim() || themeFallback();
};

export const applyImmersiveChromeInsets = () => {};

export const setImmersiveChromeColor = (color) => {
    if (typeof document === 'undefined') return;
    syncBrowserThemeColor(color || readPageBackground());
};

export const resetImmersiveChromeColor = () => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.remove('lyrics-open');
    setImmersiveChromeColor(readPageBackground());
};

export const enterLyricsChrome = () => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.add('lyrics-open');
};

export const leaveLyricsChrome = () => {
    resetImmersiveChromeColor();
};

export function useImmersiveChrome() {
    onMounted(() => {
        resetImmersiveChromeColor();
    });

    return {
        setImmersiveChromeColor,
        resetImmersiveChromeColor,
        enterLyricsChrome,
        leaveLyricsChrome
    };
}
