'use strict';

const crypto = require('crypto');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
const WBI_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
  27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
  37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
  22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52
];

const md5 = (text) => crypto.createHash('md5').update(text).digest('hex');
const httpsify = (url) => (typeof url === 'string' ? url.replace(/^http:\/\//i, 'https://') : '');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class BiliError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'BiliError';
    this.code = code;
  }
}

class BiliClient {
  constructor(session) {
    this.session = session;
    this.wbi = null;
    this.wbiTime = 0;
    this.buvidPromise = null;
    this._accountCache = null;
    this._accountAt = 0;
    this._audioCache = new Map();
  }

  async cookieHeader(url) {
    const list = await this.cookies(url);
    return list
      .filter((cookie) => cookie && cookie.name && cookie.value !== undefined)
      .map((cookie) => `${cookie.name}=${cookie.value}`)
      .join('; ');
  }

  async request(url, options = {}) {
    const headers = {
      'User-Agent': UA,
      'Referer': options.referer || 'https://live.bilibili.com/',
      'Accept': 'application/json, text/plain, */*',
      ...(options.headers || {})
    };
    const timeout = options.timeout || 15000;
    const fetchOptions = { ...options };
    delete fetchOptions.referer;
    delete fetchOptions.headers;
    delete fetchOptions.timeout;
    delete fetchOptions.credentials;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    let response;
    let nodeError = null;

    // 优先使用 Node 网络栈（不经过 Chromium 的 session/webRequest）。
    // 某些企业安全软件会拦截 Electron 的 Chromium 请求（ERR_BLOCKED_BY_CLIENT），
    // 但 Node fetch 通常仍可用；失败时再回退到 session.fetch 以兼容系统代理环境。
    try {
      const cookie = await this.cookieHeader(url);
      if (typeof globalThis.fetch === 'function') {
        const nodeHeaders = { ...headers };
        if (cookie) nodeHeaders.Cookie = cookie;
        try {
          response = await globalThis.fetch(url, {
            ...fetchOptions,
            headers: nodeHeaders,
            signal: controller.signal
          });
        } catch (error) {
          if (error?.name === 'AbortError') throw new BiliError('接口请求超时', -1);
          nodeError = error;
        }
      }
      if (!response && this.session && typeof this.session.fetch === 'function') {
        const fallbackHeaders = { ...headers };
        delete fallbackHeaders.Cookie;
        response = await this.session.fetch(url, {
          ...fetchOptions,
          headers: fallbackHeaders,
          signal: controller.signal,
          credentials: 'include'
        });
      }
      if (!response) throw nodeError || new Error('没有可用的网络请求实现');
    } catch (error) {
      if (error instanceof BiliError) throw error;
      if (error?.name === 'AbortError') throw new BiliError('接口请求超时', -1);
      throw error;
    } finally {
      clearTimeout(timer);
    }
    const text = await response.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      throw new BiliError(`接口返回了非 JSON（HTTP ${response.status}）`, -1);
    }
    return { status: response.status, data, text };
  }

  async json(url, options = {}) {
    const { data } = await this.request(url, options);
    if (data && data.code !== 0 && data.code !== undefined) {
      const message = data.message || data.msg || '请求失败';
      throw new BiliError(message, data.code);
    }
    return data;
  }

  async cookies(url) {
    try {
      return await this.session.cookies.get({ url });
    } catch {
      return [];
    }
  }

  async ensureBuvid() {
    if (this.buvidPromise) return this.buvidPromise;
    this.buvidPromise = (async () => {
      const existing = await this.cookies('https://live.bilibili.com');
      if (existing.some((cookie) => cookie.name === 'buvid3' && cookie.value)) return;

      const { data } = await this.json('https://api.bilibili.com/x/frontend/finger/spi', {
        referer: 'https://www.bilibili.com/'
      });
      if (!data || !data.b_3) return;
      const expires = Date.now() / 1000 + 365 * 24 * 3600;
      for (const [name, value] of [['buvid3', data.b_3], ['buvid4', data.b_4], ['b_nut', String(Math.floor(Date.now() / 1000))]]) {
        if (!value) continue;
        try {
          await this.session.cookies.set({
            domain: '.bilibili.com',
            name,
            value: String(value),
            path: '/',
            secure: true,
            httpOnly: false,
            sameSite: 'no_restriction',
            expirationDate: expires
          });
        } catch { /* cookie 写入失败时仍可尝试公开接口 */ }
      }
    })().finally(() => {
      this.buvidPromise = null;
    });
    return this.buvidPromise;
  }

  async getAccount(force = false) {
    if (!force && this._accountCache && Date.now() - this._accountAt < 8000) return this._accountCache;
    try {
      const { data } = await this.json('https://api.bilibili.com/x/web-interface/nav', {
        referer: 'https://www.bilibili.com/'
      });
      if (data && data.isLogin) {
        const account = {
          loggedIn: true,
          mid: Number(data.mid),
          uname: data.uname || '',
          face: httpsify(data.face),
          level: data.level_info?.current_level || 0,
          wbiImg: data.wbi_img || null
        };
        this._accountCache = account;
        this._accountAt = Date.now();
        return account;
      }
    } catch { /* 未登录或网络异常时按未登录处理 */ }
    const anonymous = { loggedIn: false, mid: 0, uname: '', face: '', level: 0, wbiImg: null };
    this._accountCache = anonymous;
    this._accountAt = Date.now();
    return anonymous;
  }

  async getWbiKeys(force = false) {
    if (!force && this.wbi && Date.now() - this.wbiTime < 30 * 60 * 1000) return this.wbi;
    const { data: body } = await this.request('https://api.bilibili.com/x/web-interface/nav', {
      referer: 'https://www.bilibili.com/'
    });
    const imgUrl = body?.data?.wbi_img?.img_url || '';
    const subUrl = body?.data?.wbi_img?.sub_url || '';
    const imgKey = imgUrl.split('/').pop().split('.')[0];
    const subKey = subUrl.split('/').pop().split('.')[0];
    if (!imgKey || !subKey) throw new BiliError('无法获取 B 站 WBI 密钥', -1);
    const raw = imgKey + subKey;
    this.wbi = {
      imgKey,
      subKey,
      mixinKey: WBI_TAB.map((index) => raw[index]).join('').slice(0, 32)
    };
    this.wbiTime = Date.now();
    return this.wbi;
  }

  async signQuery(params, force = false) {
    const { mixinKey } = await this.getWbiKeys(force);
    const all = { ...params, wts: Math.floor(Date.now() / 1000) };
    const query = Object.keys(all).sort().map((key) => {
      const value = String(all[key]).replace(/[!'()*]/g, '');
      return `${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
    }).join('&');
    const w_rid = md5(query + mixinKey);
    return `${query}&w_rid=${w_rid}`;
  }

  async getDanmuInfo(roomId) {
    await this.ensureBuvid();
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const query = await this.signQuery(
          { id: String(roomId), type: '0', web_location: '444.8' },
          attempt > 0
        );
        const { data } = await this.json(
          `https://api.live.bilibili.com/xlive/web-room/v1/index/getDanmuInfo?${query}`,
          { referer: `https://live.bilibili.com/${roomId}` }
        );
        if (data) {
          return {
            token: data.token || '',
            hostList: (data.host_list || []).filter((item) => item && item.host)
          };
        }
      } catch (error) {
        lastError = error;
        if (attempt === 0) await sleep(300);
      }
    }
    throw lastError || new BiliError('弹幕服务器认证信息获取失败', -352);
  }

  async getRoomInfo(inputId) {
    const id = String(inputId).trim();
    if (!/^\d+$/.test(id)) throw new BiliError('直播间号必须是数字', -400);

    const init = await this.json(
      `https://api.live.bilibili.com/room/v1/Room/room_init?id=${encodeURIComponent(id)}`,
      { referer: 'https://live.bilibili.com/' }
    );
    const realId = init.data?.room_id || Number(id);
    const { data: infoData } = await this.json(
      `https://api.live.bilibili.com/room/v1/Room/get_info?room_id=${realId}`,
      { referer: `https://live.bilibili.com/${realId}` }
    );
    const info = infoData || {};
    let anchor = null;
    try {
      const { data } = await this.json(
        `https://api.live.bilibili.com/live_user/v1/UserInfo/get_anchor_in_room?roomid=${realId}`,
        { referer: `https://live.bilibili.com/${realId}` }
      );
      anchor = data?.info || null;
    } catch { /* 主播信息不是播放必需项 */ }

    return {
      roomId: Number(info.room_id || realId),
      shortId: Number(info.short_id || init.data?.short_id || 0),
      uid: Number(info.uid || anchor?.uid || init.data?.uid || 0),
      uname: anchor?.uname || '',
      face: httpsify(anchor?.face),
      title: info.title || '',
      liveStatus: Number(info.live_status ?? init.data?.live_status ?? 0),
      online: Number(info.online || 0),
      area: info.area_name || info.parent_area_name || '',
      cover: httpsify(info.user_cover || info.keyframe || info.room_cover || ''),
      isEncrypted: !!(init.data?.encrypted || info.encrypted)
    };
  }

  async getAudioInfo(inputRoomId) {
    const roomId = String(inputRoomId);
    const cached = this._audioCache.get(roomId);
    if (cached && Date.now() - cached.at < 10000) return cached.value;

    const url = new URL('https://api.live.bilibili.com/xlive/app-room/v2/index/getRoomPlayInfo');
    url.search = new URLSearchParams({
      room_id: roomId,
      only_audio: '1',
      only_video: '0',
      mobi_app: 'android',
      platform: 'android',
      protocol: '0,1',
      format: '0,1,2',
      codec: '0,1,2',
      qn: '250',
      http: '0',
      no_playurl: '0',
      play_type: '0',
      appkey: 'iVGUTjsxvpLeuDCf',
      build: '6215200',
      c_locale: 'zh_CN',
      s_locale: 'zh_CN',
      channel: 'bili',
      device: 'android',
      device_name: 'VTR-AL00',
      dolby: '1',
      free_type: '0',
      mask: '0',
      network: 'wifi',
      statistics: '{"appId":1,"platform":3,"version":"6.21.5","abtest":""}',
      ts: String(Math.floor(Date.now() / 1000))
    }).toString();

    const { data } = await this.json(url.href, { referer: `https://live.bilibili.com/${roomId}` });
    if (Number(data?.live_status) !== 1) {
      const value = { live: false, urls: [], hlsUrls: [] };
      this._audioCache.set(roomId, { at: Date.now(), value });
      return value;
    }

    const flvUrls = [];
    const hlsUrls = [];
    const addUrl = (targetList, codec, host) => {
      try {
        const target = new URL(String(codec.base_url || '') + String(host.extra || ''), host.host);
        if (target.protocol !== 'https:') return;
        if (!/(^|\.)(bilivideo\.com|bilivideo\.cn|biliapi\.net)$/.test(target.hostname)) return;
        if (!targetList.includes(target.href)) targetList.push(target.href);
      } catch { /* 跳过坏 URL */ }
    };

    for (const stream of data?.playurl_info?.playurl?.stream || []) {
      const isFlv = stream.protocol_name === 'http_stream';
      const isHls = stream.protocol_name === 'http_hls';
      if (!isFlv && !isHls) continue;
      for (const format of stream.format || []) {
        if (isFlv && format.format_name !== 'flv') continue;
        if (isHls && !['ts', 'fmp4'].includes(format.format_name)) continue;
        for (const codec of format.codec || []) {
          if (isHls && !['avc', 'hevc'].includes(codec.codec_name)) continue;
          for (const host of codec.url_info || []) {
            addUrl(isFlv ? flvUrls : hlsUrls, codec, host);
          }
        }
      }
    }

    const value = { live: true, urls: flvUrls, hlsUrls };
    if (!flvUrls.length && !hlsUrls.length) {
      throw new BiliError('该直播间暂时没有可播放的音频流（FLV/HLS 均不可用）', -404);
    }
    this._audioCache.set(roomId, { at: Date.now(), value });
    return value;
  }

  async getFollowedLive() {
    const account = await this.getAccount(true);
    if (!account.loggedIn) throw new BiliError('请先登录 B 站账号', -101);

    let data = null;
    for (const hitAb of ['true', 'false']) {
      try {
        const result = await this.json(
          `https://api.live.bilibili.com/xlive/web-ucenter/v1/xfetter/GetWebList?hit_ab=${hitAb}`,
          { referer: 'https://live.bilibili.com/' }
        );
        data = result.data;
        if (data && (data.rooms || data.list)) break;
      } catch (error) {
        if (error.code === -101) throw error;
      }
    }
    const list = data?.rooms || data?.list || [];
    return list
      .map((item) => ({
        roomId: Number(item.room_id || item.roomid),
        uid: Number(item.uid || 0),
        uname: item.uname || item.nickname || '',
        title: item.title || item.roomname || '',
        face: httpsify(item.face),
        cover: httpsify(item.cover_from_user || item.keyframe || ''),
        liveStatus: Number(item.live_status || 0),
        online: Number(item.online || 0),
        area: item.area_v2_name || item.area_name || ''
      }))
      .filter((item) => item.roomId && [1, 2].includes(item.liveStatus));
  }

  async getHistory(roomId) {
    try {
      const { data } = await this.json(
        `https://api.live.bilibili.com/xlive/web-room/v1/dM/gethistory?roomid=${encodeURIComponent(roomId)}&room_type=0`,
        { referer: `https://live.bilibili.com/${roomId}` }
      );
      const rows = data?.room || [];
      return rows.map((item) => ({
        user: item.nickname || item.uname || item.user?.uname || '',
        text: item.text || '',
        uid: Number(item.uid || item.userid || 0),
        time: item.timeline || item.ts || ''
      })).filter((item) => item.text);
    } catch {
      return [];
    }
  }

  async getCsrf() {
    for (const url of ['https://live.bilibili.com', 'https://www.bilibili.com']) {
      const list = await this.cookies(url);
      const cookie = list.find((item) => item.name === 'bili_jct' && item.value);
      if (cookie) return cookie.value;
    }
    return '';
  }

  async sendDanmaku(roomId, text) {
    const account = await this.getAccount(true);
    if (!account.loggedIn) throw new BiliError('请先登录 B 站账号再发弹幕', -101);
    const content = String(text || '').trim();
    if (!content) throw new BiliError('弹幕内容不能为空', -400);

    const csrf = await this.getCsrf();
    if (!csrf) throw new BiliError('登录态已失效，请重新登录', -101);
    const body = new URLSearchParams({
      color: '16777215',
      fontsize: '25',
      mode: '1',
      msg: content,
      rnd: String(Math.floor(Date.now() / 1000)),
      roomid: String(roomId),
      bubble: '0',
      room_type: '0',
      jumpfrom: '0',
      csrf,
      csrf_token: csrf
    }).toString();

    const { data } = await this.request('https://api.live.bilibili.com/msg/send', {
      method: 'POST',
      referer: `https://live.bilibili.com/${roomId}`,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Origin': 'https://live.bilibili.com'
      },
      body
    });
    if (data.code !== 0) {
      const messages = {
        '-101': '登录态已失效，请重新登录',
        '-111': 'CSRF 校验失败，请重新登录',
        '10031': '弹幕发送太快，请稍后再试',
        '1003212': '弹幕内容超出长度限制'
      };
      throw new BiliError(messages[String(data.code)] || data.message || '弹幕发送失败', data.code);
    }
    return { ok: true };
  }
}

module.exports = { BiliClient, BiliError, UA };
