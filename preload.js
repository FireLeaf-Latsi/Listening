'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

function subscribe(channel, callback) {
  const listener = (event, ...args) => {
    try { callback(...args); } catch { /* 渲染进程回调异常不应影响主进程 */ }
  };
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('biliApi', {
  account: {
    get: () => invoke('account:get'),
    login: () => invoke('account:login'),
    logout: () => invoke('account:logout'),
    onChanged: (callback) => subscribe('account:changed', callback)
  },
  followed: {
    list: () => invoke('followed:list')
  },
  room: {
    get: (roomId) => invoke('room:get', roomId)
  },
  audio: {
    url: (roomId) => invoke('audio:url', roomId)
  },
  danmaku: {
    info: (roomId) => invoke('danmaku:info', roomId),
    history: (roomId) => invoke('danmaku:history', roomId),
    send: (roomId, text) => invoke('danmaku:send', { roomId, text })
  },
  settings: {
    get: () => invoke('settings:get'),
    set: (patch) => invoke('settings:set', patch)
  },
  ui: {
    resize: (height) => invoke('ui:resize', height),
    close: () => invoke('ui:close'),
    hide: () => invoke('ui:hide')
  },
  app: {
    quit: () => invoke('app:quit'),
    show: () => invoke('app:show'),
    openRoom: (roomId) => invoke('app:open-room', roomId)
  },
  tray: {
    state: (value) => invoke('tray:state', value),
    onCommand: (callback) => subscribe('tray:command', callback)
  }
});
