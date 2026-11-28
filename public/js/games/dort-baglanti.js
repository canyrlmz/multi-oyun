/* Dört Bağlantı — tarayıcı modülü */
(() => {
  'use strict';

  let api = null;
  let r = null;
  let V = null;
  let lastAnimated = null;
  let hoverCol = -1;

  const TEMPLATE = `
  <div class="c4-wrap">
    <div class="c4-clocks">
      <div class="c4-clock" data-ref="clockA"><span class="c4-disc" data-ref="discA"></span><div><b data-ref="nameA"></b><span class="c4-time" data-ref="timeA"></span></div></div>
      <div class="c4-vs">vs</div>
      <div class="c4-clock right" data-ref="clockB"><div><b data-ref="nameB"></b><span class="c4-time" data-ref="timeB"></span></div><span class="c4-disc" data-ref="discB"></span></div>
    </div>
    <div class="c4-frame">
      <div class="c4-grid" data-ref="grid"></div>
      <div class="c4-hits" data-ref="hits"></div>
    </div>
    <p class="c4-hint" data-ref="hint"></p>
  </div>`;

  const isPlayer = () => V.players.some((p) => p.id === api.me);
  const order = () => (V.players[1]?.id === api.me ? [V.players[1], V.players[0]] : V.players);
  const myTurn = () => V.phase === 'play' && V.turnId === api.me;

  function fmt(ms) {
    const s = Math.max(0, ms) / 1000;
    if (s < 10) return s.toFixed(1);
    const m = Math.floor(s / 60);
    return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  }

  function build() {
    for (let i = 0; i < V.cols * V.rows; i++) r.grid.append(api.h('div', { class: 'c4-cell', dataset: { i } }, api.h('span')));
    for (let c = 0; c < V.cols; c++) {
      const hit = api.h('button', { type: 'button', class: 'c4-hit', dataset: { c }, 'aria-label': `${c + 1}. sütun` });
      hit.addEventListener('click', () => drop(c));
      hit.addEventListener('pointerenter', () => { hoverCol = c; renderBoard(); });
      hit.addEventListener('pointerleave', () => { hoverCol = -1; renderBoard(); });
      r.hits.append(hit);
    }
  }

  function topEmptyRow(c) {
    for (let row = V.rows - 1; row >= 0; row--) if (V.board[row * V.cols + c] === '0') return row;
    return -1;
  }

  function renderBoard() {
    if (!V || !r) return;
    const line = new Set(V.line || []);
    const myDisc = V.players.find((p) => p.id === api.me)?.disc;
    const previewRow = myTurn() && hoverCol >= 0 ? topEmptyRow(hoverCol) : -1;
    [...r.grid.children].forEach((cell, i) => {
      const v = V.board[i];
      const disc = cell.firstChild;
      const preview = previewRow >= 0 && i === previewRow * V.cols + hoverCol;
      disc.className = v !== '0' ? `c4-disc d${v}` : preview ? `c4-disc d${myDisc} ghost` : '';
      cell.classList.toggle('win', line.has(i));
      cell.classList.toggle('last', i === V.last && !line.size);
    });
    // Son hamle düşme animasyonu
    if (V.last != null && V.last !== lastAnimated) {
      lastAnimated = V.last;
      const disc = r.grid.children[V.last].firstChild;
      const row = Math.floor(V.last / V.cols);
      disc.style.setProperty('--fall', `${-(row + 1) * 112}%`);
      api.bump(disc, 'fall');
    }
    for (const hit of r.hits.children) {
      const c = Number(hit.dataset.c);
      hit.disabled = !myTurn() || topEmptyRow(c) < 0;
      hit.classList.toggle('hover', c === hoverCol && !hit.disabled);
    }
    r.grid.classList.toggle('my-turn', myTurn());
  }

  function renderClocks(now) {
    if (!V || !r) return;
    const [a, b] = order();
    for (const [p, nameEl, timeEl, clockEl, discEl] of [[a, r.nameA, r.timeA, r.clockA, r.discA], [b, r.nameB, r.timeB, r.clockB, r.discB]]) {
      if (!p) continue;
      const running = V.phase === 'play' && V.turnId === p.id;
      const left = p.clock - (running ? now - V.turnStart : 0);
      nameEl.textContent = p.name + (p.id === api.me ? ' (sen)' : '');
      timeEl.textContent = fmt(left);
      clockEl.classList.toggle('active', running);
      clockEl.classList.toggle('low', running && left < 10_000);
      discEl.className = `c4-disc d${p.disc}`;
    }
  }

  function renderHint() {
    let text = '';
    if (V.phase === 'countdown') text = 'Hazır ol…';
    else if (V.phase === 'play') text = !isPlayer() ? `${V.players.find((p) => p.id === V.turnId)?.name} düşünüyor…` : myTurn() ? 'Sıra sende! Bir sütuna tıkla.' : 'Rakibin düşünüyor…';
    r.hint.textContent = text;
    r.hint.classList.toggle('mine', myTurn());
  }

  function drop(c) {
    if (!myTurn()) return;
    api.send({ a: 'drop', col: c });
  }

  function onKey(e) {
    if (!V || !myTurn() || (e.target instanceof Element && e.target.closest('input, textarea'))) return;
    const n = Number(e.key);
    if (n >= 1 && n <= V.cols) drop(n - 1);
  }

  KK.register({
    id: 'dort-baglanti',
    accent: '#c0392b',
    accentSoft: '#fbe3df',
    icon: `<svg viewBox="0 0 120 80" aria-hidden="true">
      <rect x="22" y="8" width="76" height="66" rx="8" fill="#2c50cf"/>
      ${[0, 1, 2, 3, 4].map((rr) => [0, 1, 2, 3, 4, 5].map((cc) => {
        const v = { '4,0': 1, '4,1': 2, '4,2': 1, '3,1': 1, '4,3': 2, '3,2': 2, '2,2': 1, '3,3': 1, '4,4': 1, '2,3': 2, '1,3': 1 }[`${rr},${cc}`];
        return `<circle cx="${32 + cc * 11.2}" cy="${18 + rr * 12}" r="4.6" fill="${v === 1 ? '#d4433a' : v === 2 ? '#ffd43b' : '#fffdf8'}"/>`;
      }).join('')).join('')}
    </svg>`,

    mount(root, a) {
      api = a;
      root.innerHTML = TEMPLATE;
      r = api.refs(root);
      document.addEventListener('keydown', onKey);
    },

    render(view) {
      const wasMyTurn = V && myTurn();
      V = view;
      if (!r.grid.children.length) build();
      renderBoard();
      renderClocks(api.serverNow());
      renderHint();
      if (!wasMyTurn && myTurn() && V.last != null) api.sfx.go();
    },

    onFx(fx) {
      if (fx.kind === 'drop') api.sfx.tick();
    },

    tick(now) {
      renderClocks(now);
    },

    unmount() {
      document.removeEventListener('keydown', onKey);
      V = null;
      r = null;
      lastAnimated = null;
      hoverCol = -1;
    },
  });
})();
