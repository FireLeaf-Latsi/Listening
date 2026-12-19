'use strict';

const http = require('http');
const crypto = require('crypto');

function isAudioOnlyFlv(bytes) {
  return bytes.length >= 9 &&
    bytes[0] === 0x46 && bytes[1] === 0x4c && bytes[2] === 0x56 && bytes[3] === 1 &&
    (bytes[4] & 0x04) !== 0 && (bytes[4] & 0x01) === 0;
}

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store'
  });
  res.end(text);
}

/**
 * Local FLV relay. The renderer never needs Bilibili cookies or CORS access to
 * the CDN; it only talks to 127.0.0.1 with a random token.
 */
function createAudioServer(client) {
  const token = crypto.randomBytes(24).toString('hex');
  const connections = new Set();
  let port = 0;

  const server = http.createServer(async (req, res) => {
    const requestUrl = new URL(req.url || '/', 'http://127.0.0.1');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Range'
      });
      res.end();
      return;
    }
    if (req.method !== 'GET' || requestUrl.pathname !== '/audio') {
      json(res, 404, { error: 'not_found' });
      return;
    }
    if (requestUrl.searchParams.get('token') !== token) {
      json(res, 403, { error: 'forbidden' });
      return;
    }
    const roomId = requestUrl.searchParams.get('room');
    if (!roomId || !/^\d+$/.test(roomId)) {
      json(res, 400, { error: 'invalid_room' });
      return;
    }

    const controller = new AbortController();
    connections.add(controller);
    let clientClosed = false;
    res.on('close', () => {
      clientClosed = true;
      controller.abort();
    });

    try {
      const info = await client.getAudioInfo(roomId);
      if (!info.live) {
        json(res, 503, { error: 'offline', message: '直播间未开播' });
        return;
      }

      let started = false;
      let lastError = '没有可用的音频 CDN';
      for (const upstreamUrl of info.urls.slice(0, 3)) {
        if (clientClosed) return;
        const attempt = new AbortController();
        const onClientClose = () => attempt.abort();
        controller.signal.addEventListener('abort', onClientClose, { once: true });
        try {
          const upstream = await fetch(upstreamUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
              Referer: `https://live.bilibili.com/${roomId}`,
              Accept: '*/*'
            },
            signal: attempt.signal,
            redirect: 'follow'
          });
          if (!upstream.ok || !upstream.body) {
            lastError = `音频 CDN HTTP ${upstream.status}`;
            continue;
          }

          const reader = upstream.body.getReader();
          const headChunks = [];
          let headBytes = 0;
          while (headBytes < 9) {
            const part = await reader.read();
            if (part.done) break;
            headChunks.push(Buffer.from(part.value));
            headBytes += part.value.length;
          }
          const head = Buffer.concat(headChunks);
          if (!isAudioOnlyFlv(head)) {
            headChunks.length = 0;
            await reader.cancel().catch(() => {});
            lastError = '上游流包含视频轨，已拒绝';
            continue;
          }

          res.writeHead(200, {
            'Content-Type': 'video/x-flv',
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*',
            'X-Content-Type-Options': 'nosniff',
            'Connection': 'close'
          });
          started = true;

          for (const chunk of headChunks) {
            if (!res.write(chunk)) await new Promise((resolve) => res.once('drain', resolve));
          }
          while (!clientClosed) {
            const part = await reader.read();
            if (part.done) break;
            if (!res.write(Buffer.from(part.value))) await new Promise((resolve) => res.once('drain', resolve));
          }
          await reader.cancel().catch(() => {});
          if (!res.writableEnded) res.end();
          break;
        } catch (error) {
          if (clientClosed) return;
          lastError = error?.message || '音频 CDN 连接失败';
        } finally {
          controller.signal.removeEventListener('abort', onClientClose);
          attempt.abort();
        }
      }
      if (!started && !clientClosed) {
        json(res, 502, { error: 'audio_unavailable', message: lastError });
      }
    } catch (error) {
      if (!clientClosed) {
        json(res, 502, { error: 'upstream_error', message: error?.message || String(error) });
      }
    } finally {
      connections.delete(controller);
      if (!res.writableEnded) {
        try { res.end(); } catch { /* ignore */ }
      }
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      port = server.address().port;
      resolve({
        server,
        get port() { return port; },
        urlFor(roomId) {
          return `http://127.0.0.1:${port}/audio?room=${encodeURIComponent(roomId)}&token=${token}`;
        },
        close() {
          for (const controller of connections) controller.abort();
          connections.clear();
          try { server.closeAllConnections?.(); } catch { /* ignore */ }
          server.close();
        }
      });
    });
  });
}

module.exports = { createAudioServer, isAudioOnlyFlv };
