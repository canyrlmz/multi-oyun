'use strict';

/*
 * Hedef Sayı (1–8 kişi)
 * 6 sayı (5 küçük + 1 büyük) ve 101–999 arası bir hedef verilir.
 * Dört işlemle hedefe en yakın sonucu bulmaya çalışılır. Her sayı en fazla bir kez kullanılır,
 * bölme tam bölünmeli, ara sonuçlar pozitif tam sayı olmalıdır.
 * Puan: tam isabet 10 (ilk bulana +2), 5'e kadar uzak 7, 10'a kadar 5, 25'e kadar 2.
 */

const COUNTDOWN_MS = 3_000;
const RESULTS_MS = 9_000;
const LARGE = [25, 50, 75, 100];
const MAX_EXPR = 160;

/* ---------- güvenli ifade ayrıştırıcı (eval yok) ---------- */
function evaluate(raw, allowed) {
  const src = String(raw || '').replace(/\s+/g, '').replace(/[x×]/g, '*').replace(/÷/g, '/');
  if (!src || src.length > MAX_EXPR || !/^[0-9+\-*/()]+$/.test(src)) return { error: 'İfade sadece sayılar, + − × ÷ ve parantez içerebilir.' };
  let pos = 0;
  const used = [];
  const fail = (msg) => { throw new Error(msg); };

  function number() {
    const m = /^\d+/.exec(src.slice(pos));
    if (!m) fail('İfade eksik ya da hatalı.');
    pos += m[0].length;
    const n = Number(m[0]);
    used.push(n);
    return n;
  }
  function factor() {
    if (src[pos] === '(') {
      pos += 1;
      const v = expr();
      if (src[pos] !== ')') fail('Parantez kapanmamış.');
      pos += 1;
      return v;
    }
    return number();
  }
  function term() {
    let v = factor();
    while (src[pos] === '*' || src[pos] === '/') {
      const op = src[pos++];
      const b = factor();
      if (op === '*') v *= b;
      else {
        if (b === 0 || v % b !== 0) fail('Bölme tam bölünmeli.');
        v /= b;
      }
    }
    return v;
  }
  function expr() {
    let v = term();
    while (src[pos] === '+' || src[pos] === '-') {
      const op = src[pos++];
      const b = term();
      v = op === '+' ? v + b : v - b;
      if (v <= 0) fail('Ara sonuçlar pozitif olmalı.');
    }
    return v;
  }

  try {
    const value = expr();
    if (pos !== src.length) fail('İfade hatalı.');
    const pool = [...allowed];
    for (const n of used) {
      const k = pool.indexOf(n);
      if (k < 0) fail(`${n} sayısı elinde yok ya da birden fazla kullandın.`);
      pool.splice(k, 1);
    }
    if (!Number.isSafeInteger(value) || value <= 0) fail('Sonuç pozitif bir tam sayı olmalı.');
    return { value, expr: src };
  } catch (err) {
    return { error: err.message };
  }
}

function points(dist) {
  if (dist === 0) return 10;
  if (dist <= 5) return 7;
  if (dist <= 10) return 5;
  if (dist <= 25) return 2;
  return 0;
}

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

function startRound(g, ctx) {
  if (g.round >= g.rounds) return finish(g, ctx);
  g.round += 1;
  g.numbers = [...Array.from({ length: 5 }, () => 1 + ctx.rand(9)), LARGE[ctx.rand(LARGE.length)]];
  g.target = 101 + ctx.rand(899);
  g.best = {};
  g.firstExact = null;
  g.roundRows = null;
  setPhase(g, ctx, 'countdown', COUNTDOWN_MS, () => {
    setPhase(g, ctx, 'round', g.timeMs, () => endRound(g, ctx));
  });
}

function endRound(g, ctx) {
  const rows = [...g.active].map((id) => {
    const b = g.best[id];
    let pts = b ? points(b.dist) : 0;
    if (b && b.dist === 0 && g.firstExact === id) pts += 2;
    g.scores[id] += pts;
    return { id, name: g.names[id], value: b?.value ?? null, expr: b?.expr ?? null, dist: b?.dist ?? null, pts, first: g.firstExact === id };
  });
  rows.sort((a, b) => (a.dist ?? Infinity) - (b.dist ?? Infinity) || (g.best[a.id]?.at ?? 0) - (g.best[b.id]?.at ?? 0));
  g.roundRows = rows;
  setPhase(g, ctx, 'results', RESULTS_MS, () => startRound(g, ctx));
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
    text: `${g.rounds} tur bitti. ` + active.sort((a, b) => g.scores[b] - g.scores[a]).map((id) => `${g.names[id]}: ${g.scores[id]}`).join(' · '),
  };
}

function create(ctx, { ids, names, settings }) {
  const g = {
    ids,
    names,
    active: new Set(ids),
    rounds: settings.rounds,
    timeMs: settings.time * 1000,
    phase: 'countdown',
    phaseStart: 0,
    deadline: 0,
    round: 0,
    numbers: [],
    target: 0,
    best: {},
    firstExact: null,
    roundRows: null,
    scores: Object.fromEntries(ids.map((id) => [id, 0])),
    finished: false,
    result: null,
  };
  startRound(g, ctx);
  return g;
}

function action(g, ctx, pid, msg) {
  if (msg.a !== 'submit' || g.phase !== 'round' || !g.active.has(pid)) return;
  const res = evaluate(msg.expr, g.numbers);
  if (res.error) return res.error;
  const dist = Math.abs(g.target - res.value);
  const prev = g.best[pid];
  if (prev && prev.dist <= dist) return `Daha iyisini zaten bulmuştun (${prev.dist === 0 ? 'tam isabet' : `${prev.dist} uzak`}).`;
  g.best[pid] = { value: res.value, expr: res.expr, dist, at: Date.now() };
  if (dist === 0 && !g.firstExact) g.firstExact = pid;
  ctx.fx({ kind: 'submit', by: pid, dist, name: g.names[pid] });
  if ([...g.active].every((id) => g.best[id]?.dist === 0)) endRound(g, ctx);
}

function onLeave(g, ctx, pid) {
  g.active.delete(pid);
  if (g.active.size < 1) return 'abort';
  if (g.phase === 'round' && [...g.active].every((id) => g.best[id]?.dist === 0)) endRound(g, ctx);
  return 'continue';
}

function view(g, ctx, vid) {
  const me = g.active.has(vid) ? vid : null;
  const label = `Tur ${g.round}/${g.rounds}`;
  let status = '';
  let timer = null;
  let countdown = null;
  if (g.phase === 'countdown') {
    status = `${label} başlıyor…`;
    countdown = { deadline: g.deadline, text: 'Sayılar geliyor!' };
  } else if (g.phase === 'round') {
    status = `${label} · hedef ${g.target}`;
    timer = { label: 'Süre', start: g.phaseStart, deadline: g.deadline };
  } else if (g.phase === 'results') {
    status = `${label} sonuçları`;
    timer = { label: 'Sonraki tur', start: g.phaseStart, deadline: g.deadline };
  } else {
    status = 'Oyun bitti';
  }
  const showNumbers = g.phase !== 'countdown';
  return {
    phase: g.phase,
    round: g.round,
    rounds: g.rounds,
    numbers: showNumbers ? g.numbers : [],
    target: showNumbers ? g.target : null,
    myBest: me && g.best[me] ? { value: g.best[me].value, expr: g.best[me].expr, dist: g.best[me].dist } : null,
    players: g.ids.map((id) => ({
      id,
      name: g.names[id],
      active: g.active.has(id),
      score: g.scores[id],
      dist: g.best[id]?.dist ?? null, // ifadeler tur sonuna kadar gizli
    })),
    rows: ['results', 'over'].includes(g.phase) ? g.roundRows : null,
    status,
    timer,
    countdown,
    result: g.result,
  };
}

module.exports = {
  id: 'hedef-sayi',
  name: 'Hedef Sayı',
  tagline: '6 sayı, 1 hedef. Dört işlemle hedefe en yakın sonucu ilk bulan kazanır. Tek başına da oynanır.',
  players: [1, 8],
  minutes: '5–10 dk',
  howTo: [
    'Her turda 6 sayı ve 101–999 arası bir hedef çıkar.',
    'İki sayıya ve bir işleme tıkla; sonuç yeni bir kart olur. Böyle böyle hedefe yaklaş.',
    'Her sayıyı en fazla bir kez kullanabilirsin. Bölme tam bölünmeli, sonuçlar pozitif olmalı.',
    'İstediğin kartı “Gönder” ile yolla. Süre bitene kadar daha iyisini bulursan tekrar gönderebilirsin.',
    'Puan: tam isabet 10 (ilk bulana +2), 5\'e kadar uzak 7, 10\'a kadar 5, 25\'e kadar 2.',
  ],
  settingsSchema: [
    {
      key: 'rounds',
      type: 'choice',
      label: 'Tur sayısı',
      default: 5,
      options: [3, 5, 7].map((v) => ({ value: v, label: `${v} tur` })),
    },
    {
      key: 'time',
      type: 'choice',
      label: 'Tur süresi',
      default: 90,
      options: [60, 90, 120].map((v) => ({ value: v, label: `${v} sn` })),
    },
  ],
  evaluate,
  points,
  create,
  action,
  view,
  onLeave,
};
