'use strict';

/*
 * Doldur & Bul (2 kişi)
 * Dolduran gizli sayıyı seçer ve arayan bulana kadar 10x10 kâğıdına kutu doldurur.
 * Roller her turda değişir, 100 kutuyu ilk dolduran kazanır.
 */

const BOARD = 100;
const PREP_MS = 20_000;
const COUNTDOWN_MS = 3_000;
const REVEAL_MS = 3_000;
const PLAY_MAX_MS = 90_000;
const MAX_FILLS_PER_SEC = 16;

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

function available(g) {
  const used = new Set(g.used);
  const list = [];
  for (let n = 1; n <= g.settings.maxNumber; n++) if (!used.has(n)) list.push(n);
  return list;
}

function startPrep(g, ctx) {
  if (available(g).length === 0) return finish(g, ctx, 'numbers');
  g.round += 1;
  g.secret = null;
  g.guesses = [];
  g.roundFilled = 0;
  g.ready = {};
  setPhase(g, ctx, 'prep', PREP_MS, () => {
    // Süre doldu: sayı seçilmediyse rastgele seç.
    if (g.secret == null) {
      const list = available(g);
      g.secret = list[ctx.rand(list.length)];
    }
    startCountdown(g, ctx);
  });
}

function startCountdown(g, ctx) {
  setPhase(g, ctx, 'countdown', COUNTDOWN_MS, () => {
    setPhase(g, ctx, 'play', PLAY_MAX_MS, () => endRound(g, ctx, false));
  });
}

function endRound(g, ctx, found) {
  const fillerId = g.ids[g.filler];
  const finderId = g.ids[1 - g.filler];
  g.used.push(g.secret);
  g.lastResult = {
    round: g.round,
    secret: g.secret,
    found,
    filled: g.roundFilled,
    tries: g.guesses.length + (found ? 1 : 0),
    fillerName: g.names[fillerId],
    finderName: g.names[finderId],
  };
  if (found) ctx.fx({ kind: 'found', n: g.secret });
  setPhase(g, ctx, 'reveal', REVEAL_MS, () => {
    g.filler = 1 - g.filler; // roller değişir
    startPrep(g, ctx);
  });
}

function finish(g, ctx, reason, winnerId) {
  ctx.cancel();
  if (winnerId === undefined) {
    const [a, b] = g.ids.map((id) => g.scores[id]);
    winnerId = a === b ? null : a > b ? g.ids[0] : g.ids[1];
  }
  g.phase = 'over';
  g.deadline = 0;
  g.finished = true;
  let text;
  if (reason === 'full') {
    text = `${g.names[winnerId]} 100 kutunun hepsini doldurdu.`;
    if (g.secret != null) text += ` Son turun gizli sayısı ${g.secret} idi.`;
  } else {
    text = 'Seçilecek sayı kalmadı, en çok kutuyu dolduran kazandı.';
  }
  g.result = { winners: winnerId ? [winnerId] : [], text };
}

function create(ctx, { ids, names, settings }) {
  const g = {
    ids,
    names,
    settings,
    phase: 'prep',
    phaseStart: 0,
    deadline: 0,
    round: 0,
    filler: ctx.rand(2),
    boards: Object.fromEntries(ids.map((id) => [id, new Array(BOARD).fill(0)])),
    scores: Object.fromEntries(ids.map((id) => [id, 0])),
    ready: {},
    fillTimes: {},
    secret: null,
    used: [],
    guesses: [],
    roundFilled: 0,
    lastResult: null,
    finished: false,
    result: null,
  };
  startPrep(g, ctx);
  return g;
}

function action(g, ctx, pid, msg) {
  const me = g.ids.indexOf(pid);
  if (me < 0) return;
  const isFiller = me === g.filler;

  switch (msg.a) {
    case 'pick': {
      if (g.phase !== 'prep' || !isFiller || g.ready[pid]) return;
      if (!available(g).includes(msg.n)) return;
      g.secret = msg.n;
      return;
    }
    case 'ready': {
      if (g.phase !== 'prep' || g.ready[pid]) return;
      if (isFiller && g.secret == null) return 'Önce hedef sayıyı seç.';
      g.ready[pid] = true;
      if (g.ids.every((id) => g.ready[id])) startCountdown(g, ctx);
      return;
    }
    case 'fill': {
      if (g.phase !== 'play' || !isFiller) return;
      const i = msg.i;
      const board = g.boards[pid];
      if (!Number.isInteger(i) || i < 0 || i >= BOARD || board[i]) return;
      const now = Date.now();
      const times = (g.fillTimes[pid] || []).filter((t) => now - t < 1000);
      g.fillTimes[pid] = times;
      if (times.length >= MAX_FILLS_PER_SEC) return; // otomatik tıklayıcı sınırı
      times.push(now);
      board[i] = 1;
      g.scores[pid] += 1;
      g.roundFilled += 1;
      if (g.scores[pid] >= BOARD) finish(g, ctx, 'full', pid);
      return;
    }
    case 'guess': {
      if (g.phase !== 'play' || isFiller) return;
      const n = msg.n;
      if (!Number.isInteger(n) || n < 1 || n > g.settings.maxNumber) return;
      if (g.used.includes(n) || g.guesses.some((x) => x.n === n)) return;
      if (n === g.secret) return void endRound(g, ctx, true);
      const hint = g.settings.hints ? (n < g.secret ? 'up' : 'down') : null;
      g.guesses.push({ n, hint });
      ctx.fx({ kind: 'miss', n, hint });
      return;
    }
    default:
  }
}

function view(g, ctx, vid) {
  const fillerId = g.ids[g.filler];
  const finderId = g.ids[1 - g.filler];
  const isFiller = vid === fillerId;
  const secretVisible = g.phase === 'over' || (isFiller && ['prep', 'countdown', 'play'].includes(g.phase));
  const readyCount = g.ids.filter((id) => g.ready[id]).length;
  const fillerName = g.names[fillerId];
  const finderName = g.names[finderId];

  let status = '';
  let timer = null;
  let countdown = null;
  switch (g.phase) {
    case 'prep':
      status = `Tur #${g.round} hazırlığı · hedef sayı seçimi & hazır (${readyCount}/2)`;
      timer = { label: 'Süre', start: g.phaseStart, deadline: g.deadline };
      break;
    case 'countdown':
      status = `Tur #${g.round} başlıyor…`;
      countdown = {
        deadline: g.deadline,
        text: isFiller ? 'Kâğıdını doldurmaya hazırlan!' : vid ? 'Sayıyı bulmaya hazırlan!' : `${fillerName} dolduracak, ${finderName} arayacak`,
      };
      break;
    case 'play':
      status = `${fillerName} dolduruyor · ${finderName} arıyor`;
      timer = { label: 'Geçen', since: g.phaseStart };
      break;
    case 'reveal':
      status = g.lastResult.found ? `Hedef (${g.lastResult.secret}) bulundu!` : 'Süre doldu!';
      break;
    default:
      status = 'Oyun bitti';
  }

  return {
    phase: g.phase,
    phaseStart: g.phaseStart,
    deadline: g.deadline,
    round: g.round,
    fillerId,
    maxNumber: g.settings.maxNumber,
    hints: g.settings.hints,
    players: g.ids.map((id) => ({
      id,
      name: g.names[id],
      score: g.scores[id],
      board: g.boards[id].join(''),
      ready: !!g.ready[id],
    })),
    secret: secretVisible ? g.secret : null,
    used: g.used,
    guesses: g.guesses,
    roundFilled: g.roundFilled,
    lastResult: g.lastResult,
    status,
    timer,
    countdown,
    result: g.result,
  };
}

module.exports = {
  id: 'doldur-bul',
  name: 'Doldur & Bul',
  tagline: 'Biri gizli sayıyı seçip kâğıdını doldurur, diğeri o sayıyı bulmaya koşar.',
  players: [2, 2],
  minutes: '5–10 dk',
  howTo: [
    'Her turda roller değişir: biri gizli sayıyı seçer, diğeri o sayıyı arar.',
    'Arayan sayıyı bulana kadar dolduran kendi 10×10 kâğıdındaki kutulara tek tek tıklar.',
    'Her yanlış tahminde “daha büyük / daha küçük” ipucu gelir.',
    'Seçilen sayının üstü çizilir, bir daha seçilemez.',
    '100 kutunun hepsini ilk dolduran kazanır.',
  ],
  settingsSchema: [
    { key: 'hints', type: 'toggle', label: 'Yanlış tahminde büyük / küçük ipucu', default: true },
    {
      key: 'maxNumber',
      type: 'choice',
      label: 'Sayı aralığı',
      default: 64,
      options: [
        { value: 32, label: '1–32' },
        { value: 64, label: '1–64' },
        { value: 100, label: '1–100' },
      ],
    },
  ],
  create,
  action,
  view,
};
