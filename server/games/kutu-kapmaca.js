'use strict';

/*
 * Kutu Kapmaca (2–4 kişi)
 * Sırayla iki nokta arasına çizgi çekilir. Kutunun 4. kenarını çizen kutuyu alır ve tekrar oynar.
 * Bütün kutular dolunca en çok kutusu olan kazanır.
 * Hamle süresi dolarsa o oyuncu adına rastgele bir çizgi çekilir.
 */

const COUNTDOWN_MS = 3_000;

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

const hCount = (g) => (g.n + 1) * g.n; // yatay çizgiler: (n+1) satır x n
const vCount = (g) => g.n * (g.n + 1); // dikey çizgiler: n satır x (n+1)

// Bir çizginin dokunduğu kutular
function boxesOf(g, t, i) {
  const n = g.n;
  const out = [];
  if (t === 'h') {
    const r = Math.floor(i / n);
    const c = i % n;
    if (r > 0) out.push((r - 1) * n + c);
    if (r < n) out.push(r * n + c);
  } else {
    const r = Math.floor(i / (n + 1));
    const c = i % (n + 1);
    if (c > 0) out.push(r * n + c - 1);
    if (c < n) out.push(r * n + c);
  }
  return out;
}

function boxDone(g, b) {
  const n = g.n;
  const r = Math.floor(b / n);
  const c = b % n;
  return g.H[r * n + c] && g.H[(r + 1) * n + c] && g.V[r * (n + 1) + c] && g.V[r * (n + 1) + c + 1];
}

function turnId(g) {
  return g.ids[g.turn];
}

function nextTurn(g) {
  for (let k = 1; k <= g.ids.length; k++) {
    const idx = (g.turn + k) % g.ids.length;
    if (g.active.has(g.ids[idx])) {
      g.turn = idx;
      return;
    }
  }
}

function startTurn(g, ctx) {
  setPhase(g, ctx, 'play', g.turnMs, () => {
    // Süre doldu: rastgele bir boş çizgi çek
    const free = [];
    g.H.forEach((v, i) => { if (!v) free.push(['h', i]); });
    g.V.forEach((v, i) => { if (!v) free.push(['v', i]); });
    const [t, i] = free[ctx.rand(free.length)];
    ctx.fx({ kind: 'auto', by: turnId(g), name: g.names[turnId(g)] });
    draw(g, ctx, turnId(g), t, i);
  });
}

function draw(g, ctx, pid, t, i) {
  const arr = t === 'h' ? g.H : g.V;
  const me = g.ids.indexOf(pid);
  arr[i] = me + 1;
  g.last = { t, i };
  let gained = 0;
  for (const b of boxesOf(g, t, i)) {
    if (!g.boxes[b] && boxDone(g, b)) {
      g.boxes[b] = me + 1;
      g.scores[pid] += 1;
      gained += 1;
    }
  }
  ctx.fx({ kind: 'line', by: pid, gained });
  if (g.boxes.every(Boolean)) return finish(g, ctx);
  if (!gained) nextTurn(g);
  startTurn(g, ctx);
}

function finish(g, ctx) {
  ctx.cancel();
  g.phase = 'over';
  g.deadline = 0;
  g.finished = true;
  const active = [...g.active];
  const best = Math.max(...active.map((id) => g.scores[id]));
  const winners = active.filter((id) => g.scores[id] === best);
  g.result = {
    winners: winners.length === active.length && active.length > 1 ? [] : winners,
    text: active
      .sort((a, b) => g.scores[b] - g.scores[a])
      .map((id) => `${g.names[id]}: ${g.scores[id]} kutu`)
      .join(' · '),
  };
}

function create(ctx, { ids, names, settings }) {
  const n = settings.size;
  const g = {
    ids,
    names,
    active: new Set(ids),
    n,
    turnMs: settings.turn * 1000,
    phase: 'countdown',
    phaseStart: 0,
    deadline: 0,
    H: new Array((n + 1) * n).fill(0),
    V: new Array(n * (n + 1)).fill(0),
    boxes: new Array(n * n).fill(0),
    scores: Object.fromEntries(ids.map((id) => [id, 0])),
    turn: ctx.rand(ids.length),
    last: null,
    finished: false,
    result: null,
  };
  setPhase(g, ctx, 'countdown', COUNTDOWN_MS, () => startTurn(g, ctx));
  return g;
}

function action(g, ctx, pid, msg) {
  if (msg.a !== 'line' || g.phase !== 'play') return;
  if (turnId(g) !== pid) return 'Sıra sende değil.';
  const { d: t, i } = msg; // d: 'h' yatay, 'v' dikey
  if (t !== 'h' && t !== 'v') return;
  const max = t === 'h' ? hCount(g) : vCount(g);
  if (!Number.isInteger(i) || i < 0 || i >= max) return;
  if ((t === 'h' ? g.H : g.V)[i]) return;
  draw(g, ctx, pid, t, i);
}

function onLeave(g, ctx, pid) {
  g.active.delete(pid);
  if (g.active.size < 2) return 'abort';
  if (g.phase === 'play' && turnId(g) === pid) {
    nextTurn(g);
    startTurn(g, ctx);
  }
  return 'continue';
}

function view(g, ctx, vid) {
  const tid = g.phase === 'play' ? turnId(g) : null;
  let status = '';
  let timer = null;
  let countdown = null;
  if (g.phase === 'countdown') {
    status = 'Oyun başlıyor…';
    countdown = { deadline: g.deadline, text: `${g.names[turnId(g)]} başlıyor` };
  } else if (g.phase === 'play') {
    status = vid === tid ? 'Sıra sende! Bir çizgi çek' : `Sıra: ${g.names[tid]}`;
    timer = { label: 'Hamle', start: g.phaseStart, deadline: g.deadline };
  } else {
    status = 'Oyun bitti';
  }
  return {
    phase: g.phase,
    n: g.n,
    H: g.H.join(''),
    V: g.V.join(''),
    boxes: g.boxes.join(''),
    players: g.ids.map((id, i) => ({ id, name: g.names[id], mark: i + 1, score: g.scores[id], active: g.active.has(id) })),
    turnId: tid,
    last: g.last,
    left: g.boxes.filter((b) => !b).length,
    status,
    timer,
    countdown,
    result: g.result,
  };
}

module.exports = {
  id: 'kutu-kapmaca',
  name: 'Kutu Kapmaca',
  tagline: 'Noktaları birleştir, kutunun son kenarını çizen kutuyu kapar ve tekrar oynar. Defter arkasının strateji oyunu.',
  players: [2, 4],
  minutes: '5–10 dk',
  howTo: [
    'Sırası gelen, yan yana iki nokta arasına bir çizgi çeker.',
    'Bir kutunun dördüncü kenarını çizen kutuyu alır ve bir hamle daha yapar.',
    'Dikkat: bir kutuya üçüncü kenarı çizersen dördüncüyü rakibine hediye edersin!',
    'Hamle süresi dolarsa senin yerine rastgele bir çizgi çekilir.',
    'Bütün kutular dolunca en çok kutusu olan kazanır.',
  ],
  settingsSchema: [
    {
      key: 'size',
      type: 'choice',
      label: 'Tahta boyutu',
      default: 5,
      options: [
        { value: 4, label: '4×4 kutu' },
        { value: 5, label: '5×5 kutu' },
        { value: 6, label: '6×6 kutu' },
      ],
    },
    {
      key: 'turn',
      type: 'choice',
      label: 'Hamle süresi',
      default: 20,
      options: [
        { value: 10, label: '10 sn' },
        { value: 20, label: '20 sn' },
        { value: 30, label: '30 sn' },
      ],
    },
  ],
  create,
  action,
  view,
  onLeave,
};
