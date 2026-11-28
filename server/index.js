'use strict';

/*
 * Kâğıt Kalem — oyun sunucusu (çekirdek)
 *
 * Bütün oyunların ortak işleri burada: oda kodu, lobi, ayarlar, yeniden bağlanma,
 * izleyiciler, rövanş. Her oyun server/games/ altında bir modüldür:
 *
 *   create(ctx, { ids, names, settings }) -> oyun durumu
 *   action(oyun, ctx, oyuncuId, mesaj)    -> (isteğe bağlı) hata metni
 *   view(oyun, ctx, izleyenId)            -> o kişiye gösterilecek durum (gizli bilgiler süzülür)
 *   onLeave(oyun, ctx, oyuncuId)          -> 'continue' | 'abort'   (isteğe bağlı)
 *   syncFor(oyun, izleyenId)              -> büyük veri, sadece isteyen kişiye (isteğe bağlı)
 *
 * action `{ quiet: true }` döndürürse durum herkese yeniden yollanmaz (çizim gibi sık hamleler).
 * Oyun bitince modül `finished = true` ve `result = { winners: [...ids], text }` yazar.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 3737;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const LOBBY_GRACE_MS = 30_000;   // lobide bağlantısı kopan oyuncu bu süre sonra çıkarılır
const GAME_GRACE_MS = 120_000;   // oyun sırasında bağlantısı kopan oyuncu bu süre sonra çıkarılır
const MAX_SPECTATORS = 50;
const CHAT_MAX_LEN = 200;        // bir sohbet mesajı en fazla bu kadar karakter
const CHAT_GAP_MS = 600;         // aynı kişinin iki mesajı arasındaki en kısa süre
const CHAT_HISTORY = 60;         // odada saklanan son mesaj sayısı

const GAME_IDS = [
  // Düellolar
  'doldur-bul', 'amiral-batti', 'sayi-bulmaca', 'adam-asmaca', 'dort-baglanti', 'hedef-sayi',
  // Grup oyunları
  'isim-sehir', 'tombala', 'casus', 'tahmin', 'ciz-tahmin', 'kutu-kapmaca',
];
const GAMES = new Map(GAME_IDS.map((id) => [id, require(`./games/${id}`)]));

const CATALOG = JSON.stringify(
  GAME_IDS.map((id) => {
    const g = GAMES.get(id);
    return {
      id,
      name: g.name,
      tagline: g.tagline,
      players: g.players,
      minutes: g.minutes,
      howTo: g.howTo,
      settings: g.settingsSchema,
    };
  }),
);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// ================= HTTP =================
const server = http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400);
    return res.end();
  }
  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    return res.end('ok');
  }
  if (pathname === '/api/games') {
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-cache' });
    return res.end(CATALOG);
  }
  if (pathname === '/') pathname = '/index.html';
  const filePath = path.join(PUBLIC_DIR, pathname);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Bulunamadı');
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
});

// ================= Ayarlar =================
function defaultSettings(mod) {
  const s = {};
  for (const item of mod.settingsSchema) s[item.key] = structuredClone(item.default);
  return s;
}

// Lobiden gelen ayar değişikliğini oyunun şemasına göre doğrular.
function applySettings(mod, current, patch) {
  if (!patch || typeof patch !== 'object') return current;
  const next = { ...current };
  for (const item of mod.settingsSchema) {
    if (!Object.hasOwn(patch, item.key)) continue;
    const v = patch[item.key];
    const values = (item.options || []).map((o) => o.value);
    if (item.type === 'toggle' && typeof v === 'boolean') {
      next[item.key] = v;
    } else if (item.type === 'choice' && values.includes(v)) {
      next[item.key] = v;
    } else if (item.type === 'multi' && Array.isArray(v)) {
      const picked = values.filter((x) => v.includes(x));
      if (picked.length >= (item.min ?? 1) && picked.length <= (item.max ?? values.length)) next[item.key] = picked;
    }
  }
  return next;
}

// ================= Odalar =================
const rooms = new Map();
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function makeCode() {
  let code;
  do {
    code = '';
    for (let i = 0; i < 6; i++) code += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
  } while (rooms.has(code));
  return code;
}

function cleanName(raw) {
  return (
    String(raw ?? '')
      .replace(/[\u0000-\u001f\u007f<>]/g, '')
      .trim()
      .slice(0, 16) || 'Oyuncu'
  );
}

function uniqueName(room, name) {
  const taken = new Set(room.players.map((p) => p.name));
  if (!taken.has(name)) return name;
  for (let k = 2; ; k++) {
    const candidate = `${name.slice(0, 13)} ${k}`;
    if (!taken.has(candidate)) return candidate;
  }
}

function createRoom(mod) {
  const room = {
    code: makeCode(),
    mod,
    players: [],
    spectators: new Set(),
    hostId: null,
    settings: defaultSettings(mod),
    phase: 'lobby',
    game: null,
    seq: 0,
    timer: null,
    ctx: null,
    chat: [],
  };
  room.ctx = makeCtx(room);
  rooms.set(room.code, room);
  return room;
}

function createPlayer(room, name, ws) {
  return {
    id: crypto.randomBytes(4).toString('hex'),
    token: crypto.randomUUID(),
    name: uniqueName(room, name),
    ws,
    connected: true,
    disconnectedAt: 0,
    rematch: false,
  };
}

// Oyun modüllerine verilen araçlar. Odanın tek bir zamanlayıcısı vardır.
function makeCtx(room) {
  return {
    rand: (n) => crypto.randomInt(n),
    schedule(ms, fn) {
      clearTimeout(room.timer);
      const seq = room.seq;
      room.timer = setTimeout(() => {
        room.timer = null;
        if (room.seq !== seq || room.phase !== 'game') return;
        try {
          fn();
        } catch (err) {
          console.error(`[${room.mod.id}] zamanlayıcı hatası:`, err);
        }
        broadcast(room);
      }, ms);
      return Date.now() + ms;
    },
    cancel() {
      clearTimeout(room.timer);
      room.timer = null;
    },
    fx(payload) {
      broadcastFx(room, payload);
    },
    isConnected(id) {
      return !!room.players.find((p) => p.id === id)?.connected;
    },
    // Sadece bir oyuncuya giden efekt (ör. "çok yaklaştın" ipucu).
    sendTo(id, payload) {
      const p = room.players.find((x) => x.id === id);
      if (p?.ws) send(p.ws, { ...payload, t: 'fx' });
    },
  };
}

function startGame(room) {
  clearTimeout(room.timer);
  room.timer = null;
  room.seq += 1;
  room.phase = 'game';
  for (const p of room.players) p.rematch = false;
  const ids = room.players.map((p) => p.id);
  const names = Object.fromEntries(room.players.map((p) => [p.id, p.name]));
  room.game = room.mod.create(room.ctx, { ids, names, settings: structuredClone(room.settings) });
  broadcast(room);
}

function toLobby(room) {
  clearTimeout(room.timer);
  room.timer = null;
  room.seq += 1;
  room.phase = 'lobby';
  room.game = null;
  for (const p of room.players) p.rematch = false;
}

function maybeRematch(room) {
  if (room.phase !== 'game' || !room.game?.finished) return false;
  if (room.players.length < room.mod.players[0]) return false;
  if (!room.players.every((p) => p.rematch)) return false;
  startGame(room);
  return true;
}

// ================= Mesajlaşma =================
function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj));
}

function sendError(ws, msg, code) {
  send(ws, { t: 'error', msg, code });
}

function stateFor(room, viewer) {
  const vid = viewer ? viewer.id : null;
  let view = null;
  if (room.phase === 'game' && room.game) {
    try {
      view = room.mod.view(room.game, room.ctx, vid);
      if (view?.result) {
        const names = room.game.names || {};
        view.result = { ...view.result, winnerNames: view.result.winners.map((id) => names[id] ?? '?') };
      }
    } catch (err) {
      console.error(`[${room.mod.id}] görünüm hatası:`, err);
    }
  }
  return {
    t: 'state',
    code: room.code,
    gameId: room.mod.id,
    seq: room.seq,
    you: vid,
    hostId: room.hostId,
    phase: room.phase,
    players: room.players.map((p) => ({ id: p.id, name: p.name, connected: p.connected, rematch: p.rematch })),
    spectators: room.spectators.size,
    settings: room.settings,
    finished: !!room.game?.finished,
    view,
    now: Date.now(),
  };
}

function broadcast(room) {
  for (const p of room.players) if (p.ws) send(p.ws, stateFor(room, p));
  if (room.spectators.size) {
    const s = JSON.stringify(stateFor(room, null));
    for (const ws of room.spectators) send(ws, s);
  }
}

function broadcastFx(room, fx) {
  const s = JSON.stringify({ ...fx, t: 'fx' });
  for (const p of room.players) send(p.ws, s);
  for (const ws of room.spectators) send(ws, s);
}

// ================= Giriş / çıkış =================
function attach(ws, room, player) {
  ws.room = room;
  ws.player = player;
  if (player) {
    if (player.ws && player.ws !== ws) {
      // Aynı oyuncu başka sekmeden bağlandı: eski bağlantıyı kapat.
      const old = player.ws;
      old.room = null;
      old.player = null;
      old.close(4001, 'replaced');
    }
    player.ws = ws;
    player.connected = true;
    player.disconnectedAt = 0;
    if (!room.hostId) room.hostId = player.id;
  } else {
    room.spectators.add(ws);
  }
  send(ws, { t: 'joined', code: room.code, gameId: room.mod.id, token: player ? player.token : null, spectator: !player });
  send(ws, { t: 'chatlog', list: room.chat });
  broadcast(room);
}

function removePlayer(room, idx) {
  const [p] = room.players.splice(idx, 1);
  if (p.ws) {
    p.ws.room = null;
    p.ws.player = null;
  }
  if (room.hostId === p.id) room.hostId = room.players[0]?.id ?? null;
  if (room.phase === 'game' && room.game) {
    let outcome = 'abort';
    if (room.game.finished) {
      outcome = room.players.length >= room.mod.players[0] ? 'continue' : 'abort';
    } else if (room.mod.onLeave) {
      try {
        outcome = room.mod.onLeave(room.game, room.ctx, p.id);
      } catch (err) {
        console.error(`[${room.mod.id}] ayrılma hatası:`, err);
      }
    }
    if (outcome === 'abort') toLobby(room);
    else maybeRematch(room);
  }
  broadcastFx(room, { kind: 'left', name: p.name });
}

// Oda boşaldıysa siler, değilse herkese günceli yollar.
function cleanupRoom(room) {
  if (room.players.length === 0 && room.spectators.size === 0) {
    clearTimeout(room.timer);
    rooms.delete(room.code);
    return;
  }
  broadcast(room);
}

function leaveRoom(ws) {
  const room = ws.room;
  if (!room) return;
  if (room.spectators.delete(ws)) {
    ws.room = null;
  } else {
    const idx = room.players.indexOf(ws.player);
    if (idx >= 0) removePlayer(room, idx);
    ws.room = null;
    ws.player = null;
  }
  cleanupRoom(room);
}

function ctxOf(ws) {
  const room = ws.room;
  if (!room || !ws.player || !room.players.includes(ws.player)) return null;
  return { room, p: ws.player, isHost: room.hostId === ws.player.id };
}

// ================= İstemciden gelen mesajlar =================
const handlers = {
  create(ws, msg) {
    const mod = GAMES.get(msg.game);
    if (!mod) return sendError(ws, 'Böyle bir oyun yok.');
    if (ws.room) leaveRoom(ws);
    ws.name = cleanName(msg.name);
    const room = createRoom(mod);
    const p = createPlayer(room, ws.name, ws);
    room.players.push(p);
    attach(ws, room, p);
  },

  join(ws, msg) {
    const code = String(msg.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const room = rooms.get(code);
    if (!room) return sendError(ws, 'Bu kodla açık bir oda yok.', 'no-room');
    if (ws.room && ws.room !== room) leaveRoom(ws);
    if (msg.name) ws.name = cleanName(msg.name);

    const existing = typeof msg.token === 'string' && room.players.find((p) => p.token === msg.token);
    if (existing) return attach(ws, room, existing);
    if (ws.room === room) return attach(ws, room, ws.player);
    if (room.phase === 'lobby' && room.players.length < room.mod.players[1]) {
      const p = createPlayer(room, ws.name || 'Oyuncu', ws);
      room.players.push(p);
      return attach(ws, room, p);
    }
    if (room.spectators.size >= MAX_SPECTATORS) return sendError(ws, 'Oda dolu.');
    attach(ws, room, null); // oyun sürüyor ya da oda dolu: izleyici olarak gir
  },

  sit(ws) {
    const room = ws.room;
    if (!room || ws.player || room.phase !== 'lobby' || room.players.length >= room.mod.players[1]) return;
    room.spectators.delete(ws);
    const p = createPlayer(room, ws.name || 'Oyuncu', ws);
    room.players.push(p);
    attach(ws, room, p);
  },

  leave(ws) {
    leaveRoom(ws);
  },

  settings(ws, msg) {
    const c = ctxOf(ws);
    if (!c || !c.isHost || c.room.phase !== 'lobby') return;
    c.room.settings = applySettings(c.room.mod, c.room.settings, msg.patch);
    broadcast(c.room);
  },

  start(ws) {
    const c = ctxOf(ws);
    if (!c || !c.isHost || c.room.phase !== 'lobby') return;
    const [min] = c.room.mod.players;
    if (c.room.players.length < min) return sendError(ws, `Bu oyun için en az ${min} oyuncu gerekli.`);
    if (!c.room.players.every((p) => p.connected)) return sendError(ws, 'Bağlantısı kopan oyuncu var.');
    startGame(c.room);
  },

  act(ws, msg) {
    const c = ctxOf(ws);
    if (!c || c.room.phase !== 'game' || !c.room.game || c.room.game.finished) return;
    const res = c.room.mod.action(c.room.game, c.room.ctx, c.p.id, msg);
    if (typeof res === 'string') sendError(ws, res);
    if (res && res.quiet) return; // sık gelen hafif hamleler (çizim gibi) durumu yeniden yollamaz
    broadcast(c.room);
  },

  // Büyük veriyi (ör. tuvaldeki çizgiler) sadece isteyen kişiye yollar; izleyiciler de isteyebilir.
  sync(ws) {
    const room = ws.room;
    if (!room || room.phase !== 'game' || !room.game || !room.mod.syncFor) return;
    const vid = room.players.includes(ws.player) ? ws.player.id : null;
    try {
      send(ws, { ...room.mod.syncFor(room.game, vid), t: 'fx' });
    } catch (err) {
      console.error(`[${room.mod.id}] senkron hatası:`, err);
    }
  },

  rematch(ws) {
    const c = ctxOf(ws);
    if (!c || c.room.phase !== 'game' || !c.room.game?.finished) return;
    c.p.rematch = true;
    if (!maybeRematch(c.room)) broadcast(c.room);
  },

  lobby(ws) {
    const c = ctxOf(ws);
    if (!c || !c.isHost || c.room.phase !== 'game' || !c.room.game?.finished) return;
    toLobby(c.room);
    broadcast(c.room);
  },

  chat(ws, msg) {
    const room = ws.room;
    if (!room) return;
    const text = String(msg.text ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, CHAT_MAX_LEN);
    if (!text) return;
    const now = Date.now();
    if (now - (ws.lastChat || 0) < CHAT_GAP_MS) return;
    ws.lastChat = now;
    const player = room.players.includes(ws.player) ? ws.player : null;
    const entry = {
      id: player ? player.id : null,
      name: player ? player.name : `${ws.name || 'İzleyici'} (izleyici)`,
      text,
      at: now,
    };
    room.chat.push(entry);
    if (room.chat.length > CHAT_HISTORY) room.chat.shift();
    const s = JSON.stringify({ t: 'chat', msg: entry });
    for (const p of room.players) send(p.ws, s);
    for (const w of room.spectators) send(w, s);
  },
};

// ================= WebSocket =================
const wss = new WebSocketServer({ server, maxPayload: 8 * 1024 });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.room = null;
  ws.player = null;
  ws.name = '';
  ws.on('pong', () => {
    ws.isAlive = true;
  });
  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg.t !== 'string' || !Object.hasOwn(handlers, msg.t)) return;
    try {
      handlers[msg.t](ws, msg);
    } catch (err) {
      console.error('Mesaj işlenemedi:', err);
    }
  });
  ws.on('close', () => {
    const room = ws.room;
    if (!room) return;
    if (room.spectators.delete(ws)) return cleanupRoom(room);
    const p = ws.player;
    if (p && p.ws === ws) {
      p.ws = null;
      p.connected = false;
      p.disconnectedAt = Date.now();
      broadcast(room);
    }
  });
});

// Ölü bağlantıları yakala
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 15_000);

// Uzun süre geri dönmeyen oyuncuları ve boş odaları temizle
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    let changed = false;
    for (let i = room.players.length - 1; i >= 0; i--) {
      const p = room.players[i];
      const grace = room.phase === 'lobby' ? LOBBY_GRACE_MS : GAME_GRACE_MS;
      if (!p.connected && now - p.disconnectedAt > grace) {
        removePlayer(room, i);
        changed = true;
      }
    }
    if (changed || (room.players.length === 0 && room.spectators.size === 0)) cleanupRoom(room);
  }
}, 5_000);

function lanAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a.address);
}

server.listen(PORT, () => {
  console.log('\n  Kâğıt Kalem hazır!\n');
  console.log(`  Bu bilgisayardan:      http://localhost:${PORT}`);
  for (const ip of lanAddresses()) console.log(`  Aynı Wi-Fi'daki biri:  http://${ip}:${PORT}`);
  console.log(`\n  Oyunlar: ${GAME_IDS.join(', ')}`);
  console.log('  Kapatmak için Ctrl+C\n');
});
