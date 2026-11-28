'use strict';

/*
 * Tombala (2–30 kişi)
 * Herkesin 3 satırlık kartı var (her satırda 5 sayı). Torbadan sayılar çekilir.
 * Bir satırı ilk kapatan 1. Çinko, iki satırı ilk kapatan 2. Çinko, hepsini kapatan Tombala olur.
 * Elle modunda sayıları oyuncu kapatır ve "Çinko!" / "Tombala!" der; yanlış alarm kısa ceza getirir.
 * Aynı sayıyla aynı ödülü tamamlayanlar ödülü paylaşır (sonraki sayı çekilene kadar).
 */

const CARD_MS = 25_000;
const FIRST_DRAW_MS = 2_000;
const CLAIM_GRACE_MS = 2_500;
const FALSE_LOCK_MS = 5_000;
const PRIZES = [
  { key: 'cinko1', label: '1. Çinko', rows: 1 },
  { key: 'cinko2', label: '2. Çinko', rows: 2 },
  { key: 'tombala', label: 'Tombala', rows: 3 },
];

// Sütun aralıkları: 1–9, 10–19, …, 70–79, 80–90
const colRange = (c) => (c === 0 ? [1, 9] : c === 8 ? [80, 90] : [c * 10, c * 10 + 9]);

// 27 hücrelik kart (3 satır x 9 sütun, boş hücre 0). Her satırda 5 sayı, her sütunda en az 1 sayı.
function makeCard(rand) {
  let layout;
  for (;;) {
    layout = [0, 1, 2].map(() => {
      const cols = [...Array(9).keys()];
      for (let i = cols.length - 1; i > 0; i--) {
        const j = rand(i + 1);
        [cols[i], cols[j]] = [cols[j], cols[i]];
      }
      return new Set(cols.slice(0, 5));
    });
    if ([...Array(9).keys()].every((c) => layout.some((row) => row.has(c)))) break;
  }
  const cells = new Array(27).fill(0);
  for (let c = 0; c < 9; c++) {
    const rows = [0, 1, 2].filter((r) => layout[r].has(c));
    const [lo, hi] = colRange(c);
    const pool = [];
    for (let n = lo; n <= hi; n++) pool.push(n);
    const picked = rows.map(() => pool.splice(rand(pool.length), 1)[0]).sort((a, b) => a - b);
    rows.forEach((r, k) => { cells[r * 9 + c] = picked[k]; });
  }
  return cells;
}

const rowNums = (card, r) => card.slice(r * 9, r * 9 + 9).filter(Boolean);
const rowsDone = (card, has) => [0, 1, 2].filter((r) => rowNums(card, r).every(has)).length;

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

function startDraw(g, ctx) {
  setPhase(g, ctx, 'draw', FIRST_DRAW_MS, () => drawNext(g, ctx));
}

function drawNext(g, ctx) {
  if (!g.bag.length) return finish(g, ctx);
  const n = g.bag.splice(ctx.rand(g.bag.length), 1)[0];
  g.drawn.push(n);
  g.drawnSet.add(n);
  ctx.fx({ kind: 'draw', n });
  if (g.auto) autoAward(g, ctx);
  if (!g.ending) {
    g.phaseStart = Date.now();
    g.deadline = ctx.schedule(g.interval * 1000, () => drawNext(g, ctx));
  }
}

// Ödül hâlâ alınabilir mi? Hiç verilmediyse ya da bu sayıda verildiyse (paylaşım) açıktır.
function isOpen(g, key, pid) {
  const a = g.awards[key];
  return !a || (a.at === g.drawn.length && !a.winners.includes(pid));
}

function award(g, ctx, key, pids) {
  const prize = PRIZES.find((p) => p.key === key);
  const a = (g.awards[key] ||= { winners: [], at: g.drawn.length });
  const fresh = pids.filter((id) => !a.winners.includes(id));
  if (!fresh.length) return;
  a.winners.push(...fresh);
  ctx.fx({ kind: 'prize', key, label: prize.label, names: fresh.map((id) => g.names[id]), ids: fresh });
  if (key === 'tombala' && !g.ending) {
    // Aynı sayıyla tombala yapan başkaları da kısa süre içinde söyleyebilsin.
    g.ending = true;
    g.phaseStart = Date.now();
    g.deadline = ctx.schedule(CLAIM_GRACE_MS, () => finish(g, ctx));
  }
}

function autoAward(g, ctx) {
  const has = (n) => g.drawnSet.has(n);
  for (const p of PRIZES) {
    if (g.awards[p.key]) continue;
    const qualified = [...g.active].filter((id) => rowsDone(g.cards[id], has) >= p.rows);
    if (!qualified.length) break; // ödüller sırayla verilir
    award(g, ctx, p.key, qualified);
    if (p.key !== 'tombala') break;
  }
}

function finish(g, ctx) {
  ctx.cancel();
  g.phase = 'over';
  g.deadline = 0;
  g.finished = true;
  const line = (p) => {
    const a = g.awards[p.key];
    return `${p.label}: ${a ? a.winners.map((id) => g.names[id]).join(', ') : '—'}`;
  };
  const winners = g.awards.tombala?.winners || [];
  g.result = {
    winners,
    text: (winners.length ? '' : 'Torba bitti, tombala yapan çıkmadı. ') + PRIZES.map(line).join(' · '),
  };
}

function create(ctx, { ids, names, settings }) {
  const g = {
    ids,
    names,
    active: new Set(ids),
    interval: settings.interval,
    auto: settings.mode === 'oto',
    phase: 'cards',
    phaseStart: 0,
    deadline: 0,
    cards: Object.fromEntries(ids.map((id) => [id, makeCard(ctx.rand)])),
    ready: {},
    marked: Object.fromEntries(ids.map((id) => [id, new Set()])),
    bag: Array.from({ length: 90 }, (_, i) => i + 1),
    drawn: [],
    drawnSet: new Set(),
    awards: {},
    lockUntil: {},
    ending: false,
    finished: false,
    result: null,
  };
  setPhase(g, ctx, 'cards', CARD_MS, () => startDraw(g, ctx));
  return g;
}

function action(g, ctx, pid, msg) {
  if (!g.active.has(pid)) return;
  switch (msg.a) {
    case 'reroll': {
      if (g.phase !== 'cards' || g.ready[pid]) return;
      g.cards[pid] = makeCard(ctx.rand);
      return;
    }
    case 'ready': {
      if (g.phase !== 'cards') return;
      g.ready[pid] = true;
      if ([...g.active].every((id) => g.ready[id])) startDraw(g, ctx);
      return;
    }
    case 'mark': {
      if (g.phase !== 'draw' || g.auto) return;
      const n = msg.n;
      if (!Number.isInteger(n) || !g.cards[pid].includes(n) || n === 0) return;
      if (!g.drawnSet.has(n)) return 'Bu sayı daha çekilmedi.';
      const set = g.marked[pid];
      if (set.has(n)) set.delete(n);
      else set.add(n);
      return;
    }
    case 'claim': {
      if (g.phase !== 'draw' || g.auto) return;
      const now = Date.now();
      if (now < (g.lockUntil[pid] || 0)) return `Yanlış alarm cezası: ${Math.ceil((g.lockUntil[pid] - now) / 1000)} sn bekle.`;
      const marked = g.marked[pid];
      const rows = rowsDone(g.cards[pid], (n) => marked.has(n));
      let key = null;
      if (msg.type === 'tombala') {
        if (rows === 3 && isOpen(g, 'tombala', pid)) key = 'tombala';
      } else {
        const cinkos = PRIZES.slice(0, 2);
        if (g.ending || cinkos.every((p) => g.awards[p.key] && g.awards[p.key].at !== g.drawn.length)) {
          return 'Çinkolar dağıtıldı, artık sadece Tombala kaldı.';
        }
        for (const p of cinkos) {
          const a = g.awards[p.key];
          if (a && a.at !== g.drawn.length) continue; // kapanmış
          if (a && a.winners.includes(pid)) continue; // bunu zaten aldın
          if (rows >= p.rows) key = p.key;
          break;
        }
      }
      if (!key) {
        g.lockUntil[pid] = now + FALSE_LOCK_MS;
        ctx.fx({ kind: 'false', by: pid, name: g.names[pid] });
        return;
      }
      award(g, ctx, key, [pid]);
      return;
    }
    default:
  }
}

function onLeave(g, ctx, pid) {
  g.active.delete(pid);
  if (g.active.size < 2) return 'abort';
  if (g.phase === 'cards' && [...g.active].every((id) => g.ready[id])) startDraw(g, ctx);
  return 'continue';
}

function view(g, ctx, vid) {
  const me = g.active.has(vid) ? vid : null;
  const has = (n) => g.drawnSet.has(n);
  const last = g.drawn.length ? g.drawn[g.drawn.length - 1] : null;
  const readyCount = [...g.active].filter((id) => g.ready[id]).length;

  let status = '';
  let timer = null;
  if (g.phase === 'cards') {
    status = `Kartını seç (${readyCount}/${g.active.size} hazır)`;
    timer = { label: 'Süre', start: g.phaseStart, deadline: g.deadline };
  } else if (g.phase === 'draw') {
    if (g.ending) status = 'TOMBALA! Aynı sayıyla bitiren varsa hemen söylesin…';
    else status = last ? `${g.drawn.length}. sayı: ${last} · torbada ${g.bag.length} sayı` : 'Torba açılıyor…';
    timer = g.ending ? null : { label: 'Sonraki', start: g.phaseStart, deadline: g.deadline };
  } else {
    status = 'Oyun bitti';
  }

  return {
    phase: g.phase,
    phaseStart: g.phaseStart,
    deadline: g.deadline,
    interval: g.interval,
    auto: g.auto,
    ending: g.ending,
    drawn: g.drawn,
    last,
    remaining: g.bag.length,
    myCard: me ? g.cards[me] : null,
    myMarks: me ? (g.auto ? g.cards[me].filter((n) => n && has(n)) : [...g.marked[me]]) : [],
    myReady: me ? !!g.ready[me] : false,
    lockUntil: me ? g.lockUntil[me] || 0 : 0,
    prizes: PRIZES.map((p) => {
      const a = g.awards[p.key];
      return { key: p.key, label: p.label, names: a ? a.winners.map((id) => g.names[id]) : [], ids: a ? a.winners : [], open: !a || a.at === g.drawn.length };
    }),
    players: g.ids.map((id) => ({
      id,
      name: g.names[id],
      active: g.active.has(id),
      ready: !!g.ready[id],
      left: g.cards[id].filter((n) => n && !has(n)).length,
      rows: rowsDone(g.cards[id], has),
    })),
    status,
    timer,
    countdown: null,
    result: g.result,
  };
}

module.exports = {
  id: 'tombala',
  name: 'Tombala',
  tagline: 'Yılbaşının klasiği. Kartını seç, torbadan çıkan sayıları kapat, “Çinko!” ve “Tombala!” diye bağır.',
  players: [2, 30],
  minutes: '10–20 dk',
  howTo: [
    'Herkese 3 satırlık bir kart verilir. Beğenmezsen başlamadan önce başka kart çekebilirsin.',
    'Torbadan belli aralıklarla sayı çekilir. Kartındaki sayı çıktıysa üstüne tıklayıp kapat.',
    'Bir satırı ilk kapatan 1. Çinko, iki satırı ilk kapatan 2. Çinko olur. Kartın tamamını ilk kapatan Tombala yapar ve oyunu kazanır.',
    'Elle modunda “Çinko!” ve “Tombala!” düğmelerine sen basarsın. Yanlış alarm verirsen 5 saniye basamazsın.',
    'Aynı sayıyla aynı ödülü tamamlayanlar, bir sonraki sayı çekilene kadar söylerse ödülü paylaşır.',
  ],
  settingsSchema: [
    {
      key: 'interval',
      type: 'choice',
      label: 'Sayı çekme aralığı',
      default: 5,
      options: [
        { value: 3, label: '3 sn' },
        { value: 5, label: '5 sn' },
        { value: 8, label: '8 sn' },
      ],
    },
    {
      key: 'mode',
      type: 'choice',
      label: 'İşaretleme',
      default: 'elle',
      options: [
        { value: 'elle', label: 'Elle (sen kapatırsın)' },
        { value: 'oto', label: 'Otomatik' },
      ],
    },
  ],
  makeCard,
  rowsDone,
  create,
  action,
  view,
  onLeave,
};
