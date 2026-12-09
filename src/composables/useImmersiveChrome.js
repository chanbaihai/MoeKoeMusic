import { onMounted } from 'vue';
import { syncBrowserThemeColor } from '../utils/utils';

const FALLBACK_LIGHT = '#FFF0F5';
const FALLBACK_DARK = '#121212';
const LYRICS_FALLBACK = '#161616';

const isIOS = () => {
    if (typeof navigator === 'undefined') return false;
    return /iP(hone|ad|od)/.test(navigator.userAgent)
        || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
};

const isStandaloneDisplay = () => {
    if (typeof window === 'undefined') return false;
    return window.navigator.standalone === true
        || window.matchMedia('(display-mode: standalone)').matches
        || window.matchMedia('(display-mode: fullscreen)').matches
        || window.matchMedia('(display-mode: window-controls-overlay)').matches;
};

const overlayTopPx = () => ((window.screen?.height || 0) >= 852 ? 59 : 47);

const themeFallback = () => (
    document.documentElement.classList.contains('dark') ? FALLBACK_DARK : FALLBACK_LIGHT
);

const readPageBackground = () => (
    getComputedStyle(document.documentElement)
        .getPropertyValue('--background-color')
        .trim() || themeFallback()
);

export const applyImmersiveChromeInsets = () => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (isIOS() && !isStandaloneDisplay()) {
        root.style.setProperty('--ios-overlay-top', `${overlayTopPx()}px`);
        root.classList.add('ios-safari');
        root.classList.remove('standalone');
        return;
    }
    root.style.setProperty('--ios-overlay-top', '0px');
    root.classList.remove('ios-safari');
    if (isStandaloneDisplay()) root.classList.add('standalone');
};

const paintStatusBleed = (color) => {
    const bleed = document.getElementById('ios-status-bleed');
    if (!bleed) return;
    bleed.style.backgroundColor = color;
    const previous = bleed.style.minHeight;
    bleed.style.minHeight = '13px';
    void bleed.offsetHeight;
    bleed.style.minHeight = previous || '12px';
};

export const setImmersiveChromeColor = (color) => {
    if (typeof document === 'undefined') return;
    const next = color || readPageBackground();
    const root = document.documentElement;
    root.style.setProperty('--immersive-chrome-color', next);
    root.style.backgroundColor = next;
    if (document.body) document.body.style.backgroundColor = next;
    syncBrowserThemeColor(next);
    paintStatusBleed(next);
    void root.offsetHeight;
};

export const resetImmersiveChromeColor = () => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.remove('lyrics-open');
    setImmersiveChromeColor(readPageBackground());
};

export const enterLyricsChrome = (color) => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.add('lyrics-open');
    setImmersiveChromeColor(color || LYRICS_FALLBACK);
};

export const leaveLyricsChrome = () => {
    resetImmersiveChromeColor();
};

export function useImmersiveChrome() {
    onMounted(() => {
        applyImmersiveChromeInsets();
        resetImmersiveChromeColor();
    });

    return {
        setImmersiveChromeColor,
        resetImmersiveChromeColor,
        enterLyricsChrome,
        leaveLyricsChrome
    };
}
