'use strict';

/*
 * Dört Bağlantı (2 kişi) — satranç saatli
 * Taşlar sütuna bırakılır ve en alta düşer. Yatay, dikey ya da çapraz 4'lü yapan kazanır.
 * Her oyuncunun toplam bir süresi vardır; sadece kendi sırasında akar. Süresi biten kaybeder.
 */

const COLS = 7;
const ROWS = 6;
const CELLS = COLS * ROWS;
const COUNTDOWN_MS = 3_000;
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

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

function startTurn(g, ctx) {
  const pid = g.ids[g.turn];
  g.turnStart = Date.now();
  setPhase(g, ctx, 'play', Math.max(1, g.clocks[pid]), () => {
    g.clocks[pid] = 0;
    finish(g, ctx, g.ids[1 - g.turn], 'time');
  });
}

// (r, c) hücresinden geçen 4+'lü çizgiyi bulur.
function winLine(board, r, c) {
  const v = board[r * COLS + c];
  for (const [dr, dc] of DIRS) {
    const line = [[r, c]];
    for (const s of [1, -1]) {
      let rr = r + dr * s;
      let cc = c + dc * s;
      while (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && board[rr * COLS + cc] === v) {
        line.push([rr, cc]);
        rr += dr * s;
        cc += dc * s;
      }
    }
    if (line.length >= 4) return line.map(([a, b]) => a * COLS + b);
  }
  return null;
}

function finish(g, ctx, winnerId, how) {
  ctx.cancel();
  g.phase = 'over';
  g.deadline = 0;
  g.finished = true;
  const loser = winnerId ? g.ids.find((id) => id !== winnerId) : null;
  const text = {
    four: `${g.names[winnerId]} 4'lüyü tamamladı (${g.moves} hamle).`,
    time: `${g.names[loser]} oyuncusunun süresi bitti.`,
    draw: 'Tahta doldu, kimse 4\'lü yapamadı.',
  }[how];
  g.result = { winners: winnerId ? [winnerId] : [], text };
}

function create(ctx, { ids, names, settings }) {
  const g = {
    ids,
    names,
    inc: settings.increment * 1000,
    phase: 'countdown',
    phaseStart: 0,
    deadline: 0,
    board: new Array(CELLS).fill(0),
    turn: ctx.rand(2),
    clocks: Object.fromEntries(ids.map((id) => [id, settings.time * 1000])),
    turnStart: 0,
    last: null,
    line: null,
    moves: 0,
    finished: false,
    result: null,
  };
  setPhase(g, ctx, 'countdown', COUNTDOWN_MS, () => startTurn(g, ctx));
  return g;
}

function action(g, ctx, pid, msg) {
  if (msg.a !== 'drop' || g.phase !== 'play' || g.ids[g.turn] !== pid) return;
  const col = msg.col;
  if (!Number.isInteger(col) || col < 0 || col >= COLS) return;
  let row = -1;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (!g.board[r * COLS + col]) {
      row = r;
      break;
    }
  }
  if (row < 0) return 'Bu sütun dolu.';

  const now = Date.now();
  const left = g.clocks[pid] - (now - g.turnStart);
  if (left <= 0) {
    g.clocks[pid] = 0;
    return void finish(g, ctx, g.ids[1 - g.turn], 'time');
  }
  g.clocks[pid] = left + g.inc;
  g.board[row * COLS + col] = g.turn + 1;
  g.last = row * COLS + col;
  g.moves += 1;
  ctx.fx({ kind: 'drop', by: pid, col, row });

  const line = winLine(g.board, row, col);
  if (line) {
    g.line = line;
    return void finish(g, ctx, pid, 'four');
  }
  if (g.moves === CELLS) return void finish(g, ctx, null, 'draw');
  g.turn = 1 - g.turn;
  startTurn(g, ctx);
}

function view(g, ctx, vid) {
  const turnId = g.phase === 'play' ? g.ids[g.turn] : null;
  let status = '';
  let countdown = null;
  if (g.phase === 'countdown') {
    status = 'Oyun başlıyor…';
    countdown = { deadline: g.deadline, text: `${g.names[g.ids[g.turn]]} başlıyor` };
  } else if (g.phase === 'play') {
    status = vid === turnId ? 'Sıra sende! Bir sütun seç' : `Sıra: ${g.names[turnId]}`;
  } else {
    status = 'Oyun bitti';
  }
  return {
    phase: g.phase,
    cols: COLS,
    rows: ROWS,
    board: g.board.join(''),
    players: g.ids.map((id, i) => ({ id, name: g.names[id], disc: i + 1, clock: g.clocks[id] })),
    turnId,
    turnStart: g.turnStart,
    last: g.last,
    line: g.line,
    status,
    timer: null,
    countdown,
    result: g.result,
  };
}

module.exports = {
  id: 'dort-baglanti',
  name: 'Dört Bağlantı',
  tagline: 'Taşını sütuna bırak, 4\'lüyü ilk tamamlayan kazanır. Satranç saati var: düşünürken süren akıyor.',
  players: [2, 2],
  minutes: '3–5 dk',
  howTo: [
    'Sıra sendeyken bir sütuna tıkla; taşın o sütunda en alttaki boş yere düşer.',
    'Yatay, dikey ya da çapraz 4 taşını yan yana getiren kazanır.',
    'Herkesin toplam bir süresi var ve sadece kendi sırasında akar. Süresi biten kaybeder.',
    'Ayarlarda hamle başına ek süre açıksa her hamlende saatine birkaç saniye eklenir.',
  ],
  settingsSchema: [
    {
      key: 'time',
      type: 'choice',
      label: 'Oyuncu başına süre',
      default: 60,
      options: [
        { value: 30, label: '30 sn' },
        { value: 60, label: '1 dk' },
        { value: 120, label: '2 dk' },
      ],
    },
    {
      key: 'increment',
      type: 'choice',
      label: 'Hamle başına ek süre',
      default: 2,
      options: [
        { value: 0, label: 'Yok' },
        { value: 2, label: '+2 sn' },
        { value: 5, label: '+5 sn' },
      ],
    },
  ],
  winLine,
  create,
  action,
  view,
};
