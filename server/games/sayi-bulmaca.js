'use strict';

/*
 * Sayı Bulmaca (2 kişi)
 * İkisi de rakamları farklı, 0 ile başlamayan gizli bir sayı seçer.
 * Sonra aynı anda birbirinin sayısını ararlar: + doğru rakam doğru yerde, − doğru rakam yanlış yerde.
 * Rakibin sayısını ilk bulan kazanır.
 */

const SECRET_MS = 30_000;
const COUNTDOWN_MS = 3_000;
const RACE_MS = 10 * 60_000;
const MIN_GUESS_GAP_MS = 300;

function validNumber(v, digits) {
  return typeof v === 'string' && v.length === digits && /^[1-9][0-9]*$/.test(v) && new Set(v).size === digits;
}

function randomNumber(digits, rand) {
  const pool = [...'0123456789'];
  let out = '';
  for (let k = 0; k < digits; k++) {
    const choices = k === 0 ? pool.filter((d) => d !== '0') : pool;
    const d = choices[rand(choices.length)];
    out += d;
    pool.splice(pool.indexOf(d), 1);
  }
  return out;
}

function compare(secret, guess) {
  let plus = 0;
  let minus = 0;
  for (let k = 0; k < guess.length; k++) {
    if (guess[k] === secret[k]) plus++;
    else if (secret.includes(guess[k])) minus++;
  }
  return { plus, minus };
}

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

function startCountdown(g, ctx) {
  setPhase(g, ctx, 'countdown', COUNTDOWN_MS, () => {
    setPhase(g, ctx, 'race', RACE_MS, () => finish(g, ctx, null));
  });
}

function finish(g, ctx, winnerId) {
  ctx.cancel();
  g.phase = 'over';
  g.deadline = 0;
  g.finished = true;
  const reveal = g.ids.map((id) => `${g.names[id]}: ${g.secrets[id]}`).join(' · ');
  g.result = winnerId
    ? { winners: [winnerId], text: `${g.names[winnerId]} ${g.guesses[winnerId].length}. tahminde buldu. Gizli sayılar: ${reveal}` }
    : { winners: [], text: `Süre doldu, kimse bulamadı. Gizli sayılar: ${reveal}` };
}

function create(ctx, { ids, names, settings }) {
  const g = {
    ids,
    names,
    digits: settings.digits,
    phase: 'secret',
    phaseStart: 0,
    deadline: 0,
    secrets: {},
    ready: {},
    guesses: Object.fromEntries(ids.map((id) => [id, []])),
    lastGuessAt: {},
    finished: false,
    result: null,
  };
  setPhase(g, ctx, 'secret', SECRET_MS, () => {
    for (const id of g.ids) {
      if (!g.ready[id]) {
        g.secrets[id] = randomNumber(g.digits, ctx.rand);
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
    case 'secret': {
      if (g.phase !== 'secret' || g.ready[pid]) return;
      if (!validNumber(msg.value, g.digits)) return `${g.digits} haneli, rakamları farklı ve 0 ile başlamayan bir sayı seç.`;
      g.secrets[pid] = msg.value;
      g.ready[pid] = true;
      if (g.ids.every((id) => g.ready[id])) startCountdown(g, ctx);
      return;
    }
    case 'edit': {
      if (g.phase === 'secret' && g.ready[pid]) g.ready[pid] = false;
      return;
    }
    case 'guess': {
      if (g.phase !== 'race') return;
      const value = msg.value;
      if (!validNumber(value, g.digits)) return 'Tahmin geçersiz: rakamlar farklı olmalı ve 0 ile başlamamalı.';
      const mine = g.guesses[pid];
      if (mine.some((x) => x.value === value)) return 'Bu sayıyı zaten denedin.';
      const now = Date.now();
      if (now - (g.lastGuessAt[pid] || 0) < MIN_GUESS_GAP_MS) return;
      g.lastGuessAt[pid] = now;
      const { plus, minus } = compare(g.secrets[opp(g, pid)], value);
      mine.push({ value, plus, minus });
      ctx.fx({ kind: 'guess', by: pid, plus, minus });
      if (plus === g.digits) finish(g, ctx, pid);
      return;
    }
    default:
  }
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
    case 'secret':
      status = `Gizli sayını belirle (${readyCount}/2 hazır)`;
      timer = { label: 'Süre', start: g.phaseStart, deadline: g.deadline };
      break;
    case 'countdown':
      status = 'Yarış başlıyor…';
      countdown = { deadline: g.deadline, text: 'Rakibin sayısını ilk bulan kazanır!' };
      break;
    case 'race':
      status = 'Yarış! Rakibin sayısını ilk bulan kazanır';
      timer = { label: 'Geçen', since: g.phaseStart };
      break;
    default:
      status = 'Oyun bitti';
  }

  return {
    phase: g.phase,
    phaseStart: g.phaseStart,
    deadline: g.deadline,
    digits: g.digits,
    sides: order.map((id) => ({
      id,
      name: g.names[id],
      ready: !!g.ready[id],
      secret: id === me || over ? g.secrets[id] ?? null : null,
      guesses: g.guesses[id], // bu oyuncunun rakibin sayısı için yaptığı tahminler
    })),
    status,
    timer,
    countdown,
    result: g.result,
  };
}

module.exports = {
  id: 'sayi-bulmaca',
  name: 'Sayı Bulmaca',
  tagline: 'Defter arkasının klasiği. İkiniz aynı anda birbirinizin gizli sayısını arıyorsunuz.',
  players: [2, 2],
  minutes: '5–10 dk',
  howTo: [
    'İkiniz de rakamları farklı ve 0 ile başlamayan gizli bir sayı seçersiniz.',
    'Sonra aynı anda rakibin sayısını tahmin edersiniz.',
    '+ doğru rakam doğru yerde, − doğru rakam yanlış yerde demek. Örnek: +1 −2.',
    'Not defterinde rakamları “yok / var” diye işaretleyebilirsin.',
    'Rakibin sayısını ilk bulan kazanır.',
  ],
  settingsSchema: [
    {
      key: 'digits',
      type: 'choice',
      label: 'Basamak sayısı',
      default: 4,
      options: [
        { value: 3, label: '3 hane' },
        { value: 4, label: '4 hane' },
        { value: 5, label: '5 hane' },
      ],
    },
  ],
  validNumber,
  compare,
  create,
  action,
  view,
};
