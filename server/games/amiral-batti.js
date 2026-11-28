'use strict';

/*
 * Amiral Battı (2 kişi)
 * Hız modu: sıra yok, iki taraf aynı anda ateş eder. Iskalayan kısa süre bekler, vuran hemen tekrar atar.
 * Klasik mod: sırayla atılır, vuran tekrar atar.
 */

const SIZE = 10;
const CELLS = SIZE * SIZE;
const FLEET = [
  { name: 'Uçak gemisi', len: 5 },
  { name: 'Muharebe gemisi', len: 4 },
  { name: 'Kruvazör', len: 3 },
  { name: 'Denizaltı', len: 3 },
  { name: 'Muhrip', len: 2 },
];
const PLACE_MS = 75_000;
const COUNTDOWN_MS = 3_000;
const TURN_MS = 20_000;
const HIT_COOLDOWN_MS = 250;

// ---------- Filo yardımcıları ----------
function shipCells(s) {
  const out = [];
  for (let k = 0; k < s.len; k++) {
    const r = s.r + (s.dir === 'v' ? k : 0);
    const c = s.c + (s.dir === 'h' ? k : 0);
    if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) return null;
    out.push(r * SIZE + c);
  }
  return out;
}

function neighbors(i) {
  const r = Math.floor(i / SIZE);
  const c = i % SIZE;
  const out = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const rr = r + dr;
      const cc = c + dc;
      if (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE) out.push(rr * SIZE + cc);
    }
  }
  return out;
}

// Gemi listesinin yerleşimini doğrular: tahtada, üst üste değil, birbirine değmiyor (çapraz dahil).
function occupancy(ships) {
  const occ = new Array(CELLS).fill(-1);
  for (let k = 0; k < ships.length; k++) {
    const s = ships[k];
    if (!s || !Number.isInteger(s.r) || !Number.isInteger(s.c) || !Number.isInteger(s.len) || !['h', 'v'].includes(s.dir)) return null;
    const cells = shipCells(s);
    if (!cells) return null;
    for (const i of cells) {
      if (occ[i] !== -1) return null;
      for (const j of neighbors(i)) if (occ[j] !== -1) return null;
    }
    for (const i of cells) occ[i] = k;
  }
  return occ;
}

function validFleet(ships) {
  if (!Array.isArray(ships) || ships.length !== FLEET.length) return null;
  if (ships.some((s, k) => !s || s.len !== FLEET[k].len)) return null;
  return occupancy(ships);
}

function randomFleet(rand) {
  for (;;) {
    const ships = [];
    for (const f of FLEET) {
      for (let t = 0; t < 400; t++) {
        const s = { r: rand(SIZE), c: rand(SIZE), len: f.len, dir: rand(2) ? 'h' : 'v' };
        if (occupancy([...ships, s])) {
          ships.push(s);
          break;
        }
      }
    }
    if (ships.length === FLEET.length) return ships;
  }
}

// ---------- Oyun akışı ----------
const opp = (g, id) => (g.ids[0] === id ? g.ids[1] : g.ids[0]);

function setPhase(g, ctx, phase, ms, next) {
  g.phase = phase;
  g.phaseStart = Date.now();
  if (ms) {
    g.deadline = ctx.schedule(ms, next);
  } else {
    g.deadline = 0;
    ctx.cancel();
  }
}

function setFleet(g, id, ships) {
  g.fleets[id] = ships.map(({ r, c, len, dir }) => ({ r, c, len, dir }));
  g.occ[id] = validFleet(g.fleets[id]);
}

function startCountdown(g, ctx) {
  setPhase(g, ctx, 'countdown', COUNTDOWN_MS, () => startBattle(g, ctx));
}

function startBattle(g, ctx) {
  g.battleStart = Date.now();
  if (g.mode === 'sirali') {
    g.turn = g.ids[ctx.rand(2)];
    setPhase(g, ctx, 'battle', TURN_MS, () => passTurn(g, ctx));
  } else {
    setPhase(g, ctx, 'battle', 0);
  }
}

function passTurn(g, ctx) {
  g.turn = opp(g, g.turn);
  g.phaseStart = Date.now();
  g.deadline = ctx.schedule(TURN_MS, () => passTurn(g, ctx));
  ctx.fx({ kind: 'turn', turn: g.turn, timeout: true });
}

function finish(g, ctx, winnerId) {
  ctx.cancel();
  g.phase = 'over';
  g.deadline = 0;
  g.finished = true;
  const fired = g.fired[winnerId];
  const acc = fired ? Math.round((g.hits[winnerId] / fired) * 100) : 0;
  g.result = {
    winners: [winnerId],
    text: `${g.names[winnerId]} rakibin bütün filosunu ${fired} atışta batırdı (%${acc} isabet).`,
  };
}

function create(ctx, { ids, names, settings }) {
  const g = {
    ids,
    names,
    mode: settings.mode,
    missCooldown: settings.cooldown,
    phase: 'place',
    phaseStart: 0,
    deadline: 0,
    battleStart: 0,
    fleets: {},
    occ: {},
    ready: {},
    shots: Object.fromEntries(ids.map((id) => [id, new Array(CELLS).fill(0)])), // id'nin rakibe attığı atışlar
    sunk: Object.fromEntries(ids.map((id) => [id, FLEET.map(() => false)])), // id'nin batan gemileri
    fired: Object.fromEntries(ids.map((id) => [id, 0])),
    hits: Object.fromEntries(ids.map((id) => [id, 0])),
    cooldownUntil: {},
    turn: null,
    last: null,
    finished: false,
    result: null,
  };
  setPhase(g, ctx, 'place', PLACE_MS, () => {
    // Süre doldu: hazır olmayanların gemileri rastgele dizilir.
    for (const id of g.ids) {
      if (!g.ready[id]) {
        setFleet(g, id, randomFleet(ctx.rand));
        g.ready[id] = true;
      }
    }
    startCountdown(g, ctx);
  });
  return g;
}

function action(g, ctx, pid, msg) {
  if (!g.ids.includes(pid)) return;

  switch (msg.a) {
    case 'place': {
      if (g.phase !== 'place' || g.ready[pid]) return;
      if (!validFleet(msg.ships)) return 'Gemi dizilimi geçersiz. Gemiler birbirine değmemeli.';
      setFleet(g, pid, msg.ships);
      g.ready[pid] = true;
      if (g.ids.every((id) => g.ready[id])) startCountdown(g, ctx);
      return;
    }
    case 'edit': {
      if (g.phase === 'place' && g.ready[pid]) g.ready[pid] = false;
      return;
    }
    case 'shoot': {
      if (g.phase !== 'battle') return;
      const i = msg.i;
      const shots = g.shots[pid];
      if (!Number.isInteger(i) || i < 0 || i >= CELLS || shots[i] !== 0) return;
      const now = Date.now();
      if (g.mode === 'sirali') {
        if (g.turn !== pid) return 'Sıra sende değil.';
      } else if (now < (g.cooldownUntil[pid] || 0)) {
        return;
      }

      const target = opp(g, pid);
      const k = g.occ[target][i];
      g.fired[pid] += 1;
      let res = 'miss';
      let ship = null;
      if (k >= 0) {
        shots[i] = 2;
        g.hits[pid] += 1;
        res = 'hit';
        const cells = shipCells(g.fleets[target][k]);
        if (cells.every((c) => shots[c] === 2)) {
          res = 'sunk';
          ship = FLEET[k].name;
          g.sunk[target][k] = true;
          // Batan geminin etrafında gemi olamaz: oraları su olarak işaretle.
          for (const c of cells) for (const j of neighbors(c)) if (shots[j] === 0) shots[j] = 1;
        }
      } else {
        shots[i] = 1;
      }
      g.last = { by: pid, i, res };
      ctx.fx({ kind: 'shot', by: pid, i, res, ship });

      if (g.sunk[target].every(Boolean)) return void finish(g, ctx, pid);
      if (g.mode === 'sirali') {
        if (res === 'miss') g.turn = target;
        g.phaseStart = now;
        g.deadline = ctx.schedule(TURN_MS, () => passTurn(g, ctx));
      } else {
        g.cooldownUntil[pid] = now + (res === 'miss' ? g.missCooldown : HIT_COOLDOWN_MS);
      }
      return;
    }
    default:
  }
}

function boardView(g, id, reveal) {
  const fleet = g.fleets[id];
  return {
    id,
    name: g.names[id],
    ready: !!g.ready[id],
    ships: reveal && fleet ? fleet : null,
    shots: g.shots[opp(g, id)].join(''), // bu denize atılan atışlar: 0 bilinmiyor, 1 su, 2 isabet
    sunk: g.sunk[id],
    sunkShips: fleet ? fleet.filter((_, k) => g.sunk[id][k]) : [],
    fired: g.fired[id],
    hits: g.hits[id],
  };
}

function view(g, ctx, vid) {
  const me = g.ids.includes(vid) ? vid : null;
  const order = me ? [me, opp(g, me)] : g.ids;
  const over = g.phase === 'over';
  const readyCount = g.ids.filter((id) => g.ready[id]).length;

  let status = '';
  let timer = null;
  let countdown = null;
  switch (g.phase) {
    case 'place':
      status = `Gemilerini yerleştir (${readyCount}/2 hazır)`;
      timer = { label: 'Süre', start: g.phaseStart, deadline: g.deadline };
      break;
    case 'countdown':
      status = 'Savaş başlıyor…';
      countdown = { deadline: g.deadline, text: g.mode === 'hiz' ? 'Hız modu: ateş serbest!' : 'Klasik mod: sırayla ateş' };
      break;
    case 'battle':
      if (g.mode === 'hiz') {
        status = 'Hız modu · ateş serbest! Iskalarsan kısa süre beklersin';
        timer = { label: 'Geçen', since: g.battleStart };
      } else {
        status = me ? (g.turn === me ? 'Sıra sende! Vurursan tekrar atarsın' : `Sıra rakipte: ${g.names[g.turn]}`) : `Sıra: ${g.names[g.turn]}`;
        timer = { label: 'Hamle', start: g.phaseStart, deadline: g.deadline };
      }
      break;
    default:
      status = 'Savaş bitti';
  }

  return {
    phase: g.phase,
    mode: g.mode,
    phaseStart: g.phaseStart,
    deadline: g.deadline,
    fleet: FLEET,
    boards: order.map((id) => boardView(g, id, over || id === me)),
    turn: g.turn,
    cooldownUntil: me ? g.cooldownUntil[me] || 0 : 0,
    missCooldown: g.missCooldown,
    last: g.last,
    status,
    timer,
    countdown,
    result: g.result,
  };
}

module.exports = {
  id: 'amiral-batti',
  name: 'Amiral Battı',
  tagline: 'Filonu diz, rakibin gemilerini ondan önce batır. Hız modunda sıra beklemek yok.',
  players: [2, 2],
  minutes: '5–10 dk',
  howTo: [
    '5 gemini 10×10 denize yerleştir. Gemiler birbirine değemez, çapraz da dahil.',
    'Hız modunda sıra yok, ikiniz aynı anda ateş edersiniz. Iskalarsan kısa süre beklersin, vurursan hemen tekrar atarsın.',
    'Klasik modda sırayla atılır, vuran tekrar atar.',
    'Batan geminin çevresi otomatik olarak su işaretlenir.',
    'Rakibin bütün filosunu ilk batıran kazanır.',
  ],
  settingsSchema: [
    {
      key: 'mode',
      type: 'choice',
      label: 'Mod',
      default: 'hiz',
      options: [
        { value: 'hiz', label: 'Hız (aynı anda)' },
        { value: 'sirali', label: 'Klasik (sırayla)' },
      ],
    },
    {
      key: 'cooldown',
      type: 'choice',
      label: 'Hız modunda ıska cezası',
      default: 1200,
      options: [
        { value: 800, label: '0,8 sn' },
        { value: 1200, label: '1,2 sn' },
        { value: 2000, label: '2 sn' },
      ],
    },
  ],
  FLEET,
  validFleet,
  randomFleet,
  create,
  action,
  view,
};
