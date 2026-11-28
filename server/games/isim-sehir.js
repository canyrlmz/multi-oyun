'use strict';

/*
 * İsim-Şehir-Hayvan (2–10 kişi)
 * Her turda bir harf çekilir, herkes kategorileri o harfle doldurur.
 * Bütün kutuları dolduran STOP diyebilir, diğerlerine 5 saniye kalır.
 * Sonra şüpheli cevaplar oylanır ve puanlar hesaplanır:
 *   farklı cevap 10, aynı cevap 5, kategoride geçerli cevabı olan tek kişiysen 20.
 */

const CATEGORY_OPTIONS = ['İsim', 'Şehir', 'Hayvan', 'Bitki', 'Eşya', 'Ülke', 'Meslek', 'Ünlü', 'Yemek', 'Marka'];
const LETTERS = [...'ABCÇDEFGHIİKLMNOÖPRSŞTUÜVYZ']; // Ğ ve J yok
const LETTER_MS = 2_500;
const STOP_GRACE_MS = 5_000;
const REVIEW_MS = 45_000;
const RESULTS_MS = 8_000;
const MAX_ANSWER = 30;

const lower = (s) => s.toLocaleLowerCase('tr');

function normalize(s) {
  return lower(String(s || ''))
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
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
  const pool = LETTERS.filter((l) => !g.usedLetters.includes(l));
  g.letter = pool[ctx.rand(pool.length)];
  g.usedLetters.push(g.letter);
  g.answers = {};
  g.auto = {};
  g.votes = {};
  g.done = new Set();
  g.stopBy = null;
  g.roundPts = null;
  setPhase(g, ctx, 'letter', LETTER_MS, () => {
    setPhase(g, ctx, 'write', g.time * 1000, () => startReview(g, ctx));
  });
}

function storeAnswers(g, pid, raw) {
  if (!raw || typeof raw !== 'object') return;
  const mine = (g.answers[pid] ||= {});
  for (const cat of g.cats) {
    if (typeof raw[cat] === 'string') mine[cat] = raw[cat].replace(/[\u0000-\u001f<>]/g, '').slice(0, MAX_ANSWER);
  }
}

function startReview(g, ctx) {
  const letter = lower(g.letter);
  for (const id of g.active) {
    g.auto[id] = {};
    for (const cat of g.cats) {
      const text = normalize(g.answers[id]?.[cat]);
      g.auto[id][cat] = !text ? 'empty' : text.startsWith(letter) ? 'ok' : 'letter';
    }
  }
  setPhase(g, ctx, 'review', REVIEW_MS, () => finishReview(g, ctx));
}

function rejectCount(g, id, cat) {
  return g.votes[`${id}|${cat}`]?.size || 0;
}

function isValid(g, id, cat) {
  if (g.auto[id]?.[cat] !== 'ok') return false;
  const voters = g.active.size - 1;
  return !(voters > 0 && rejectCount(g, id, cat) * 2 > voters);
}

function finishReview(g, ctx) {
  const pts = {};
  for (const id of g.active) pts[id] = {};
  for (const cat of g.cats) {
    const valid = [...g.active].filter((id) => isValid(g, id, cat));
    const counts = new Map();
    for (const id of valid) {
      const key = normalize(g.answers[id][cat]);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    for (const id of g.active) {
      let p = 0;
      if (valid.includes(id)) {
        if (valid.length === 1) p = 20;
        else p = counts.get(normalize(g.answers[id][cat])) > 1 ? 5 : 10;
      }
      pts[id][cat] = p;
      g.scores[id] += p;
    }
  }
  g.roundPts = pts;
  // Sonuçları göster; son turdaysak startRound oyunu bitirir.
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
    text: `${winners.map((id) => g.names[id]).join(', ')} ${best} puanla ${winners.length > 1 ? 'berabere bitirdi' : 'kazandı'}.`,
  };
}

function maybeFinishReview(g, ctx) {
  const waiting = [...g.active].filter((id) => ctx.isConnected(id) && !g.done.has(id));
  if (waiting.length === 0) finishReview(g, ctx);
}

function create(ctx, { ids, names, settings }) {
  const g = {
    ids,
    names,
    active: new Set(ids),
    cats: settings.categories,
    rounds: settings.rounds,
    time: settings.time,
    phase: 'letter',
    phaseStart: 0,
    deadline: 0,
    round: 0,
    letter: null,
    usedLetters: [],
    answers: {},
    auto: {},
    votes: {},
    done: new Set(),
    stopBy: null,
    scores: Object.fromEntries(ids.map((id) => [id, 0])),
    roundPts: null,
    finished: false,
    result: null,
  };
  startRound(g, ctx);
  return g;
}

function action(g, ctx, pid, msg) {
  if (!g.active.has(pid)) return;

  switch (msg.a) {
    case 'answers': {
      if (g.phase !== 'write') return;
      storeAnswers(g, pid, msg.answers);
      return;
    }
    case 'stop': {
      if (g.phase !== 'write') return;
      storeAnswers(g, pid, msg.answers);
      if (g.stopBy) return;
      const mine = g.answers[pid] || {};
      if (!g.cats.every((cat) => normalize(mine[cat]))) return 'STOP için bütün kutuları doldur.';
      g.stopBy = pid;
      if (g.deadline - Date.now() > STOP_GRACE_MS) g.deadline = ctx.schedule(STOP_GRACE_MS, () => startReview(g, ctx));
      ctx.fx({ kind: 'stop', by: pid, name: g.names[pid] });
      return;
    }
    case 'vote': {
      if (g.phase !== 'review' || g.done.has(pid)) return;
      const { id, cat } = msg;
      if (id === pid || !g.active.has(id) || !g.cats.includes(cat) || g.auto[id]?.[cat] !== 'ok') return;
      const key = `${id}|${cat}`;
      const set = (g.votes[key] ||= new Set());
      if (msg.reject) set.add(pid);
      else set.delete(pid);
      return;
    }
    case 'done': {
      if (g.phase !== 'review') return;
      g.done.add(pid);
      maybeFinishReview(g, ctx);
      return;
    }
    default:
  }
}

function onLeave(g, ctx, pid) {
  g.active.delete(pid);
  if (g.active.size < 2) return 'abort';
  for (const set of Object.values(g.votes)) set.delete(pid);
  if (g.phase === 'review') maybeFinishReview(g, ctx);
  return 'continue';
}

function view(g, ctx, vid) {
  const me = g.active.has(vid) ? vid : null;
  const showAll = ['review', 'results', 'over'].includes(g.phase);
  const roundLabel = `Tur ${g.round}/${g.rounds}`;

  let status = '';
  let timer = null;
  switch (g.phase) {
    case 'letter':
      status = `${roundLabel} · harf çekiliyor…`;
      break;
    case 'write':
      status = g.stopBy ? `${g.names[g.stopBy]} STOP dedi! Son saniyeler…` : `${roundLabel} · harf: ${g.letter}`;
      timer = { label: 'Süre', start: g.phaseStart, deadline: g.deadline };
      break;
    case 'review':
      status = `Oylama · uymayan cevapları işaretle (${g.done.size}/${g.active.size})`;
      timer = { label: 'Oylama', start: g.phaseStart, deadline: g.deadline };
      break;
    case 'results':
      status = `${roundLabel} sonuçları`;
      break;
    default:
      status = 'Oyun bitti';
  }

  const cell = (id, cat) => {
    const c = { text: g.answers[id]?.[cat] || '', auto: g.auto[id]?.[cat] || 'empty' };
    if (g.phase === 'review') {
      c.rejects = rejectCount(g, id, cat);
      c.myVote = !!(me && g.votes[`${id}|${cat}`]?.has(me));
    } else {
      c.valid = isValid(g, id, cat);
      c.pts = g.roundPts?.[id]?.[cat] ?? 0;
    }
    return c;
  };

  return {
    phase: g.phase,
    phaseStart: g.phaseStart,
    deadline: g.deadline,
    round: g.round,
    rounds: g.rounds,
    letter: g.letter,
    cats: g.cats,
    stopBy: g.stopBy ? g.names[g.stopBy] : null,
    players: g.ids.map((id) => ({
      id,
      name: g.names[id],
      active: g.active.has(id),
      score: g.scores[id],
      filled: g.phase === 'write' ? g.cats.filter((cat) => normalize(g.answers[id]?.[cat])).length : null,
      done: g.done.has(id),
      roundTotal: g.roundPts?.[id] ? Object.values(g.roundPts[id]).reduce((a, b) => a + b, 0) : null,
    })),
    myAnswers: me && g.phase === 'write' ? g.answers[me] || {} : null,
    table: showAll ? [...g.active].map((id) => ({ id, name: g.names[id], cells: Object.fromEntries(g.cats.map((cat) => [cat, cell(id, cat)])) })) : null,
    voters: g.active.size - 1,
    status,
    timer,
    countdown: null,
    result: g.result,
  };
}

module.exports = {
  id: 'isim-sehir',
  name: 'İsim-Şehir',
  tagline: 'Harf çekilir, kategoriler doldurulur. İlk bitiren STOP der, sonra cevaplar oylanır.',
  players: [2, 10],
  minutes: '10–15 dk',
  howTo: [
    'Her turda bir harf çekilir. Bütün kategorilere o harfle başlayan birer cevap yaz.',
    'Bütün kutuları dolduran STOP diyebilir, diğerlerine 5 saniye kalır.',
    'Sonra cevaplar herkese açılır. Uymayanları ✗ ile işaretle; diğer oyuncuların yarısından fazlası işaretlerse cevap geçersiz sayılır.',
    'Puanlar: farklı cevap 10, aynı cevap 5. Kategoride geçerli cevabı olan tek kişiysen 20.',
    'Son turun sonunda en çok puanı olan kazanır.',
  ],
  settingsSchema: [
    {
      key: 'categories',
      type: 'multi',
      label: 'Kategoriler',
      default: ['İsim', 'Şehir', 'Hayvan', 'Bitki', 'Eşya', 'Ülke'],
      min: 3,
      max: 8,
      options: CATEGORY_OPTIONS.map((v) => ({ value: v, label: v })),
    },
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
  normalize,
  create,
  action,
  view,
  onLeave,
};
