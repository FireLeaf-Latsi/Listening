'use strict';

const path = require('path');
const fs = require('fs');
const {
  app, BrowserWindow, Tray, Menu, ipcMain, session, nativeImage, dialog, screen, shell
} = require('electron');
const { BiliClient, BiliError, UA } = require('./lib/bili');
const { createAudioServer } = require('./lib/audio-proxy');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
// Windows/DSH 环境下 GPU 子进程的沙箱可能无法读取安装目录，导致反复崩溃并退出。
// 在 ready 之前追加，Electron 会把这个开关传给 GPU 子进程；不需要单独的启动器。
app.commandLine.appendSwitch('disable-gpu-sandbox');

const PARTITION = 'persist:bili';
// 改名后仍复用旧版本的用户目录，避免登录态和设置丢失。
(function preserveExistingUserData() {
  try {
    const appData = app.getPath('appData');
    for (const name of ['B站直播收音机', 'bili-live-widget']) {
      const candidate = path.join(appData, name);
      if (fs.existsSync(candidate) &&
          (fs.existsSync(path.join(candidate, 'config.json')) || fs.existsSync(path.join(candidate, 'Partitions')))) {
        app.setPath('userData', candidate);
        return;
      }
    }
  } catch { /* 使用 Electron 默认目录 */ }
})();
try { app.setName('Listening'); } catch { /* ignore */ }

const WINDOW_WIDTH = 384;
const COLLAPSED_HEIGHT = 124;
const DEFAULT_CONFIG = {
  closeAction: 'tray',
  alwaysOnTop: true,
  lastRoomId: null,
  volume: 0.8,
  muted: false,
  window: null
};

let mainWindow = null;
let loginWindow = null;
let loginTimer = null;
let tray = null;
let ses = null;
let bili = null;
let audioServer = null;
let config = { ...DEFAULT_CONFIG };
let saveTimer = null;
let moveTimer = null;
let isQuitting = false;
let closeDialogOpen = false;
let panelBottomAnchor = null;
let trayState = { title: '', playing: false, status: '' };

function configFile() {
  return path.join(app.getPath('userData'), 'config.json');
}

function loadConfig() {
  try {
    const parsed = JSON.parse(fs.readFileSync(configFile(), 'utf8'));
    config = { ...DEFAULT_CONFIG, ...parsed, window: parsed.window || null };
  } catch {
    config = { ...DEFAULT_CONFIG };
  }
  if (!['tray', 'exit', 'ask'].includes(config.closeAction)) config.closeAction = 'tray';
  if (!Number.isFinite(Number(config.volume))) config.volume = 0.8;
  config.volume = Math.min(1, Math.max(0, Number(config.volume)));
  config.muted = !!config.muted;
  config.alwaysOnTop = config.alwaysOnTop !== false;
}

function saveConfig() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  try {
    const target = configFile();
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const temporary = `${target}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(config, null, 2), 'utf8');
    fs.renameSync(temporary, target);
  } catch { /* 配置写入失败不影响主功能 */ }
}

function scheduleSave(delay = 600) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(saveConfig, delay);
}

function rememberWindowBounds() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isVisible()) return;
  const bounds = mainWindow.getBounds();
  // 记录收起状态下控制条的位置；展开面板时窗口向上增长，不能把面板顶部的 y 当成控件位置。
  config.window = {
    x: bounds.x,
    y: bounds.y + bounds.height - COLLAPSED_HEIGHT,
    height: COLLAPSED_HEIGHT
  };
  scheduleSave(1000);
}

function chooseInitialBounds() {
  const primary = screen.getPrimaryDisplay().workArea;
  const saved = config.window;
  if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
    // 兼容 1.2.0 之前保存的展开状态窗口位置。
    const savedY = Number(saved.height) > COLLAPSED_HEIGHT
      ? saved.y + Number(saved.height) - COLLAPSED_HEIGHT
      : saved.y;
    const visible = screen.getAllDisplays().some((display) => {
      const area = display.workArea;
      return saved.x >= area.x - 40 && saved.x < area.x + area.width - 60 &&
        savedY >= area.y - 20 && savedY < area.y + area.height - 60;
    });
    if (visible) return { x: saved.x, y: savedY, width: WINDOW_WIDTH, height: COLLAPSED_HEIGHT };
  }
  return {
    x: Math.max(primary.x + 16, primary.x + primary.width - WINDOW_WIDTH - 24),
    y: Math.max(primary.y + 16, primary.y + primary.height - 150),
    width: WINDOW_WIDTH,
    height: COLLAPSED_HEIGHT
  };
}

function notifyAccount(account) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('account:changed', account);
  }
  updateTray();
}

function updateTray() {
  if (!tray) return;
  const title = trayState.title ? ` · ${trayState.title}` : '';
  const state = trayState.playing ? ' · 播放中' : (trayState.status ? ` · ${trayState.status}` : '');
  tray.setToolTip(`B站直播收音机${title}${state}`);
  const visible = mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible();
  tray.setContextMenu(Menu.buildFromTemplate([
    {
      label: visible ? '隐藏小控件' : '显示小控件',
      click: () => toggleWindow()
    },
    { type: 'separator' },
    {
      label: trayState.playing ? '暂停声音' : '继续播放',
      click: () => sendToRenderer('tray:command', 'toggle-play')
    },
    {
      label: '刷新音频流',
      click: () => sendToRenderer('tray:command', 'refresh')
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => quitApp()
    }
  ]));
}

function sendToRenderer(channel, ...args) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.webContents.isLoading()) {
    mainWindow.webContents.once('did-finish-load', () => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, ...args);
    });
    return;
  }
  mainWindow.webContents.send(channel, ...args);
}

function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.show();
  mainWindow.focus();
  updateTray();
}

function hideWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.hide();
  updateTray();
}

function toggleWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible()) hideWindow();
  else showWindow();
}

function quitApp() {
  isQuitting = true;
  if (saveTimer) clearTimeout(saveTimer);
  saveConfig();
  if (loginTimer) clearInterval(loginTimer);
  if (loginWindow && !loginWindow.isDestroyed()) loginWindow.destroy();
  if (audioServer) {
    try { audioServer.close(); } catch { /* ignore */ }
  }
  app.quit();
}

function applyAlwaysOnTop() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.setAlwaysOnTop(!!config.alwaysOnTop, 'floating');
}

function handleWindowClose(event) {
  if (isQuitting) return;
  if (config.closeAction === 'exit') {
    isQuitting = true;
    app.quit();
    return;
  }
  event.preventDefault();
  if (config.closeAction === 'tray') {
    hideWindow();
    return;
  }
  if (closeDialogOpen) return;
  closeDialogOpen = true;
  dialog.showMessageBox(mainWindow, {
    type: 'question',
    title: '关闭 B站直播收音机',
    message: '希望如何处理关闭操作？',
    detail: '选择“最小化到托盘”后，声音会继续在后台播放；选择“退出”会结束软件。',
    buttons: ['最小化到托盘', '退出软件', '取消'],
    defaultId: 0,
    cancelId: 2,
    noLink: true
  }).then((result) => {
    closeDialogOpen = false;
    if (result.response === 0) {
      hideWindow();
    } else if (result.response === 1) {
      isQuitting = true;
      app.quit();
    }
  }).catch(() => { closeDialogOpen = false; });
}

function openLoginWindow() {
  if (loginWindow && !loginWindow.isDestroyed()) {
    loginWindow.show();
    loginWindow.focus();
    return;
  }
  showWindow();
  loginWindow = new BrowserWindow({
    width: 560,
    height: 760,
    minWidth: 460,
    minHeight: 620,
    parent: mainWindow,
    title: '登录 B 站（支持扫码 / 短信验证码）',
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    webPreferences: {
      partition: PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });
  loginWindow.setMenu(null);
  loginWindow.setAlwaysOnTop(true);
  loginWindow.webContents.setWindowOpenHandler(({ url }) => {
    // 登录、短信验证码和极验验证码可能跳到 B 站其他子域，全部留在同一会话窗口内。
    if (/^https:\/\/([a-z0-9-]+\.)*bilibili\.com(\/|$)/i.test(url)) {
      loginWindow.loadURL(url);
    } else if (/^https?:\/\//.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  loginWindow.loadURL('https://passport.bilibili.com/login');

  if (loginTimer) clearInterval(loginTimer);
  loginTimer = setInterval(async () => {
    if (!loginWindow || loginWindow.isDestroyed()) return;
    const account = await bili.getAccount(true);
    if (!account.loggedIn) return;
    clearInterval(loginTimer);
    loginTimer = null;
    if (loginWindow && !loginWindow.isDestroyed()) loginWindow.close();
    notifyAccount(account);
  }, 2500);

  loginWindow.on('closed', async () => {
    if (loginTimer) clearInterval(loginTimer);
    loginTimer = null;
    loginWindow = null;
    const account = await bili.getAccount(true);
    notifyAccount(account);
  });
}

async function logout() {
  try {
    const csrf = await bili.getCsrf();
    if (csrf) {
      await ses.fetch('https://passport.bilibili.com/login/exit/v2', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': UA,
          'Referer': 'https://www.bilibili.com/'
        },
        body: new URLSearchParams({ biliCSRF: csrf, csrf }).toString(),
        credentials: 'include'
      }).catch(() => {});
    }
  } catch { /* 即使退出接口失败也清理本地会话 */ }
  try {
    await ses.clearStorageData({
      storages: ['cookies', 'localstorage', 'indexdb', 'serviceworkers', 'cachestorage']
    });
  } catch { /* ignore */ }
  bili._accountCache = null;
  bili.wbi = null;
  const account = await bili.getAccount(true);
  notifyAccount(account);
  return account;
}

function safeHandler(fn) {
  return async (event, ...args) => {
    try {
      return await fn(event, ...args);
    } catch (error) {
      const message = error instanceof BiliError || error?.message ? error.message : String(error);
      const code = error?.code ?? -1;
      return { ok: false, error: message, code };
    }
  };
}

function registerIpc() {
  ipcMain.handle('account:get', safeHandler(async () => ({
    ok: true,
    account: await bili.getAccount(true)
  })));

  ipcMain.handle('account:login', safeHandler(async () => {
    openLoginWindow();
    return { ok: true };
  }));

  ipcMain.handle('account:logout', safeHandler(async () => ({
    ok: true,
    account: await logout()
  })));

  ipcMain.handle('followed:list', safeHandler(async () => ({
    ok: true,
    rooms: await bili.getFollowedLive()
  })));

  ipcMain.handle('room:get', safeHandler(async (event, roomId) => ({
    ok: true,
    room: await bili.getRoomInfo(roomId)
  })));

  ipcMain.handle('audio:url', safeHandler(async (event, roomId) => {
    if (!/^\d+$/.test(String(roomId))) throw new BiliError('直播间号不合法', -400);
    const info = await bili.getAudioInfo(String(roomId));
    if (!info.live) throw new BiliError('直播间未开播', -404);
    if (info.urls?.length) {
      return { ok: true, mode: 'flv', url: audioServer.urlFor(String(roomId)) };
    }
    if (info.hlsUrls?.length) {
      return { ok: true, mode: 'hls', hlsUrls: info.hlsUrls.slice(0, 3) };
    }
    throw new BiliError('该直播间暂时没有可播放的音频流（FLV/HLS 均不可用）', -404);
  }));

  ipcMain.handle('danmaku:info', safeHandler(async (event, roomId) => ({
    ok: true,
    info: await bili.getDanmuInfo(roomId)
  })));

  ipcMain.handle('danmaku:history', safeHandler(async (event, roomId) => ({
    ok: true,
    items: await bili.getHistory(roomId)
  })));

  ipcMain.handle('danmaku:send', safeHandler(async (event, payload) => {
    await bili.sendDanmaku(payload && payload.roomId, payload && payload.text);
    return { ok: true };
  }));

  ipcMain.handle('settings:get', () => ({
    ok: true,
    settings: {
      closeAction: config.closeAction,
      alwaysOnTop: config.alwaysOnTop,
      volume: config.volume,
      muted: config.muted,
      lastRoomId: config.lastRoomId
    }
  }));

  ipcMain.handle('settings:set', (event, patch) => {
    if (!patch || typeof patch !== 'object') return { ok: true };
    if (['tray', 'exit', 'ask'].includes(patch.closeAction)) config.closeAction = patch.closeAction;
    if (typeof patch.alwaysOnTop === 'boolean') {
      config.alwaysOnTop = patch.alwaysOnTop;
      applyAlwaysOnTop();
    }
    if (patch.volume !== undefined) {
      const volume = Number(patch.volume);
      if (Number.isFinite(volume)) config.volume = Math.min(1, Math.max(0, volume));
    }
    if (typeof patch.muted === 'boolean') config.muted = patch.muted;
    if (patch.lastRoomId !== undefined) {
      const room = String(patch.lastRoomId || '');
      if (!room || /^\d+$/.test(room)) config.lastRoomId = room ? Number(room) : null;
    }
    scheduleSave(250);
    return { ok: true, settings: { ...config } };
  });

  ipcMain.handle('tray:state', (event, value) => {
    if (value && typeof value === 'object') {
      trayState = {
        title: String(value.title || ''),
        playing: !!value.playing,
        status: String(value.status || '')
      };
      updateTray();
    }
    return { ok: true };
  });

  ipcMain.handle('ui:resize', (event, height) => {
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false };
    const target = Math.max(100, Math.min(Number(height) || COLLAPSED_HEIGHT, 760));
    const bounds = mainWindow.getBounds();
    const display = screen.getDisplayMatching(bounds);
    const area = display.workArea;

    // 面板固定在控件上方，窗口只向上增长；保持控件底边不动，收起时就能回到原位。
    if (panelBottomAnchor === null) panelBottomAnchor = bounds.y + bounds.height;
    let y = panelBottomAnchor - target;
    y = Math.max(area.y + 8, y);
    const maxY = area.y + area.height - target - 8;
    if (y > maxY) y = Math.max(area.y + 8, maxY);
    mainWindow.setBounds({ x: bounds.x, y, width: WINDOW_WIDTH, height: target });
    if (target <= COLLAPSED_HEIGHT) panelBottomAnchor = null;
    return { ok: true };
  });

  ipcMain.handle('ui:close', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
    return { ok: true };
  });

  ipcMain.handle('ui:hide', () => {
    hideWindow();
    return { ok: true };
  });

  ipcMain.handle('app:quit', () => {
    quitApp();
    return { ok: true };
  });

  ipcMain.handle('app:show', () => {
    showWindow();
    return { ok: true };
  });

  ipcMain.handle('app:open-room', safeHandler(async (event, roomId) => {
    const id = String(roomId || '');
    if (!/^\d+$/.test(id)) throw new BiliError('请先选择直播间', -400);
    await shell.openExternal(`https://live.bilibili.com/${id}`);
    return { ok: true };
  }));
}

async function createWindow() {
  panelBottomAnchor = null;
  const bounds = chooseInitialBounds();
  mainWindow = new BrowserWindow({
    ...bounds,
    width: WINDOW_WIDTH,
    minWidth: WINDOW_WIDTH,
    maxWidth: WINDOW_WIDTH,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: config.alwaysOnTop,
    skipTaskbar: true,
    show: false,
    hasShadow: false,
    title: 'Listening',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      partition: PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      spellcheck: false
    }
  });
  mainWindow.setMenu(null);
  mainWindow.setAlwaysOnTop(!!config.alwaysOnTop, 'floating');
  mainWindow.on('move', () => {
    if (panelBottomAnchor !== null && mainWindow && !mainWindow.isDestroyed()) {
      const moved = mainWindow.getBounds();
      panelBottomAnchor = moved.y + moved.height;
    }
    if (moveTimer) clearTimeout(moveTimer);
    moveTimer = setTimeout(() => {
      moveTimer = null;
      rememberWindowBounds();
    }, 900);
  });
  mainWindow.on('close', handleWindowClose);
  mainWindow.on('show', updateTray);
  mainWindow.on('hide', updateTray);
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.once('ready-to-show', () => {
    showWindow();
    updateTray();
  });
  await mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

function createTray() {
  const image = nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png'));
  tray = new Tray(image.isEmpty() ? nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon32.png')) : image);
  tray.setToolTip('B站直播收音机');
  tray.on('click', () => toggleWindow());
  tray.on('double-click', () => showWindow());
  updateTray();
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showWindow();
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId('com.listening.app');
    loadConfig();
    // 直播音频/接口/头像不需要 Chromium 磁盘缓存；关闭可减少磁盘写入并降低长期占用。
    ses = session.fromPartition(PARTITION, { cache: false });
    try { ses.setUserAgent(UA); } catch { /* ignore */ }
    bili = new BiliClient(ses);
    bili.ensureBuvid().catch(() => {});
    audioServer = await createAudioServer(bili);
    registerIpc();
    createTray();
    await createWindow();
  }).catch((error) => {
    dialog.showErrorBox('B站直播收音机启动失败', error?.message || String(error));
    app.quit();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (saveTimer) clearTimeout(saveTimer);
    saveConfig();
    if (audioServer) {
      try { audioServer.close(); } catch { /* ignore */ }
    }
  });

  app.on('window-all-closed', () => {
    if (isQuitting) app.quit();
  });

  app.on('activate', () => {
    if (!mainWindow || mainWindow.isDestroyed()) createWindow();
    else showWindow();
  });
}
