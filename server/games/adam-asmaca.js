'use strict';

/*
 * Adam Asmaca Düellosu (2 kişi)
 * İkiniz de rakibinize bir kelime yazarsınız (istersen ipucuyla), sonra aynı anda çözmeye çalışırsınız.
 * 7 yanlışta adam asılır. Kelimeyi bütün tahmin edebilirsin; yanlışsa 2 hak gider.
 * Rakibinin kelimesini ilk bulan ya da rakibi asılan turu alır.
 */

const ALPHABET = [...'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ'];
const VALID = /^[ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ ]+$/u;
const WORD_MS = 45_000;
const COUNTDOWN_MS = 3_000;
const RACE_MS = 5 * 60_000;
const ROUND_END_MS = 6_000;
const MAX_WRONG = 7;
const WRONG_SOLVE_COST = 2;

const WORDS = {
  Hayvan: ['zürafa', 'penguen', 'kaplumbağa', 'timsah', 'sincap', 'papağan', 'ahtapot', 'kanguru', 'yunus', 'baykuş', 'çita', 'gergedan', 'flamingo', 'kirpi', 'örümcek', 'denizatı'],
  'Meyve ve sebze': ['karpuz', 'ananas', 'çilek', 'patlıcan', 'brokoli', 'mandalina', 'avokado', 'enginar', 'nar', 'böğürtlen', 'kabak', 'hurma', 'ıspanak', 'greyfurt', 'kayısı'],
  Şehir: ['eskişehir', 'trabzon', 'diyarbakır', 'çanakkale', 'gaziantep', 'kastamonu', 'şanlıurfa', 'kırklareli', 'nevşehir', 'muğla', 'erzurum', 'hakkari', 'zonguldak', 'bilecik', 'samsun'],
  Eşya: ['buzdolabı', 'şemsiye', 'merdiven', 'kumbara', 'makas', 'el feneri', 'saksı', 'yastık', 'termos', 'ütü', 'dürbün', 'pusula', 'çaydanlık', 'süpürge', 'kol saati'],
  Meslek: ['itfaiyeci', 'eczacı', 'astronot', 'marangoz', 'kaptan', 'veteriner', 'fotoğrafçı', 'arkeolog', 'terzi', 'avukat', 'pilot', 'diş hekimi', 'garson', 'çiftçi', 'mimar'],
  Yemek: ['mantı', 'lahmacun', 'karnıyarık', 'iskender', 'menemen', 'baklava', 'kokoreç', 'imam bayıldı', 'sütlaç', 'çiğ köfte', 'kuru fasulye', 'aşure', 'gözleme', 'künefe', 'mercimek çorbası'],
  Spor: ['voleybol', 'okçuluk', 'eskrim', 'güreş', 'kayak', 'satranç', 'bisiklet', 'sörf', 'hentbol', 'tenis', 'yüzme', 'boks', 'maraton', 'bilardo', 'basketbol'],
};

const upper = (s) => String(s || '').toLocaleUpperCase('tr');

function cleanWord(raw) {
  const w = upper(raw).replace(/\s+/g, ' ').trim();
  if (w.length > 20 || !VALID.test(w)) return null;
  if (w.replace(/ /g, '').length < 3) return null;
  return w;
}

function cleanHint(raw) {
  return String(raw || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24);
}

function randomWord(rand) {
  const cats = Object.keys(WORDS);
  const hint = cats[rand(cats.length)];
  const list = WORDS[hint];
  return { word: upper(list[rand(list.length)]), hint };
}

const opp = (g, id) => (g.ids[0] === id ? g.ids[1] : g.ids[0]);
const solved = (word, guessed) => [...word].every((ch) => ch === ' ' || guessed.has(ch));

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
  g.round += 1;
  g.words = {};
  g.ready = {};
  g.guessed = Object.fromEntries(g.ids.map((id) => [id, new Set()]));
  g.wrong = Object.fromEntries(g.ids.map((id) => [id, 0]));
  g.wrongSolves = Object.fromEntries(g.ids.map((id) => [id, []]));
  setPhase(g, ctx, 'word', WORD_MS, () => {
    for (const id of g.ids) {
      if (!g.ready[id]) {
        g.words[id] = randomWord(ctx.rand);
        g.ready[id] = true;
      }
    }
    startCountdown(g, ctx);
  });
}

function startCountdown(g, ctx) {
  setPhase(g, ctx, 'countdown', COUNTDOWN_MS, () => {
    setPhase(g, ctx, 'race', RACE_MS, () => endRound(g, ctx, null, 'timeout'));
  });
}

function endRound(g, ctx, winnerId, how) {
  if (winnerId) g.wins[winnerId] += 1;
  g.lastResult = {
    round: g.round,
    winnerId,
    winnerName: winnerId ? g.names[winnerId] : null,
    how,
    words: g.ids.map((id) => ({ by: g.names[id], word: g.words[id]?.word || '' })),
  };
  ctx.fx({ kind: 'round', winner: winnerId, how });
  if (winnerId && g.wins[winnerId] >= g.target) return finish(g, ctx, winnerId);
  setPhase(g, ctx, 'roundEnd', ROUND_END_MS, () => startRound(g, ctx));
}

function finish(g, ctx, winnerId) {
  ctx.cancel();
  g.phase = 'over';
  g.deadline = 0;
  g.finished = true;
  const loser = opp(g, winnerId);
  g.result = {
    winners: [winnerId],
    text: `${g.names[winnerId]} ${g.wins[winnerId]}–${g.wins[loser]} kazandı. Son turun kelimeleri: ${g.lastResult.words.map((w) => `${w.by}: ${w.word}`).join(' · ')}`,
  };
}

// Tahmin sonrası: çözdüyse turu alır; asıldıysa rakibi alır.
function checkAfterGuess(g, ctx, pid) {
  const target = g.words[opp(g, pid)].word;
  if (solved(target, g.guessed[pid])) return endRound(g, ctx, pid, 'solved');
  if (g.wrong[pid] >= MAX_WRONG) return endRound(g, ctx, opp(g, pid), 'hanged');
}

function create(ctx, { ids, names, settings }) {
  const g = {
    ids,
    names,
    target: settings.target,
    phase: 'word',
    phaseStart: 0,
    deadline: 0,
    round: 0,
    words: {},
    ready: {},
    guessed: {},
    wrong: {},
    wrongSolves: {},
    wins: Object.fromEntries(ids.map((id) => [id, 0])),
    lastResult: null,
    finished: false,
    result: null,
  };
  startRound(g, ctx);
  return g;
}

function action(g, ctx, pid, msg) {
  if (!g.ids.includes(pid)) return;
  switch (msg.a) {
    case 'word': {
      if (g.phase !== 'word' || g.ready[pid]) return;
      if (msg.random) {
        g.words[pid] = randomWord(ctx.rand);
      } else {
        const word = cleanWord(msg.word);
        if (!word) return 'Kelime 3–20 harf olmalı ve sadece Türkçe harf içermeli.';
        g.words[pid] = { word, hint: cleanHint(msg.hint) };
      }
      g.ready[pid] = true;
      if (g.ids.every((id) => g.ready[id])) startCountdown(g, ctx);
      return;
    }
    case 'edit': {
      if (g.phase === 'word' && g.ready[pid]) g.ready[pid] = false;
      return;
    }
    case 'letter': {
      if (g.phase !== 'race') return;
      const l = upper(msg.l);
      if (!ALPHABET.includes(l) || g.guessed[pid].has(l)) return;
      g.guessed[pid].add(l);
      const hit = g.words[opp(g, pid)].word.includes(l);
      if (!hit) g.wrong[pid] += 1;
      ctx.fx({ kind: 'letter', by: pid, l, hit });
      checkAfterGuess(g, ctx, pid);
      return;
    }
    case 'solve': {
      if (g.phase !== 'race') return;
      const guess = cleanWord(msg.word);
      if (!guess) return 'Tahmin sadece Türkçe harflerden oluşmalı.';
      const target = g.words[opp(g, pid)].word;
      if (guess === target) {
        for (const ch of target) if (ch !== ' ') g.guessed[pid].add(ch);
        ctx.fx({ kind: 'solve', by: pid, ok: true });
        return void endRound(g, ctx, pid, 'solved');
      }
      g.wrong[pid] = Math.min(MAX_WRONG, g.wrong[pid] + WRONG_SOLVE_COST);
      g.wrongSolves[pid].push(guess);
      ctx.fx({ kind: 'solve', by: pid, ok: false });
      checkAfterGuess(g, ctx, pid);
      return;
    }
    default:
  }
}

function mask(word, guessed, reveal) {
  return [...word].map((ch) => (ch === ' ' ? ' ' : reveal || guessed.has(ch) ? ch : '_')).join('');
}

function view(g, ctx, vid) {
  const me = g.ids.includes(vid) ? vid : null;
  const order = me ? [me, opp(g, me)] : g.ids;
  const reveal = ['roundEnd', 'over'].includes(g.phase);
  const readyCount = g.ids.filter((id) => g.ready[id]).length;

  let status = '';
  let timer = null;
  let countdown = null;
  switch (g.phase) {
    case 'word':
      status = `Tur ${g.round} · rakibine bir kelime yaz (${readyCount}/2 hazır)`;
      timer = { label: 'Süre', start: g.phaseStart, deadline: g.deadline };
      break;
    case 'countdown':
      status = 'Yarış başlıyor…';
      countdown = { deadline: g.deadline, text: 'Rakibinin kelimesini ondan önce bul!' };
      break;
    case 'race':
      status = `Tur ${g.round} · rakibinin kelimesini ilk bulan turu alır`;
      timer = { label: 'Geçen', since: g.phaseStart };
      break;
    case 'roundEnd':
      status = g.lastResult.winnerName ? `Turu ${g.lastResult.winnerName} aldı` : 'Tur berabere bitti';
      timer = { label: 'Sonraki tur', start: g.phaseStart, deadline: g.deadline };
      break;
    default:
      status = 'Oyun bitti';
  }

  return {
    phase: g.phase,
    phaseStart: g.phaseStart,
    deadline: g.deadline,
    round: g.round,
    target: g.target,
    maxWrong: MAX_WRONG,
    alphabet: ALPHABET,
    sides: order.map((id) => {
      const solving = g.words[opp(g, id)]; // bu oyuncunun çözdüğü kelime
      const written = g.words[id]; // bu oyuncunun yazdığı kelime
      const racing = ['race', 'roundEnd', 'over'].includes(g.phase);
      return {
        id,
        name: g.names[id],
        ready: !!g.ready[id],
        wins: g.wins[id],
        wrong: g.wrong[id] || 0,
        guessed: [...(g.guessed[id] || [])],
        wrongSolves: g.wrongSolves[id] || [],
        masked: racing && solving ? mask(solving.word, g.guessed[id], reveal) : '',
        hint: racing && solving ? solving.hint : '',
        written: written && (id === me || reveal) ? written.word : null,
        writtenHint: written && id === me ? written.hint : '',
      };
    }),
    lastResult: reveal ? g.lastResult : null,
    status,
    timer,
    countdown,
    result: g.result,
  };
}

module.exports = {
  id: 'adam-asmaca',
  name: 'Adam Asmaca Düellosu',
  tagline: 'Birbirinize kelime yazın, aynı anda çözün. Rakibinin kelimesini ilk bulan turu alır.',
  players: [2, 2],
  minutes: '5–10 dk',
  howTo: [
    'Her turda ikiniz de rakibinize bir kelime yazarsınız. İstersen “Hayvan”, “Şehir” gibi bir ipucu ekle ya da rastgele kelime seç.',
    'Yarış başlayınca aynı anda harf tahmin edersiniz. Her yanlış harfte adamın bir parçası çizilir; 7 yanlışta asılırsın.',
    'Kelimeyi bütün olarak da tahmin edebilirsin ama yanlışsa 2 hak gider.',
    'Rakibinin kelimesini ilk bulan ya da rakibi asılan turu alır.',
    'Ayarlanan sayıda turu ilk alan düelloyu kazanır.',
  ],
  settingsSchema: [
    {
      key: 'target',
      type: 'choice',
      label: 'Kazanmak için',
      default: 2,
      options: [
        { value: 2, label: 'İlk 2 turu alan' },
        { value: 3, label: 'İlk 3 turu alan' },
      ],
    },
  ],
  cleanWord,
  create,
  action,
  view,
};
