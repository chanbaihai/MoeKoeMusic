import { ref } from 'vue';
import { get } from '../../utils/request';
import { createClimaxPointLoader } from './ClimaxPoints';

export default function useProgressBar(audio, resetLyricsHighlight) {
    const progressWidth = ref(0);
    const isProgressDragging = ref(false);
    const isDraggingHandle = ref(false);
    const showTimeTooltip = ref(false);
    const tooltipPosition = ref(0);
    const tooltipTime = ref('0:00');
    const activeProgressBar = ref(null);
    const climaxPoints = ref([]);
    const climaxPointLoader = createClimaxPointLoader(hash => get(`/song/climax?hash=${hash}`));

    // 格式化时间
    const formatTime = (seconds) => {
        if (seconds > 1000) seconds = seconds / 1000;
        const minutes = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${minutes}:${secs.toString().padStart(2, '0')}`;
    };

    // 获取歌曲高潮点
    const clearMusicHighlights = () => {
        climaxPointLoader.invalidate();
        climaxPoints.value = [];
    };

    const getMusicHighlights = async (hash, isCurrentSong = () => true) => {
        if (!isCurrentSong()) return;

        climaxPoints.value = [];

        const result = await climaxPointLoader.load(hash, {
            isCurrent: isCurrentSong,
            getDuration: () => audio.duration
        });

        if (result.apply) {
            climaxPoints.value = result.points;
        }
    };

    const getClientX = (event) => {
        if (typeof event.clientX === 'number') return event.clientX;
        const touch = event.touches?.[0] || event.changedTouches?.[0];
        return touch ? touch.clientX : 0;
    };

    const getOffsetX = (event, bar) => {
        const rect = bar.getBoundingClientRect();
        return Math.max(0, Math.min(getClientX(event) - rect.left, bar.offsetWidth));
    };

    const applyProgressFromEvent = (event, bar, commit = false) => {
        if (!bar || !audio.duration) return 0;
        const offsetX = getOffsetX(event, bar);
        const percentage = (offsetX / bar.offsetWidth) * 100;
        progressWidth.value = Math.max(0, Math.min(percentage, 100));
        tooltipPosition.value = offsetX;
        tooltipTime.value = formatTime((percentage / 100) * audio.duration);
        showTimeTooltip.value = true;
        if (commit) {
            audio.currentTime = Math.max(0, Math.min((percentage / 100) * audio.duration, audio.duration));
            resetLyricsHighlight(audio.currentTime);
        }
        return offsetX;
    };

    // 进度条拖动开始
    const onProgressDragStart = (event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;

        const currentProgressBar = event.currentTarget?.closest?.('.progress-bar') || event.target.closest('.progress-bar');
        if (!currentProgressBar || !audio.duration) return;

        event.preventDefault();
        applyProgressFromEvent(event, currentProgressBar);

        isProgressDragging.value = true;
        isDraggingHandle.value = true;
        activeProgressBar.value = currentProgressBar;
        currentProgressBar.setPointerCapture?.(event.pointerId);

        document.addEventListener('pointermove', onProgressDrag);
        document.addEventListener('pointerup', onProgressDragEnd);
        document.addEventListener('pointercancel', onProgressDragEnd);
    };

    // 进度条拖动中
    const onProgressDrag = (event) => {
        if (!isProgressDragging.value || !activeProgressBar.value) return;
        event.preventDefault();
        applyProgressFromEvent(event, activeProgressBar.value);
    };

    // 进度条拖动结束
    const onProgressDragEnd = (event) => {
        if (isProgressDragging.value && activeProgressBar.value) {
            applyProgressFromEvent(event, activeProgressBar.value, true);
            activeProgressBar.value.releasePointerCapture?.(event.pointerId);
        }

        isProgressDragging.value = false;
        isDraggingHandle.value = false;
        showTimeTooltip.value = false;
        activeProgressBar.value = null;
        document.removeEventListener('pointermove', onProgressDrag);
        document.removeEventListener('pointerup', onProgressDragEnd);
        document.removeEventListener('pointercancel', onProgressDragEnd);
    };

    // 点击进度条更新进度
    const updateProgressFromEvent = (event) => {
        if (isProgressDragging.value) return; // 如果正在拖动则不处理点击

        const progressBar = event.target.closest('.progress-bar');
        if (!progressBar || !audio.duration) return;
        applyProgressFromEvent(event, progressBar, true);
        showTimeTooltip.value = false;
    };

    // 更新时间提示
    const updateTimeTooltip = (event) => {
        if (event.pointerType && event.pointerType !== 'mouse') return;
        if (isProgressDragging.value) return;
        const progressBar = event.target.closest('.progress-bar');
        if (!progressBar || !audio.duration) return;

        const offsetX = getOffsetX(event, progressBar);

        const tooltipWidth = 50;
        if (offsetX < tooltipWidth / 2) {
            tooltipPosition.value = tooltipWidth / 2;
        } else if (offsetX > progressBar.offsetWidth - tooltipWidth / 2) {
            tooltipPosition.value = progressBar.offsetWidth - tooltipWidth / 2;
        } else {
            tooltipPosition.value = offsetX;
        }

        const percentage = (offsetX / progressBar.offsetWidth);
        const time = percentage * audio.duration;
        tooltipTime.value = formatTime(time);

        showTimeTooltip.value = true;
    };

    // 隐藏时间提示
    const hideTimeTooltip = () => {
        if (!isProgressDragging.value) {
            showTimeTooltip.value = false;
        }
    };

    return {
        progressWidth,
        isProgressDragging,
        showTimeTooltip,
        tooltipPosition,
        tooltipTime,
        climaxPoints,
        formatTime,
        getMusicHighlights,
        clearMusicHighlights,
        onProgressDragStart,
        updateProgressFromEvent,
        updateTimeTooltip,
        hideTimeTooltip
    };
}
