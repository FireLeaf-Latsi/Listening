'use strict';

const api = window.biliApi;
const $ = (id) => document.getElementById(id);

const elements = {
  shell: $('shell'),
  roomTitle: $('roomTitle'),
  statusLine: $('statusLine'),
  statusDot: $('statusDot'),
  statusText: $('statusText'),
  accountBtn: $('accountBtn'),
  accountAvatar: $('accountAvatar'),
  accountName: $('accountName'),
  closeBtn: $('closeBtn'),
  quitBtn: $('quitBtn'),
  playBtn: $('playBtn'),
  playIcon: $('playIcon'),
  refreshBtn: $('refreshBtn'),
  muteBtn: $('muteBtn'),
  volumeSlider: $('volumeSlider'),
  volumeValue: $('volumeValue'),
  followBtn: $('followBtn'),
  chatBtn: $('chatBtn'),
  jumpBtn: $('jumpBtn'),
  settingsBtn: $('settingsBtn'),
  panel: $('panel'),
  panelTitle: $('panelTitle'),
  collapseBtn: $('collapseBtn'),
  followPane: $('followPane'),
  chatPane: $('chatPane'),
  settingsPane: $('settingsPane'),
  roomInput: $('roomInput'),
  roomGoBtn: $('roomGoBtn'),
  followHint: $('followHint'),
  followRefreshBtn: $('followRefreshBtn'),
  followList: $('followList'),
  chatRoomLabel: $('chatRoomLabel'),
  chatConn: $('chatConn'),
  chatList: $('chatList'),
  chatForm: $('chatForm'),
  chatInput: $('chatInput'),
  charCount: $('charCount'),
  sendBtn: $('sendBtn'),
  settingsAvatar: $('settingsAvatar'),
  settingsName: $('settingsName'),
  settingsLoginHint: $('settingsLoginHint'),
  loginBtn: $('loginBtn'),
  logoutBtn: $('logoutBtn'),
  alwaysOnTop: $('alwaysOnTop'),
  audio: $('audio'),
  hlsVideo: $('hlsVideo'),
  toast: $('toast')
};

const state = {
  account: { loggedIn: false, mid: 0, uname: '', face: '' },
  settings: { closeAction: 'tray', alwaysOnTop: true, volume: 0.8, muted: false, lastRoomId: null },
  room: null,
  roomGen: 0,
  panel: null,
  player: null,
  hls: null,
  audioMode: 'flv',
  audioGen: 0,
  playing: false,
  starting: false,
  userPaused: false,
  retryCount: 0,
  retryTimer: 0,
  offlineTimer: 0,
  statusText: '',
  statusType: '',
  followed: [],
  chat: {
    gen: 0,
    client: null,
    roomId: 0,
    uid: 0,
    historyLoaded: false,
    connecting: false,
    messages: []
  },
  chatSending: false,
  volumeSaveTimer: 0,
  trayTimer: 0,
  toastTimer: 0
};

/* ------------------------------------------------------------------ 小工具 */

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(promise, ms, message) {
  let timer = 0;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([Promise.resolve(promise), timeout]).finally(() => clearTimeout(timer));
}

function formatCount(value) {
  const number = Number(value) || 0;
  if (number >= 10000) return `${(number / 10000).toFixed(1)}万`;
  return String(number);
}

function showToast(message, isError = false, timeout = 2800) {
  elements.toast.textContent = message;
  elements.toast.className = `toast${isError ? ' error' : ''}`;
  elements.toast.hidden = false;
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    state.toastTimer = 0;
    elements.toast.hidden = true;
  }, timeout);
}

function setBusy(button, busy) {
  if (button) button.disabled = !!busy;
}

/* ------------------------------------------------------------------ 状态显示 */

function setStatus(text, type = '') {
  state.statusText = text;
  state.statusType = type;
  elements.statusText.textContent = text;
  elements.statusDot.className = `status-dot ${type}`.trim();
  scheduleTrayState();
}

function updatePlayButton() {
  const playing = state.playing && !state.userPaused;
  elements.playBtn.title = playing ? '暂停声音' : '播放声音';
  elements.playBtn.setAttribute('aria-label', playing ? '暂停声音' : '播放声音');
  elements.playIcon.innerHTML = playing
    ? '<path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/>'
    : '<path d="M8 5v14l11-7z" fill="currentColor"/>';
}

function updateMuteButton() {
  elements.muteBtn.textContent = state.settings.muted ? '🔇' : '🔊';
  elements.muteBtn.title = state.settings.muted ? '取消静音' : '静音';
}

function updateAccountUI() {
  const account = state.account;
  const loggedIn = !!account.loggedIn;
  elements.accountName.textContent = loggedIn ? (account.uname || '已登录') : '未登录';
  elements.accountBtn.title = loggedIn ? '打开账号设置' : '点击登录 B 站';
  if (loggedIn && account.face) {
    elements.accountAvatar.src = account.face;
    elements.accountAvatar.hidden = false;
  } else {
    elements.accountAvatar.hidden = true;
    elements.accountAvatar.removeAttribute('src');
  }
  elements.settingsName.textContent = loggedIn ? (account.uname || '已登录') : '未登录';
  elements.settingsLoginHint.textContent = loggedIn
    ? `UID ${account.mid}`
    : '支持扫码或短信验证码登录；登录后可关注、发弹幕';
  if (loggedIn && account.face) {
    elements.settingsAvatar.src = account.face;
    elements.settingsAvatar.hidden = false;
  } else {
    elements.settingsAvatar.hidden = true;
    elements.settingsAvatar.removeAttribute('src');
  }
  elements.loginBtn.hidden = loggedIn;
  elements.logoutBtn.hidden = !loggedIn;
  elements.followHint.textContent = loggedIn
    ? '正在显示关注中正在直播的直播间'
    : '登录后可查看关注的直播间';
  updateChatAuthUI();
}

function updateRoomUI() {
  const room = state.room;
  if (!room) {
    elements.roomTitle.textContent = '选择一个直播间开始收听';
    elements.roomTitle.title = '';
    elements.chatRoomLabel.textContent = '未选择直播间';
  } else {
    const title = `${room.uname || '直播间'} · ${room.title || room.roomId}`;
    elements.roomTitle.textContent = title;
    elements.roomTitle.title = title;
    elements.chatRoomLabel.textContent = `${room.uname || '直播间'} · 聊天`;
  }
  if (!elements.roomInput.value && room) elements.roomInput.value = String(room.roomId);
  updateChatAuthUI();
  scheduleTrayState();
}

function scheduleTrayState() {
  if (state.trayTimer) clearTimeout(state.trayTimer);
  state.trayTimer = setTimeout(() => {
    state.trayTimer = 0;
    api.tray.state({
      title: state.room ? (state.room.uname || state.room.title || '') : '',
      playing: !!(state.playing && !state.userPaused),
      status: state.statusText
    }).catch(() => {});
  }, 250);
}

/* ------------------------------------------------------------------ 播放音频 */

function mpegtsLib() {
  return window.mpegts && typeof window.mpegts.createPlayer === 'function' ? window.mpegts : null;
}

function activeMedia() {
  return state.audioMode === 'hls' ? elements.hlsVideo : elements.audio;
}

function applyMediaSettings() {
  for (const media of [elements.audio, elements.hlsVideo]) {
    media.volume = state.settings.volume;
    media.muted = !!state.settings.muted;
  }
}

function destroyPlayer() {
  const player = state.player;
  state.player = null;
  if (player) {
    for (const method of ['pause', 'unload', 'detachMediaElement', 'destroy']) {
      try { if (typeof player[method] === 'function') player[method](); } catch { /* ignore */ }
    }
  }
  const hls = state.hls;
  state.hls = null;
  if (hls) {
    for (const method of ['stopLoad', 'detachMedia', 'destroy']) {
      try { if (typeof hls[method] === 'function') hls[method](); } catch { /* ignore */ }
    }
  }
  state.audioMode = 'flv';
  for (const media of [elements.audio, elements.hlsVideo]) {
    try {
      media.pause();
      media.removeAttribute('src');
      media.load();
    } catch { /* ignore */ }
  }
}

function clearAudioRetry() {
  if (state.retryTimer) clearTimeout(state.retryTimer);
  state.retryTimer = 0;
}

function clearOfflineWatch() {
  if (state.offlineTimer) clearTimeout(state.offlineTimer);
  state.offlineTimer = 0;
}

function failureMessage(error) {
  const text = error?.message || String(error || '');
  if (!text || text === '{}') return '操作失败，请稍后重试';
  return text;
}

function errorFromResult(result, fallback) {
  const error = new Error(result?.error || fallback || '操作失败');
  if (result && result.code !== undefined) error.code = result.code;
  return error;
}

function scheduleAudioRetry(message) {
  if (!state.room || state.userPaused) return;
  clearAudioRetry();
  state.playing = false;
  state.starting = false;
  updatePlayButton();
  state.retryCount += 1;
  if (state.retryCount > 3) {
    setStatus(`${message}（已停止自动重试）`, 'err');
    return;
  }
  const delay = state.retryCount === 1 ? 2000 : (state.retryCount === 2 ? 6000 : 12000);
  setStatus(`${message}，${Math.round(delay / 1000)} 秒后重试`, 'err');
  const roomId = state.room.roomId;
  state.retryTimer = setTimeout(() => {
    state.retryTimer = 0;
    if (state.room && state.room.roomId === roomId && !state.userPaused) {
      startAudio(state.room, true).catch(() => {});
    }
  }, delay);
}

async function startAudio(room, isRetry = false) {
  if (!room) return false;
  clearAudioRetry();
  const gen = ++state.audioGen;
  state.starting = true;
  state.playing = false;
  state.userPaused = false;
  destroyPlayer();
  updatePlayButton();
  if (!isRetry) setStatus(`正在连接 ${room.uname || '直播间'} 音频…`, 'busy');

  try {
    const result = await api.audio.url(room.roomId);
    if (gen !== state.audioGen) return false;
    if (!result || result.ok === false) throw errorFromResult(result, '获取音频地址失败');
    const mode = result.mode === 'hls' ? 'hls' : 'flv';
    let startupPromise;

    if (mode === 'hls') {
      const Hls = window.Hls;
      if (!Hls || (typeof Hls.isSupported === 'function' && !Hls.isSupported())) {
        throw new Error('当前环境不支持 HLS 音频回退');
      }
      const source = (result.hlsUrls || [])[0];
      if (!source) throw new Error('没有可用的 HLS 音频地址');
      state.audioMode = 'hls';
      const hls = new Hls({
        enableWorker: false,
        lowLatencyMode: true,
        backBufferLength: 30,
        maxBufferLength: 30
      });
      state.hls = hls;
      hls.on(Hls.Events.ERROR, (event, data) => {
        if (gen === state.audioGen && data?.fatal && !state.starting) {
          scheduleAudioRetry('HLS 音频流中断');
        }
      });
      await withTimeout(new Promise((resolve, reject) => {
        let settled = false;
        let timer = 0;
        const cleanup = () => {
          if (timer) clearTimeout(timer);
          hls.off(Hls.Events.MANIFEST_PARSED, onParsed);
          hls.off(Hls.Events.ERROR, onError);
        };
        const onParsed = () => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve();
        };
        const onError = (event, data) => {
          if (settled || !data?.fatal) return;
          settled = true;
          cleanup();
          reject(new Error('HLS 音频流加载失败'));
        };
        timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error('HLS 音频启动超时'));
        }, 9000);
        hls.on(Hls.Events.MANIFEST_PARSED, onParsed);
        hls.on(Hls.Events.ERROR, onError);
        hls.attachMedia(elements.hlsVideo);
        hls.loadSource(source);
      }), 10000, 'HLS 音频启动超时');
      if (gen !== state.audioGen) return false;
      elements.hlsVideo.volume = state.settings.volume;
      elements.hlsVideo.muted = state.settings.muted;
      startupPromise = elements.hlsVideo.play();
    } else {
      const lib = mpegtsLib();
      if (!lib || (typeof lib.isSupported === 'function' && !lib.isSupported())) {
        throw new Error('当前环境不支持音频流解封装');
      }
      try {
        if (lib.LoggingControl) {
          lib.LoggingControl.enableAll = false;
          lib.LoggingControl.enableDebug = false;
          lib.LoggingControl.enableVerbose = false;
        }
      } catch { /* ignore */ }
      state.audioMode = 'flv';
      const player = lib.createPlayer(
        { type: 'flv', isLive: true, url: result.url, cors: true },
        {
          enableWorker: false,
          enableStashBuffer: false,
          stashInitialSize: 128,
          autoCleanupSourceBuffer: true,
          autoCleanupMaxBackwardDuration: 8,
          autoCleanupMinBackwardDuration: 2,
          lazyLoad: false,
          fixAudioTimestampGap: true
        }
      );
      if (gen !== state.audioGen) {
        try { player.destroy(); } catch { /* ignore */ }
        return false;
      }
      state.player = player;

      player.on(lib.Events.MEDIA_INFO, (info) => {
        if (gen !== state.audioGen) return;
        if (!info || !info.hasAudio || info.hasVideo) {
          scheduleAudioRetry('音频轨校验失败');
        }
      });
      player.on(lib.Events.ERROR, () => {
        if (gen === state.audioGen && !state.starting) {
          scheduleAudioRetry('音频流中断');
        }
      });

      player.attachMediaElement(elements.audio);
      elements.audio.volume = state.settings.volume;
      elements.audio.muted = state.settings.muted;
      player.load();
      startupPromise = player.play();
    }

    try {
      await withTimeout(startupPromise, 9000, '音频启动超时');
    } catch (error) {
      if (error?.name === 'NotAllowedError') {
        state.starting = false;
        state.playing = false;
        state.userPaused = true;
        setStatus('浏览器阻止了自动播放，请点播放按钮', 'err');
        updatePlayButton();
        return false;
      }
      throw error;
    }
    if (gen !== state.audioGen) return false;
    const media = activeMedia();
    if (media.paused) {
      try { await withTimeout(media.play(), 5000, '音频启动超时'); } catch { /* player.play 已足够 */ }
    }
    if (gen !== state.audioGen) return false;

    state.starting = false;
    state.playing = true;
    state.userPaused = false;
    state.retryCount = 0;
    setStatus(mode === 'hls' ? '正在播放直播声音（HLS 回退）' : '正在播放直播声音', 'live');
    updatePlayButton();
    return true;
  } catch (error) {
    if (gen !== state.audioGen) return false;
    state.starting = false;
    state.playing = false;
    destroyPlayer();
    updatePlayButton();
    scheduleAudioRetry(failureMessage(error));
    return false;
  }
}

function pauseAudio() {
  state.audioGen += 1;
  clearAudioRetry();
  state.userPaused = true;
  state.playing = false;
  state.starting = false;
  // 先暂停实际媒体元素，再销毁播放器，确保按钮点击一定立即静音。
  try { elements.audio.pause(); } catch { /* ignore */ }
  try { elements.hlsVideo.pause(); } catch { /* ignore */ }
  destroyPlayer();
  setStatus('声音已暂停', '');
  updatePlayButton();
  scheduleTrayState();
}

async function resumeAudio() {
  if (!state.room) {
    openPanel('follow');
    return;
  }
  state.userPaused = false;
  state.retryCount = 0;
  await startAudio(state.room);
}

async function refreshAudio() {
  if (!state.room) {
    showToast('请先选择直播间');
    return;
  }
  state.userPaused = false;
  state.retryCount = 0;
  await startAudio(state.room);
}

async function togglePlay() {
  if (!state.room) {
    openPanel('follow');
    return;
  }
  const media = activeMedia();
  if (state.starting || (state.playing && !state.userPaused) || (media && !media.paused)) {
    pauseAudio();
  } else {
    await resumeAudio();
  }
}

/* ------------------------------------------------------------------ 房间切换 */

async function scheduleOfflineWatch() {
  clearOfflineWatch();
  if (!state.room) return;
  const roomId = state.room.roomId;
  state.offlineTimer = setTimeout(async () => {
    state.offlineTimer = 0;
    if (!state.room || state.room.roomId !== roomId) return;
    try {
      const result = await api.room.get(roomId);
      if (!result || result.ok === false) {
        scheduleOfflineWatch();
        return;
      }
      state.room = result.room;
      updateRoomUI();
      if (state.room.liveStatus === 1) {
        await startAudio(state.room);
        connectChat();
      } else {
        scheduleOfflineWatch();
      }
    } catch {
      scheduleOfflineWatch();
    }
  }, 30000);
}

async function switchRoom(inputId, { fromPanel = null } = {}) {
  const roomId = String(inputId || '').trim();
  if (!/^\d+$/.test(roomId)) {
    showToast('请输入数字直播间号', true);
    return;
  }
  const gen = ++state.roomGen;
  clearOfflineWatch();
  clearAudioRetry();
  state.audioGen += 1;
  state.room = null;
  state.userPaused = true;
  destroyPlayer();
  clearChat();
  state.playing = false;
  state.starting = true;
  state.userPaused = false;
  state.retryCount = 0;
  state.chat.roomId = 0;
  updateRoomUI();
  updatePlayButton();
  setStatus('正在加载直播间信息…', 'busy');
  setButtonsBusy(true);

  try {
    const result = await api.room.get(roomId);
    if (gen !== state.roomGen) return;
    if (!result || result.ok === false) throw errorFromResult(result, '直播间信息获取失败');
    state.room = result.room;
    state.chat.roomId = result.room.roomId;
    updateRoomUI();
    api.settings.set({ lastRoomId: result.room.roomId }).catch(() => {});

    if (result.room.liveStatus !== 1) {
      state.starting = false;
      updatePlayButton();
      setStatus(result.room.liveStatus === 2 ? '直播轮播中' : '直播尚未开始', 'err');
      scheduleOfflineWatch();
    } else {
      await startAudio(result.room);
    }
    if (gen !== state.roomGen) return;
    if (result.room.liveStatus === 1) {
      connectChat();
    }
    if (fromPanel === 'follow') closePanel();
  } catch (error) {
    if (gen !== state.roomGen) return;
    state.starting = false;
    state.playing = false;
    setStatus(failureMessage(error), 'err');
    updatePlayButton();
    showToast(failureMessage(error), true);
  } finally {
    if (gen === state.roomGen) setButtonsBusy(false);
    scheduleTrayState();
  }
}

function setButtonsBusy(busy) {
  elements.playBtn.disabled = busy;
  elements.refreshBtn.disabled = busy;
}

/* ------------------------------------------------------------------ 关注列表 */

function renderFollowList() {
  elements.followList.innerHTML = '';
  if (!state.account.loggedIn) {
    const hint = document.createElement('div');
    hint.className = 'empty-hint';
    hint.textContent = '登录 B 站账号后，这里会显示你关注的、正在直播的直播间。';
    elements.followList.appendChild(hint);
    return;
  }
  if (!state.followed.length) {
    const hint = document.createElement('div');
    hint.className = 'empty-hint';
    hint.textContent = '关注的直播间当前没有在直播。';
    elements.followList.appendChild(hint);
    return;
  }
  for (const room of state.followed) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `room-card${state.room && state.room.roomId === room.roomId ? ' current' : ''}`;
    card.title = room.title || '';
    const img = document.createElement('img');
    img.src = room.face || room.cover || '';
    img.alt = '';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    const copy = document.createElement('div');
    copy.className = 'room-card-copy';
    const name = document.createElement('div');
    name.className = 'room-card-name';
    name.textContent = room.uname || `直播间 ${room.roomId}`;
    const title = document.createElement('div');
    title.className = 'room-card-title';
    title.textContent = room.title || '';
    copy.append(name, title);
    const meta = document.createElement('div');
    meta.className = 'room-card-meta';
    meta.textContent = room.online ? `${formatCount(room.online)} 在线` : (room.area || '直播中');
    card.append(img, copy, meta);
    card.addEventListener('click', () => switchRoom(room.roomId, { fromPanel: 'follow' }));
    elements.followList.appendChild(card);
  }
}

async function loadFollowed() {
  if (!state.account.loggedIn) {
    state.followed = [];
    renderFollowList();
    return;
  }
  setBusy(elements.followRefreshBtn, true);
  elements.followHint.textContent = '正在获取关注列表…';
  try {
    const result = await api.followed.list();
    if (!result || result.ok === false) throw errorFromResult(result, '获取关注列表失败');
    state.followed = result.rooms || [];
    elements.followHint.textContent = state.followed.length
      ? `关注中正在直播：${state.followed.length} 个`
      : '关注的直播间当前没有在直播';
    renderFollowList();
  } catch (error) {
    state.followed = [];
    elements.followHint.textContent = failureMessage(error);
    renderFollowList();
    if (error?.code === -101) refreshAccount();
  } finally {
    setBusy(elements.followRefreshBtn, false);
  }
}

/* ------------------------------------------------------------------ 聊天和弹幕 */

function decompressDeflate(bytes) {
  return new Promise((resolve, reject) => {
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
      new Response(stream).arrayBuffer().then(resolve, reject);
    } catch (error) {
      reject(error);
    }
  });
}

class DanmakuClient {
  constructor({ roomId, uid, token, hostList, onPacket, onStatus }) {
    this.roomId = roomId;
    this.uid = uid;
    this.token = token;
    this.hostList = hostList || [];
    this.onPacket = onPacket;
    this.onStatus = onStatus;
    this.hostIndex = 0;
    this.attempt = 0;
    this.stopped = false;
    this.ws = null;
    this.heartbeat = 0;
    this.reconnectTimer = 0;
    this.queue = Promise.resolve();
    this.encoder = new TextEncoder();
  }

  packet(op, body = '') {
    const payload = this.encoder.encode(body);
    const buffer = new ArrayBuffer(16 + payload.length);
    const view = new DataView(buffer);
    view.setUint32(0, buffer.byteLength);
    view.setUint16(4, 16);
    view.setUint16(6, 1);
    view.setUint32(8, op);
    view.setUint32(12, 1);
    new Uint8Array(buffer).set(payload, 16);
    return buffer;
  }

  connect() {
    if (this.stopped || !this.hostList.length) {
      this.onStatus('error');
      return;
    }
    const host = this.hostList[this.hostIndex % this.hostList.length];
    const port = host.wss_port || host.port || 443;
    let ws;
    try {
      ws = new WebSocket(`wss://${host.host}:${port}/sub`);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => {
      if (this.stopped) return;
      this.onStatus('connected');
      ws.send(this.packet(7, JSON.stringify({
        uid: this.uid,
        roomid: Number(this.roomId),
        protover: 2,
        platform: 'web',
        type: 2,
        key: this.token
      })));
      this.heartbeat = setInterval(() => {
        try { if (ws.readyState === WebSocket.OPEN) ws.send(this.packet(2, '')); } catch { /* ignore */ }
      }, 30000);
    };
    ws.onmessage = (event) => {
      if (this.stopped) return;
      this.queue = this.queue
        .then(() => this.parse(event.data))
        .catch(() => {});
    };
    ws.onerror = () => {
      if (!this.stopped) this.onStatus('reconnecting');
    };
    ws.onclose = () => {
      if (this.heartbeat) clearInterval(this.heartbeat);
      this.heartbeat = 0;
      this.ws = null;
      if (!this.stopped) this.scheduleReconnect();
    };
  }

  scheduleReconnect() {
    if (this.stopped || this.reconnectTimer) return;
    this.attempt += 1;
    this.hostIndex += 1;
    const delay = Math.min(20000, 1500 + this.attempt * 2500);
    this.onStatus('reconnecting');
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = 0;
      this.connect();
    }, delay);
  }

  async parse(buffer, depth = 0) {
    if (depth > 2 || !buffer) return;
    const bytes = new Uint8Array(buffer);
    let offset = 0;
    while (offset + 16 <= bytes.length) {
      const view = new DataView(bytes.buffer, bytes.byteOffset + offset, bytes.byteLength - offset);
      const total = view.getUint32(0);
      const header = view.getUint16(4);
      const version = view.getUint16(6);
      const op = view.getUint32(8);
      if (total < header || header < 16 || offset + total > bytes.length) break;
      const body = bytes.slice(offset + header, offset + total);
      offset += total;

      if (version === 2) {
        try {
          const inflated = await decompressDeflate(body);
          await this.parse(inflated, depth + 1);
        } catch { /* 单包解压失败不终止连接 */ }
      } else if (version === 3) {
        try {
          const stream = new Blob([body]).stream().pipeThrough(new DecompressionStream('brotli'));
          const inflated = await new Response(stream).arrayBuffer();
          await this.parse(inflated, depth + 1);
        } catch { /* 当前请求 protover=2；收到不支持的压缩格式时忽略该包 */ }
      } else if (op === 5) {
        try {
          const data = JSON.parse(new TextDecoder().decode(body));
          this.onPacket(data);
        } catch { /* 忽略非 JSON 包 */ }
      } else if (op === 8) {
        try {
          const data = JSON.parse(new TextDecoder().decode(body));
          if (data.code === 0) {
            this.attempt = 0;
            this.onStatus('ready');
          } else {
            this.onStatus('error');
          }
        } catch { /* ignore */ }
      }
    }
  }

  stop() {
    this.stopped = true;
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = 0;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = 0;
    try { if (this.ws) this.ws.close(); } catch { /* ignore */ }
    this.ws = null;
  }
}

function chatEmptyHint(text) {
  elements.chatList.innerHTML = '';
  const hint = document.createElement('div');
  hint.className = 'empty-hint';
  hint.textContent = text;
  elements.chatList.appendChild(hint);
}

function scrollChat() {
  const list = elements.chatList;
  const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 48;
  if (nearBottom) list.scrollTop = list.scrollHeight;
}

function appendChatDom(item, scroll = true) {
  const list = elements.chatList;
  const empty = list.querySelector('.empty-hint');
  if (empty) empty.remove();
  const row = document.createElement('div');
  row.className = `chat-msg${item.type ? ` ${item.type}` : ''}`;
  if (item.type === 'system' || item.type === 'gift' || item.type === 'history') {
    if (item.type === 'gift') row.classList.remove('history');
    row.textContent = item.text || '';
  } else {
    const user = document.createElement('span');
    user.className = 'chat-user';
    user.textContent = `${item.user || '匿名'}：`;
    row.append(user, document.createTextNode(item.text || ''));
  }
  list.appendChild(row);
  while (list.children.length > 220) list.removeChild(list.firstElementChild);
  if (scroll) scrollChat();
}

function appendChat(item, scroll = true) {
  state.chat.messages.push(item);
  if (state.chat.messages.length > 220) {
    state.chat.messages.splice(0, state.chat.messages.length - 220);
  }
  if (state.panel === 'chat' && document.visibilityState !== 'hidden') appendChatDom(item, scroll);
}

function renderChat(scroll = true) {
  // 窗口隐藏到托盘时只记录消息，不做 DOM 渲染；重新显示后再一次性渲染。
  if (document.visibilityState === 'hidden') return;
  elements.chatList.innerHTML = '';
  if (!state.chat.messages.length) {
    chatEmptyHint(state.chat.roomId ? '暂无聊天消息' : '请先在「关注」里选择直播间');
    return;
  }
  for (const item of state.chat.messages) appendChatDom(item, false);
  if (scroll) elements.chatList.scrollTop = elements.chatList.scrollHeight;
}

function parseDanmaku(packet) {
  const cmd = String(packet.cmd || '');
  if (cmd.startsWith('DANMU_MSG')) {
    const info = packet.info || [];
    const extraText = info[0]?.[15]?.extra;
    let extra = null;
    if (extraText) {
      try { extra = JSON.parse(extraText); } catch { /* ignore */ }
    }
    const user = info[2]?.[1] || info[0]?.[15]?.user?.base?.name || '';
    const uid = Number(info[2]?.[0] || info[0]?.[15]?.user?.uid || 0);
    const text = info[1] || extra?.content || '';
    if (!text) return null;
    const isSelf = !!(state.account.loggedIn && uid && uid === state.account.mid) || !!extra?.send_from_me;
    return { type: isSelf ? 'danmu self' : 'danmu', user, text };
  }
  if (cmd === 'SEND_GIFT') {
    const data = packet.data || {};
    const text = `${data.uname || '有人'} 投喂 ${data.giftName || '礼物'} ×${data.num || 1}`;
    return { type: 'gift', text };
  }
  if (cmd.startsWith('INTERACT_WORD')) {
    const data = packet.data || {};
    if (!data.uname) return null;
    const action = data.msg_type === 1 ? '进入直播间' : (data.msg_type === 2 ? '关注了主播' : '来了');
    return { type: 'system', text: `${data.uname} ${action}` };
  }
  if (cmd === 'SUPER_CHAT_MESSAGE') {
    const data = packet.data || {};
    const user = data.user_info?.uname || '';
    const text = data.message || '';
    if (text) return { type: 'danmu', user: user || '醒目留言', text: `【SC】${text}` };
  }
  return null;
}

function setChatConn(text, cls = '') {
  elements.chatConn.textContent = text;
  elements.chatConn.className = `chat-conn ${cls}`.trim();
}

function updateChatAuthUI() {
  const loggedIn = !!state.account.loggedIn;
  const hasRoom = !!state.room;
  elements.chatInput.disabled = !(loggedIn && hasRoom);
  elements.sendBtn.disabled = !(loggedIn && hasRoom) || state.chatSending;
  elements.chatInput.placeholder = !loggedIn
    ? '登录后可发送弹幕'
    : (!hasRoom ? '先选择直播间' : '输入弹幕，回车发送（长度按 B 站服务器规则）');
}

function clearChat() {
  state.chat.gen += 1;
  if (state.chat.client) state.chat.client.stop();
  state.chat.client = null;
  state.chat.roomId = 0;
  state.chat.uid = 0;
  state.chat.historyLoaded = false;
  state.chat.connecting = false;
  state.chat.messages = [];
  setChatConn('未连接');
  elements.chatList.innerHTML = '';
}

async function connectChat({ preserveMessages = false, force = false } = {}) {
  const room = state.room;
  if (!room) {
    if (state.panel === 'chat') renderChat();
    return;
  }
  const uid = state.account.loggedIn ? state.account.mid : 0;
  if (!force && state.chat.client && state.chat.roomId === room.roomId && state.chat.uid === uid) {
    if (state.panel === 'chat') renderChat();
    return;
  }
  if (!force && state.chat.connecting && state.chat.roomId === room.roomId && state.chat.uid === uid) {
    return;
  }

  const preserve = !!(preserveMessages && state.chat.roomId === room.roomId);
  if (state.chat.client) state.chat.client.stop();
  state.chat.client = null;
  state.chat.gen += 1;
  const gen = ++state.chat.gen;
  if (!preserve) {
    state.chat.messages = [];
    state.chat.historyLoaded = false;
  }
  state.chat.roomId = room.roomId;
  state.chat.uid = uid;
  state.chat.connecting = true;
  setChatConn('连接中…', '');
  if (state.panel === 'chat') renderChat(false);

  try {
    const tasks = [api.danmaku.info(room.roomId)];
    if (!state.chat.historyLoaded) tasks.push(api.danmaku.history(room.roomId));
    const results = await Promise.all(tasks);
    if (gen !== state.chat.gen) return;

    const infoResult = results[0];
    const historyResult = results[1];
    if (historyResult && historyResult.ok && Array.isArray(historyResult.items)) {
      for (const item of historyResult.items) {
        appendChat({ type: 'history', text: `${item.user || '匿名'}：${item.text}` }, false);
      }
      state.chat.historyLoaded = true;
    }
    if (!infoResult || infoResult.ok === false) throw errorFromResult(infoResult, '弹幕服务器信息获取失败');
    const info = infoResult.info || {};
    if (!info.token || !info.hostList || !info.hostList.length) {
      throw new Error('弹幕服务器暂不可用');
    }

    if (state.panel === 'chat') renderChat(false);
    const client = new DanmakuClient({
      roomId: room.roomId,
      uid,
      token: info.token,
      hostList: info.hostList,
      onPacket: (packet) => {
        if (gen !== state.chat.gen) return;
        const item = parseDanmaku(packet);
        if (item) appendChat(item);
      },
      onStatus: (status) => {
        if (gen !== state.chat.gen) return;
        if (status === 'ready') setChatConn('已连接', 'ready');
        else if (status === 'connected') setChatConn('认证中…', '');
        else if (status === 'reconnecting') setChatConn('重连中…', '');
        else if (status === 'error') setChatConn('连接异常', 'err');
      }
    });
    state.chat.client = client;
    client.connect();
    updateChatAuthUI();
  } catch (error) {
    if (gen !== state.chat.gen) return;
    setChatConn(failureMessage(error), 'err');
    if (state.panel === 'chat') {
      if (!state.chat.messages.length) chatEmptyHint(failureMessage(error));
    }
    state.chat.client = null;
  } finally {
    if (gen === state.chat.gen) state.chat.connecting = false;
  }
}

async function sendDanmaku() {
  if (state.chatSending) return;
  if (!state.account.loggedIn) {
    showToast('请先登录 B 站账号');
    openPanel('settings');
    return;
  }
  if (!state.room) {
    showToast('请先选择一个直播间');
    return;
  }
  const text = elements.chatInput.value.trim();
  if (!text) return;
  state.chatSending = true;
  elements.sendBtn.disabled = true;
  try {
    const result = await api.danmaku.send(state.room.roomId, text);
    if (!result || result.ok === false) throw errorFromResult(result, '弹幕发送失败');
    elements.chatInput.value = '';
    updateCharCount();
    showToast('弹幕已发送');
  } catch (error) {
    showToast(failureMessage(error), true);
    if (error?.code === -101) refreshAccount();
  } finally {
    state.chatSending = false;
    updateChatAuthUI();
  }
}

function updateCharCount() {
  elements.charCount.textContent = `${elements.chatInput.value.length}`;
}

/* ------------------------------------------------------------------ 面板与设置 */

function resizeWindow(height) {
  api.ui.resize(height).catch(() => {});
}

function setPanelHeader(title) {
  elements.panelTitle.textContent = title;
}

function closePanel() {
  state.panel = null;
  elements.panel.hidden = true;
  elements.followBtn.classList.remove('active');
  elements.chatBtn.classList.remove('active');
  elements.settingsBtn.classList.remove('active');
  resizeWindow(124);
}

function openPanel(name) {
  if (state.panel === name) {
    closePanel();
    return;
  }
  state.panel = name;
  elements.panel.hidden = false;
  elements.followPane.hidden = name !== 'follow';
  elements.chatPane.hidden = name !== 'chat';
  elements.settingsPane.hidden = name !== 'settings';
  elements.followBtn.classList.toggle('active', name === 'follow');
  elements.chatBtn.classList.toggle('active', name === 'chat');
  elements.settingsBtn.classList.toggle('active', name === 'settings');
  resizeWindow(650);

  if (name === 'follow') {
    setPanelHeader('关注直播');
    loadFollowed();
  } else if (name === 'chat') {
    setPanelHeader('直播间聊天');
    if (state.room) {
      renderChat();
      connectChat({ preserveMessages: true });
    } else {
      chatEmptyHint('请先在「关注」里选择直播间');
    }
  } else if (name === 'settings') {
    setPanelHeader('设置');
    updateAccountUI();
    syncSettingsUI();
  }
}

function syncSettingsUI() {
  const value = state.settings.closeAction;
  for (const radio of document.querySelectorAll('input[name="closeAction"]')) {
    radio.checked = radio.value === value;
  }
  elements.alwaysOnTop.checked = !!state.settings.alwaysOnTop;
  elements.volumeSlider.value = String(state.settings.volume);
  elements.volumeValue.textContent = `${Math.round(state.settings.volume * 100)}%`;
  applyMediaSettings();
  updateMuteButton();
}

function saveVolumeDebounced() {
  if (state.volumeSaveTimer) clearTimeout(state.volumeSaveTimer);
  state.volumeSaveTimer = setTimeout(() => {
    state.volumeSaveTimer = 0;
    api.settings.set({ volume: state.settings.volume, muted: state.settings.muted }).catch(() => {});
  }, 250);
}

/* ------------------------------------------------------------------ 账号 */

async function refreshAccount(force = false) {
  try {
    const result = await api.account.get();
    if (result && result.ok !== false && result.account) {
      state.account = result.account;
      updateAccountUI();
      if (state.panel === 'follow') loadFollowed();
      if (state.room) {
        connectChat({ preserveMessages: true, force: true });
      }
      return state.account;
    }
  } catch { /* ignore */ }
  return state.account;
}

function handleAccountChanged(account) {
  if (!account) return;
  state.account = account;
  updateAccountUI();
  if (state.panel === 'follow') loadFollowed();
  if (state.room) {
    connectChat({ preserveMessages: true, force: true });
  }
}

/* ------------------------------------------------------------------ 事件绑定 */

function bindEvents() {
  elements.playBtn.addEventListener('click', () => togglePlay());
  elements.refreshBtn.addEventListener('click', () => refreshAudio());
  elements.followBtn.addEventListener('click', () => openPanel('follow'));
  elements.chatBtn.addEventListener('click', () => openPanel('chat'));
  elements.settingsBtn.addEventListener('click', () => openPanel('settings'));
  elements.jumpBtn.addEventListener('click', async () => {
    if (!state.room) {
      showToast('请先选择直播间');
      return;
    }
    try {
      const result = await api.app.openRoom(state.room.roomId);
      if (result && result.ok === false) throw errorFromResult(result, '打开直播间失败');
    } catch (error) {
      showToast(failureMessage(error), true);
    }
  });
  elements.collapseBtn.addEventListener('click', () => closePanel());
  elements.accountBtn.addEventListener('click', () => {
    if (state.account.loggedIn) openPanel('settings');
    else login();
  });
  elements.closeBtn.addEventListener('click', () => api.ui.close());
  elements.quitBtn.addEventListener('click', () => api.app.quit());

  elements.muteBtn.addEventListener('click', () => {
    state.settings.muted = !state.settings.muted;
    applyMediaSettings();
    updateMuteButton();
    saveVolumeDebounced();
  });
  elements.volumeSlider.addEventListener('input', () => {
    const value = Number(elements.volumeSlider.value);
    state.settings.volume = Math.min(1, Math.max(0, value));
    applyMediaSettings();
    elements.volumeValue.textContent = `${Math.round(state.settings.volume * 100)}%`;
    saveVolumeDebounced();
  });

  elements.roomGoBtn.addEventListener('click', () => switchRoom(elements.roomInput.value, { fromPanel: 'follow' }));
  elements.roomInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') switchRoom(elements.roomInput.value, { fromPanel: 'follow' });
  });
  elements.followRefreshBtn.addEventListener('click', () => loadFollowed());

  elements.chatForm.addEventListener('submit', (event) => {
    event.preventDefault();
    sendDanmaku();
  });
  elements.chatInput.addEventListener('input', updateCharCount);
  elements.chatInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendDanmaku();
    }
  });

  elements.loginBtn.addEventListener('click', () => login());
  elements.logoutBtn.addEventListener('click', () => logout());
  for (const radio of document.querySelectorAll('input[name="closeAction"]')) {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      state.settings.closeAction = radio.value;
      api.settings.set({ closeAction: radio.value }).catch(() => {});
    });
  }
  elements.alwaysOnTop.addEventListener('change', () => {
    state.settings.alwaysOnTop = elements.alwaysOnTop.checked;
    api.settings.set({ alwaysOnTop: state.settings.alwaysOnTop }).catch(() => {});
  });

  for (const media of [elements.audio, elements.hlsVideo]) {
    media.addEventListener('playing', () => {
      if (media !== activeMedia() || state.userPaused || state.starting) return;
      state.playing = true;
      updatePlayButton();
    });
    media.addEventListener('pause', () => {
      if (media !== activeMedia() || state.userPaused || state.starting) return;
      state.playing = false;
      updatePlayButton();
    });
    media.addEventListener('error', () => {
      if (media !== activeMedia()) return;
      if (!state.userPaused && state.room && !state.starting) scheduleAudioRetry('音频播放失败');
    });
  }

  api.account.onChanged(handleAccountChanged);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.panel === 'chat') renderChat();
  });
  api.tray.onCommand((command) => {
    if (command === 'toggle-play') togglePlay();
    else if (command === 'refresh') refreshAudio();
  });
}

async function login() {
  try {
    const result = await api.account.login();
    if (result && result.ok === false) throw new Error(result.error || '打开登录窗口失败');
    showToast('请在弹出的窗口中扫码或使用短信验证码登录，完成后会自动返回');
  } catch (error) {
    showToast(failureMessage(error), true);
  }
}

async function logout() {
  try {
    const result = await api.account.logout();
    if (result && result.account) handleAccountChanged(result.account);
    showToast('已退出 B 站登录');
  } catch (error) {
    showToast(failureMessage(error), true);
  }
}

/* ------------------------------------------------------------------ 启动 */

async function init() {
  bindEvents();
  setStatus('准备就绪');
  updatePlayButton();
  updateChatAuthUI();
  updateCharCount();

  try {
    const [settingsResult, accountResult] = await Promise.all([
      api.settings.get(),
      api.account.get()
    ]);
    if (settingsResult && settingsResult.settings) {
      state.settings = { ...state.settings, ...settingsResult.settings };
    }
    if (accountResult && accountResult.account) {
      state.account = accountResult.account;
    }
  } catch { /* 使用默认值 */ }

  syncSettingsUI();
  updateAccountUI();
  updateRoomUI();

  const lastRoom = state.settings.lastRoomId;
  if (lastRoom) {
    switchRoom(lastRoom);
  } else if (state.account.loggedIn) {
    // 第一次启动且已登录：优先自动进入第一个关注中的直播间。
    try {
      const result = await api.followed.list();
      if (result && result.ok && result.rooms && result.rooms.length) {
        state.followed = result.rooms;
        switchRoom(result.rooms[0].roomId);
      }
    } catch { /* ignore */ }
  }
}

init().catch((error) => {
  setStatus(failureMessage(error), 'err');
});
