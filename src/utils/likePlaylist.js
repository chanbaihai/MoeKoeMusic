import { get } from './request';

const LIKE_NAMES = new Set(['我喜欢', '我喜欢的音乐', '我喜欢听']);

export const isValidLikeId = (id) => {
    const value = String(id ?? '').trim();
    return Boolean(value) && value !== 'undefined' && value !== 'null' && value !== '0';
};

export const readCachedLikeId = () => {
    const id = localStorage.getItem('like');
    if (!isValidLikeId(id)) {
        localStorage.removeItem('like');
        return '';
    }
    return String(id);
};

export const writeCachedLikeId = (id) => {
    if (!isValidLikeId(id)) {
        localStorage.removeItem('like');
        return '';
    }
    const value = String(id);
    localStorage.setItem('like', value);
    return value;
};

export const getPlaylistListId = (playlist) =>
    playlist?.listid ?? playlist?.list_id ?? playlist?.list_create_listid ?? playlist?.global_list_id;

export const getPlaylistCollectionId = (playlist, userid) => {
    const collectionId = playlist?.list_create_gid
        || playlist?.global_collection_id
        || playlist?.gid
        || playlist?.global_collectionid;
    if (collectionId) return String(collectionId);
    const listid = getPlaylistListId(playlist);
    if (isValidLikeId(listid) && userid) {
        return `collection_3_${userid}_${listid}_0`;
    }
    return '';
};

export const isLikePlaylist = (playlist) => {
    const name = String(playlist?.name || playlist?.list_name || '').trim();
    if (LIKE_NAMES.has(name) || name.includes('我喜欢')) return true;
    return Number(playlist?.sort) === 1 && Number(playlist?.type) === 0;
};

export const findLikePlaylist = (info) => {
    const list = Array.isArray(info) ? info : [];
    return list.find((playlist) => isLikePlaylist(playlist)) || null;
};

export const fetchUserPlaylistInfo = async (userid) => {
    const response = await get('/user/playlist', {
        pagesize: 500,
        userid,
        timestamp: Date.now()
    });
    if (response?.status !== 1) {
        throw new Error(response?.error_msg || response?.data?.error_msg || '获取歌单失败');
    }
    return response.data?.info || response.data?.lists || [];
};

const createLikePlaylist = async (userid) => {
    const response = await get('/playlist/add', {
        name: '我喜欢',
        type: 0,
        list_create_userid: userid,
        timestamp: Date.now()
    });
    if (response?.status !== 1) return '';
    const created = response.data?.info || response.data || {};
    return writeCachedLikeId(getPlaylistListId(created));
};

export const resolveLikePlaylistId = async (userid) => {
    const info = await fetchUserPlaylistInfo(userid);
    const found = findLikePlaylist(info);
    const freshId = writeCachedLikeId(getPlaylistListId(found));
    if (freshId) return freshId;
    localStorage.removeItem('like');
    return createLikePlaylist(userid);
};

export const buildPlaylistSongData = (song) => {
    const name = String(song?.name || song?.OriSongName || '').replace(/,/g, '');
    const hash = song?.hash || song?.FileHash || '';
    const albumId = song?.album_id || song?.albumId || 0;
    const mixId = song?.mixsongid || song?.album_audio_id || 0;
    return `${name}|${hash}|${albumId}|${mixId}`;
};
