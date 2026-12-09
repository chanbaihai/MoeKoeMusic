<template>
    <Teleport to="body">
        <transition name="fade">
            <div v-if="isOpen" class="modal">
                <div class="modal-content">
                    <h3>{{ t('shou-cang-dao') }}</h3>
                    <ul class="playlist-select-list" v-if="playlists.length > 0">
                        <li v-for="playlist in playlists" :key="playlist.list_id || playlist.listid"
                            @click="selectPlaylist(playlist)">
                            {{ playlist.name }}
                        </li>
                    </ul>
                    <div v-else>{{ t('mei-you-ge-dan') }}</div>
                    <button class="close-btn-modal" @click="isOpen = false">{{ t('guan-bi-an-niu') }}</button>
                </div>
            </div>
        </transition>
    </Teleport>
</template>

<script setup>
import { ref, watch } from 'vue';
import { get } from '../utils/request';
import { useI18n } from 'vue-i18n';
import { MoeAuthStore } from '../stores/store';
import {
    buildPlaylistSongData,
    fetchUserPlaylistInfo,
    resolveLikePlaylistId
} from '../utils/likePlaylist';

const MoeAuth = MoeAuthStore();
const { t } = useI18n();

const props = defineProps({
    currentSong: {
        type: Object,
        required: true
    },
    playlists: {
        type: Array,
        default: () => []
    }
});
const playlists = ref([]);
const isOpen = ref(false);

const validateUserAndSong = () => {
    if (!MoeAuth.isAuthenticated) {
        window.$modal.alert(t('qing-xian-deng-lu'));
        return false;
    }
    if (Array.isArray(props.currentSong)) {
        if (!props.currentSong[0].hash) {
            window.$modal.alert('没有选择正确的歌曲');
            return false;
        }
    } else if (!props.currentSong.hash) {
        window.$modal.alert(t('mei-you-zheng-zai-bo-fang-de-ge-qu'));
        return false;
    }
    if (props.currentSong.isCloud) {
        window.$modal.alert('云盘音乐不支持添加到歌单');
        return false;
    }
    if (props.currentSong.isLocal) {
        window.$modal.alert('本地音乐不支持添加到歌单');
        return false;
    }
    return true;
};

const fetchPlaylists = async () => {
    try {
        const info = await fetchUserPlaylistInfo(MoeAuth.UserInfo?.userid);
        playlists.value = info.filter(
            playlist => String(playlist.list_create_userid) === String(MoeAuth.UserInfo.userid)
                || String(playlist.name || '').includes('我喜欢')
        );
        isOpen.value = true;
    } catch (error) {
        $message.error(error?.message || t('huo-qu-ge-dan-shi-bai'));
        isOpen.value = false;
    }
};

const addToPlaylist = async (listid, song) => {
    if (!validateUserAndSong()) return;
    const songData = Array.isArray(song)
        ? song.map((item) => buildPlaylistSongData(item)).join(',')
        : buildPlaylistSongData(song);
    const response = await get('/playlist/tracks/add', {
        listid,
        data: songData,
        timestamp: Date.now()
    });
    if (response?.status !== 1) {
        throw new Error(response?.error_msg || response?.data?.error_msg || t('tian-jia-dao-ge-dan-shi-bai'));
    }
    $message.success(t('cheng-gong-tian-jia-dao-ge-dan'));
    isOpen.value = false;
};

const selectPlaylist = async (playlist) => {
    try {
        await addToPlaylist(playlist.listid || playlist.list_id, props.currentSong);
    } catch (error) {
        $message.error(error?.message || t('tian-jia-dao-ge-dan-shi-bai'));
    }
};

const toLike = async () => {
    if (!validateUserAndSong()) return;
    try {
        const likeId = await resolveLikePlaylistId(MoeAuth.UserInfo.userid);
        if (!likeId) {
            window.$modal.alert(t('xian-qu-kan-kan-ni-de-shou-cang-jia-ba'));
            return;
        }
        await addToPlaylist(likeId, props.currentSong);
    } catch (error) {
        $message.error(error?.message || t('tian-jia-dao-ge-dan-shi-bai'));
    }
};

watch(
    () => MoeAuth.isAuthenticated,
    (authenticated) => {
        if (authenticated && MoeAuth.UserInfo?.userid) {
            void resolveLikePlaylistId(MoeAuth.UserInfo.userid).catch(() => {});
        }
    },
    { immediate: true }
);

defineExpose({
    toLike,
    fetchPlaylists,
    validateUserAndSong,
    addToPlaylist
});
</script>

<style lang="scss" scoped>
.modal {
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-color: rgba(0, 0, 0, 0.5);
    display: flex;
    justify-content: center;
    align-items: center;
    z-index: 1000;
    padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
    box-sizing: border-box;

    .close-btn-modal {
        width: 100%;
        padding: 8px;
        background-color: var(--primary-color);
        color: white;
        border: none;
        border-radius: 4px;
        cursor: pointer;
        margin-top: 10px;

        &:hover {
            opacity: 0.9;
        }
    }
}

.modal-content {
    background-color: var(--background-color);
    padding: 20px;
    border-radius: 8px;
    min-width: 300px;
    max-width: 90%;
    max-height: 90vh;
    overflow-y: auto;
}

.playlist-select-list {
    list-style: none;
    padding: 0;
    margin: 15px 0;
    max-height: 300px;
    overflow-y: auto;

    li {
        padding: 10px;
        cursor: pointer;
        transition: background-color 0.2s;
        border-radius: 8px;

        &:hover {
            background-color: var(--secondary-color);
        }
    }
}
</style>
