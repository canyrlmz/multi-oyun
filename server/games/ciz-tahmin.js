'use strict';

/*
 * Çiz-Tahmin (2–10 kişi)
 * Sırayla biri çizer, diğerleri yazarak tahmin eder.
 * Çizen 3 kelimeden birini seçer. Erken bilen daha çok puan alır; çizen her bilen için +3 alır.
 * Süre ilerledikçe birkaç harf ipucu olarak açılır. Herkes çizer (ayara göre 1–3 kez).
 *
 * Çizgiler hafif "draw" mesajlarıyla akar (durum yeniden yollanmaz); sonradan gelen
 * syncFor ile o ana kadarki çizimi alır.
 */

const WORDS = [
  'elma', 'armut', 'muz', 'karpuz', 'çilek', 'kiraz', 'ananas', 'üzüm', 'limon', 'havuç', 'mısır', 'domates',
  'ev', 'araba', 'otobüs', 'bisiklet', 'motosiklet', 'uçak', 'helikopter', 'gemi', 'tren', 'roket', 'denizaltı',
  'köprü', 'kale', 'çadır', 'deniz feneri', 'ağaç', 'çiçek', 'kaktüs', 'mantar', 'yaprak', 'güneş', 'ay', 'yıldız',
  'bulut', 'şimşek', 'gökkuşağı', 'kar tanesi', 'kardan adam', 'yanardağ', 'dağ', 'ada', 'şelale', 'kedi', 'köpek',
  'balık', 'kuş', 'ördek', 'tavuk', 'inek', 'at', 'koyun', 'tavşan', 'kurbağa', 'yılan', 'kaplumbağa', 'salyangoz',
  'kelebek', 'arı', 'örümcek', 'karınca', 'ahtapot', 'köpekbalığı', 'balina', 'yunus', 'penguen', 'zürafa', 'fil',
  'aslan', 'kaplan', 'maymun', 'ayı', 'panda', 'kanguru', 'deve', 'timsah', 'dinozor', 'ejderha', 'hayalet',
  'robot', 'uzaylı', 'vampir', 'korsan', 'palyaço', 'sihirbaz', 'prenses', 'şövalye', 'astronot', 'itfaiyeci',
  'doktor', 'aşçı', 'kovboy', 'şapka', 'gözlük', 'ayakkabı', 'çorap', 'eldiven', 'atkı', 'şemsiye', 'saat',
  'yüzük', 'taç', 'kolye', 'çanta', 'anahtar', 'kapı', 'pencere', 'merdiven', 'lamba', 'mum', 'yatak', 'sandalye',
  'masa', 'kanepe', 'televizyon', 'telefon', 'bilgisayar', 'kamera', 'kulaklık', 'gitar', 'davul', 'piyano',
  'trompet', 'keman', 'kitap', 'kalem', 'makas', 'cetvel', 'silgi', 'zarf', 'hediye', 'balon', 'pasta', 'dondurma',
  'pizza', 'hamburger', 'simit', 'çay', 'kahve', 'çorba', 'sandviç', 'patlamış mısır', 'kurabiye', 'top',
  'kaykay', 'paten', 'uçurtma', 'zar', 'satranç', 'yapboz', 'kum saati', 'pusula', 'harita', 'çapa', 'yelkenli',
  'kova', 'tava', 'çatal', 'kaşık', 'bıçak', 'tabak', 'bardak', 'şişe', 'çaydanlık', 'buzdolabı', 'fırın',
  'diş fırçası', 'sabun', 'havlu', 'ayna', 'tarak', 'süpürge', 'çekiç', 'testere', 'mıknatıs', 'ampul', 'pil',
  'fener', 'piramit', 'trafik lambası', 'kartopu', 'salıncak', 'kaydırak', 'çit', 'kuyu', 'yel değirmeni',
];

const PALETTE = ['#1d2230', '#ffffff', '#6b7280', '#d4433a', '#d9721c', '#ffd43b', '#17845a', '#5cc8ff', '#2c50cf', '#7a4fd0', '#b8418a', '#8a6d1c'];
const SIZES = [3, 6, 12, 24];
const CANVAS_W = 1000;
const CANVAS_H = 750;
const CHOOSE_MS = 12_000;
const REVEAL_MS = 6_000;
const MAX_POINTS = 40_000;
const MAX_BATCH = 600;
const LOG_MAX = 60;
const GUESS_GAP_MS = 500;

const lower = (s) => String(s || '').toLocaleLowerCase('tr');
const norm = (s) => lower(s).replace(/[^\p{L}\p{N}]/gu, '');

function levenshtein(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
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

function pushLog(g, entry) {
  g.log.push(entry);
  if (g.log.length > LOG_MAX) g.log.shift();
}

function pickChoices(g, ctx) {
  const pool = WORDS.filter((w) => !g.usedWords.has(w));
  const src = [...(pool.length >= 3 ? pool : WORDS)];
  // Kısmi karıştırma: ilk 3 eleman rastgele ve farklı olur.
  for (let i = 0; i < 3; i++) {
    const j = i + ctx.rand(src.length - i);
    [src[i], src[j]] = [src[j], src[i]];
  }
  return src.slice(0, 3);
}

function startTurn(g, ctx) {
  do {
    g.turn += 1;
  } while (g.turn < g.order.length && !g.active.has(g.order[g.turn]));
  if (g.turn >= g.order.length) return finish(g, ctx);
  g.drawer = g.order[g.turn];
  g.word = null;
  g.choices = pickChoices(g, ctx);
  g.strokes = [];
  g.points = 0;
  g.guessed = new Map();
  g.revealed = new Set();
  g.hintsGiven = 0;
  pushLog(g, { kind: 'sys', text: `${g.names[g.drawer]} çizmeye hazırlanıyor.` });
  ctx.fx({ kind: 'clear', key: g.turn });
  setPhase(g, ctx, 'choose', CHOOSE_MS, () => chooseWord(g, ctx, g.choices[ctx.rand(3)]));
}

function maxHints(word) {
  const letters = word.replace(/ /g, '').length;
  return letters >= 6 ? 2 : letters >= 4 ? 1 : 0;
}

function chooseWord(g, ctx, word) {
  g.word = word;
  g.usedWords.add(word);
  g.phase = 'draw';
  g.phaseStart = Date.now();
  g.drawStart = g.phaseStart;
  g.drawEnd = g.drawStart + g.timeMs;
  g.deadline = g.drawEnd;
  pushLog(g, { kind: 'sys', text: `${g.names[g.drawer]} çiziyor! (${word.replace(/ /g, '').length} harf)` });
  scheduleNext(g, ctx);
}

// Tek zamanlayıcıyla hem ipuçlarını hem tur sonunu yönetir.
function scheduleNext(g, ctx) {
  const hints = [0.5, 0.75].slice(0, maxHints(g.word)).map((f) => g.drawStart + f * g.timeMs);
  const nextHint = hints[g.hintsGiven];
  const isHint = !!nextHint && nextHint < g.drawEnd;
  g.nextEvent = isHint ? 'hint' : 'end';
  const at = isHint ? nextHint : g.drawEnd;
  ctx.schedule(Math.max(10, at - Date.now()), () => onDrawTick(g, ctx));
  g.deadline = g.drawEnd;
}

function onDrawTick(g, ctx) {
  if (g.phase !== 'draw') return;
  if (g.nextEvent === 'end') return endTurn(g, ctx, 'time');
  const hidden = [...g.word].map((ch, i) => i).filter((i) => g.word[i] !== ' ' && !g.revealed.has(i));
  if (hidden.length > 1) {
    g.revealed.add(hidden[ctx.rand(hidden.length)]);
    ctx.fx({ kind: 'hint' });
  }
  g.hintsGiven += 1;
  scheduleNext(g, ctx);
}

function endTurn(g, ctx, reason) {
  pushLog(g, { kind: 'sys', text: `Kelime “${g.word ?? '—'}” idi.` });
  ctx.fx({ kind: 'turnEnd', word: g.word, reason });
  setPhase(g, ctx, 'reveal', REVEAL_MS, () => startTurn(g, ctx));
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
    text: active.sort((a, b) => g.scores[b] - g.scores[a]).map((id) => `${g.names[id]}: ${g.scores[id]}`).join(' · '),
  };
}

function guessers(g) {
  return [...g.active].filter((id) => id !== g.drawer);
}

function create(ctx, { ids, names, settings }) {
  const order = [];
  for (let k = 0; k < settings.rounds; k++) order.push(...ids);
  const g = {
    ids,
    names,
    active: new Set(ids),
    rounds: settings.rounds,
    timeMs: settings.time * 1000,
    order,
    turn: -1,
    drawer: null,
    word: null,
    choices: [],
    phase: 'choose',
    phaseStart: 0,
    deadline: 0,
    drawStart: 0,
    drawEnd: 0,
    strokes: [],
    points: 0,
    guessed: new Map(),
    revealed: new Set(),
    hintsGiven: 0,
    lastGuessAt: {},
    log: [],
    usedWords: new Set(),
    scores: Object.fromEntries(ids.map((id) => [id, 0])),
    finished: false,
    result: null,
  };
  startTurn(g, ctx);
  return g;
}

function validPoints(p) {
  if (!Array.isArray(p) || p.length < 2 || p.length > MAX_BATCH || p.length % 2) return false;
  for (let i = 0; i < p.length; i += 2) {
    if (!Number.isInteger(p[i]) || !Number.isInteger(p[i + 1])) return false;
    if (p[i] < 0 || p[i] > CANVAS_W || p[i + 1] < 0 || p[i + 1] > CANVAS_H) return false;
  }
  return true;
}

function action(g, ctx, pid, msg) {
  if (!g.active.has(pid)) return;
  const isDrawer = pid === g.drawer;
  switch (msg.a) {
    case 'choose': {
      if (g.phase !== 'choose' || !isDrawer || !g.choices.includes(msg.word)) return;
      chooseWord(g, ctx, msg.word);
      return;
    }
    case 'draw': {
      if (g.phase !== 'draw' || !isDrawer) return { quiet: true };
      const { s, c, w, p } = msg;
      if (!Number.isInteger(s) || s < 0 || s > 1e9 || !PALETTE.includes(c) || !SIZES.includes(w) || !validPoints(p)) return { quiet: true };
      if (g.points + p.length / 2 > MAX_POINTS) return 'Tuvalde yer kalmadı, biraz silip devam et.';
      let stroke = g.strokes.length && g.strokes[g.strokes.length - 1].s === s ? g.strokes[g.strokes.length - 1] : null;
      if (!stroke) {
        stroke = { s, c, w, p: [] };
        g.strokes.push(stroke);
      }
      stroke.p.push(...p);
      g.points += p.length / 2;
      ctx.fx({ kind: 'draw', by: pid, key: g.turn, s, c, w, p });
      return { quiet: true };
    }
    case 'undo': {
      if (g.phase !== 'draw' || !isDrawer || !g.strokes.length) return { quiet: true };
      const last = g.strokes.pop();
      g.points -= last.p.length / 2;
      ctx.fx({ kind: 'undo', key: g.turn, s: last.s });
      return { quiet: true };
    }
    case 'clear': {
      if (g.phase !== 'draw' || !isDrawer) return { quiet: true };
      g.strokes = [];
      g.points = 0;
      ctx.fx({ kind: 'clear', key: g.turn });
      return { quiet: true };
    }
    case 'guess': {
      if (g.phase !== 'draw' || isDrawer || g.guessed.has(pid)) return;
      const text = String(msg.text || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40);
      if (!text) return;
      const now = Date.now();
      if (now - (g.lastGuessAt[pid] || 0) < GUESS_GAP_MS) return;
      g.lastGuessAt[pid] = now;
      const target = norm(g.word);
      const said = norm(text);
      if (said === target) {
        const left = Math.max(0, g.drawEnd - now) / g.timeMs;
        const pts = 5 + Math.round(10 * left);
        g.guessed.set(pid, pts);
        g.scores[pid] += pts;
        g.scores[g.drawer] += 3;
        pushLog(g, { kind: 'correct', name: g.names[pid], id: pid });
        ctx.fx({ kind: 'correct', by: pid, name: g.names[pid], pts });
        if (guessers(g).every((id) => g.guessed.has(id))) endTurn(g, ctx, 'all');
        return;
      }
      if (target.length >= 4 && levenshtein(said, target) === 1) ctx.sendTo(pid, { kind: 'close', text });
      pushLog(g, { kind: 'guess', name: g.names[pid], id: pid, text });
      return;
    }
    default:
  }
}

function onLeave(g, ctx, pid) {
  g.active.delete(pid);
  if (g.active.size < 2) return 'abort';
  if (['choose', 'draw'].includes(g.phase)) {
    if (pid === g.drawer) endTurn(g, ctx, 'drawer-left');
    else if (g.phase === 'draw' && guessers(g).every((id) => g.guessed.has(id))) endTurn(g, ctx, 'all');
  }
  return 'continue';
}

function syncFor(g) {
  return { kind: 'strokes', key: g.turn, strokes: g.phase === 'over' ? [] : g.strokes };
}

function view(g, ctx, vid) {
  const me = g.active.has(vid) ? vid : null;
  const isDrawer = !!me && me === g.drawer;
  const knows = isDrawer || (me && g.guessed.has(me)) || ['reveal', 'over'].includes(g.phase);
  const mask = g.word ? [...g.word].map((ch, i) => (ch === ' ' ? ' ' : knows || g.revealed.has(i) ? ch : '_')).join('') : '';
  const perRound = g.ids.length;
  let status = '';
  let timer = null;
  const drawerName = g.names[g.drawer] ?? '—';
  if (g.phase === 'choose') {
    status = isDrawer ? 'Çizeceğin kelimeyi seç' : `${drawerName} kelime seçiyor…`;
    timer = { label: 'Seçim', start: g.phaseStart, deadline: g.deadline };
  } else if (g.phase === 'draw') {
    status = isDrawer ? `Çiz: ${g.word}` : `${drawerName} çiziyor · ${g.guessed.size}/${guessers(g).length} bildi`;
    timer = { label: 'Süre', start: g.drawStart, deadline: g.drawEnd };
  } else if (g.phase === 'reveal') {
    status = `Kelime: ${g.word}`;
    timer = { label: 'Sonraki', start: g.phaseStart, deadline: g.deadline };
  } else {
    status = 'Oyun bitti';
  }
  return {
    phase: g.phase,
    round: Math.min(g.rounds, Math.floor(Math.max(0, g.turn) / perRound) + 1),
    rounds: g.rounds,
    drawerId: g.drawer,
    choices: isDrawer && g.phase === 'choose' ? g.choices : null,
    word: knows ? g.word : null,
    mask,
    palette: PALETTE,
    sizes: SIZES,
    canvas: [CANVAS_W, CANVAS_H],
    strokeKey: g.turn,
    strokeCount: g.strokes.length,
    log: g.log.slice(-40),
    players: g.ids.map((id) => ({
      id,
      name: g.names[id],
      active: g.active.has(id),
      score: g.scores[id],
      drawer: id === g.drawer,
      guessed: g.guessed.has(id),
    })),
    status,
    timer,
    countdown: null,
    result: g.result,
  };
}

module.exports = {
  id: 'ciz-tahmin',
  name: 'Çiz-Tahmin',
  tagline: 'Biri çizer, herkes tahmin eder. Ne kadar erken bilirsen o kadar çok puan. Çizim yeteneği şart değil!',
  players: [2, 10],
  minutes: '10–20 dk',
  howTo: [
    'Sırası gelen 3 kelimeden birini seçer ve tuvale çizer. Yazı yazmak yasak!',
    'Diğerleri sağdaki kutuya tahminlerini yazar. Doğru bilen kelimeyi görür, ama yazdığı diğerlerine gösterilmez.',
    'Erken bilen daha çok puan alır (5–15). Çizen, bilen her kişi için 3 puan kazanır.',
    'Süre ilerledikçe birkaç harf ipucu olarak açılır. Bir harf farkla yazarsan “çok yaklaştın” uyarısı gelir.',
    'Herkes ayarlanan sayıda çizer; sonunda en çok puanı olan kazanır.',
  ],
  settingsSchema: [
    {
      key: 'rounds',
      type: 'choice',
      label: 'Herkes kaç kez çizsin',
      default: 2,
      options: [1, 2, 3].map((v) => ({ value: v, label: `${v} kez` })),
    },
    {
      key: 'time',
      type: 'choice',
      label: 'Çizim süresi',
      default: 80,
      options: [60, 80, 100].map((v) => ({ value: v, label: `${v} sn` })),
    },
  ],
  WORDS,
  norm,
  levenshtein,
  create,
  action,
  view,
  onLeave,
  syncFor,
};
