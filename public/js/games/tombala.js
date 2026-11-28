/* Tombala — tarayıcı modülü */
(() => {
  'use strict';

  let api = null;
  let r = null;
  let V = null;
  let lastDrawCount = -1;

  const TEMPLATE = `
  <div class="tb-wrap">
    <section class="tb-main">
      <div class="tb-draw card">
        <div class="tb-ball" data-ref="ball"><span data-ref="ballNum">?</span></div>
        <div class="tb-draw-info">
          <span class="eyebrow" data-ref="drawLabel">Torba</span>
          <h3 data-ref="drawTitle"></h3>
          <div class="tb-recent" data-ref="recent"></div>
        </div>
      </div>

      <div class="tb-cardbox card">
        <header class="tb-card-head">
          <div><span class="eyebrow">Kartın</span><h3 data-ref="cardTitle">Tombala kartın</h3></div>
          <button class="btn small" type="button" data-ref="rerollBtn">↻ Başka kart</button>
        </header>
        <div class="tb-card" data-ref="card"></div>
        <p class="tb-note muted small" data-ref="note"></p>
        <div class="tb-claims" data-ref="claims">
          <button class="btn tb-claim cinko" type="button" data-ref="cinkoBtn">Çinko!</button>
          <button class="btn tb-claim tombala" type="button" data-ref="tombalaBtn">Tombala!</button>
        </div>
        <button class="btn primary big" type="button" data-ref="readyBtn">Bu kartla hazırım</button>
      </div>

      <div class="tb-boardbox card">
        <h4 class="sub">Çekilen sayılar <small data-ref="drawnCount"></small></h4>
        <div class="tb-board" data-ref="board"></div>
      </div>
    </section>

    <aside class="tb-side card">
      <h4 class="sub">Ödüller</h4>
      <ul class="tb-prizes" data-ref="prizes"></ul>
      <h4 class="sub">Oyuncular <small>· tombalaya kalan</small></h4>
      <ol class="tb-players" data-ref="players"></ol>
    </aside>
  </div>`;

  const isPlayer = () => !!V.myCard;
  const drawnSet = () => new Set(V.drawn);

  function buildCard() {
    r.card.innerHTML = '';
    for (let i = 0; i < 27; i++) r.card.append(api.h('div', { class: 'tb-cell', dataset: { i } }));
  }

  function buildBoard() {
    for (let n = 1; n <= 90; n++) r.board.append(api.h('span', { dataset: { n }, text: n }));
  }

  function renderDraw() {
    const last = V.last;
    r.ballNum.textContent = last ?? '?';
    r.ball.classList.toggle('empty', last == null);
    if (V.phase === 'cards') {
      r.drawLabel.textContent = 'Hazırlık';
      r.drawTitle.textContent = 'Kartını seç, torba birazdan açılıyor';
    } else if (V.phase === 'draw') {
      r.drawLabel.textContent = V.ending ? 'Tombala!' : V.drawn.length ? `${V.drawn.length}. sayı` : 'Torba';
      r.drawTitle.textContent = V.ending ? 'Aynı sayıyla bitiren varsa hemen söylesin!' : last ? `Torbada ${V.remaining} sayı kaldı` : 'Torba açılıyor…';
    } else {
      r.drawLabel.textContent = 'Oyun bitti';
      r.drawTitle.textContent = `${V.drawn.length} sayı çekildi`;
    }
    r.recent.innerHTML = '';
    for (const n of V.drawn.slice(-7, -1).reverse()) r.recent.append(api.h('span', { text: n }));
    r.drawnCount.textContent = `· ${V.drawn.length}/90`;
    const set = drawnSet();
    for (const el of r.board.children) {
      const n = Number(el.dataset.n);
      el.classList.toggle('on', set.has(n));
      el.classList.toggle('last', n === last);
    }
  }

  function renderCard() {
    const player = isPlayer();
    r.card.hidden = !player;
    r.rerollBtn.hidden = !player || V.phase !== 'cards' || V.myReady;
    r.cardTitle.textContent = player ? 'Tombala kartın' : 'İzliyorsun';
    if (!player) {
      r.claims.hidden = true;
      r.readyBtn.hidden = true;
      r.note.textContent = 'Oyuncuların kartlarını göremezsin ama çekilen sayıları ve ödülleri takip edebilirsin.';
      return;
    }
    const marks = new Set(V.myMarks);
    const set = drawnSet();
    const manual = !V.auto && V.phase === 'draw';
    [...r.card.children].forEach((cell, i) => {
      const n = V.myCard[i];
      cell.textContent = n || '';
      cell.dataset.n = n;
      cell.className = `tb-cell${n ? '' : ' blank'}${marks.has(n) ? ' marked' : ''}${n && n === V.last && set.has(n) ? ' just' : ''}${manual && n ? ' clickable' : ''}`;
    });

    const readyCount = V.players.filter((p) => p.active && p.ready).length;
    const activeCount = V.players.filter((p) => p.active).length;
    r.readyBtn.hidden = V.phase !== 'cards';
    r.readyBtn.disabled = V.myReady;
    r.readyBtn.classList.toggle('done', V.myReady);
    r.readyBtn.textContent = V.myReady ? `✓ Hazırsın · diğerleri bekleniyor (${readyCount}/${activeCount})` : `Bu kartla hazırım (${readyCount}/${activeCount})`;
    r.claims.hidden = V.auto || V.phase !== 'draw';
    if (V.phase === 'cards') r.note.textContent = 'Beğenmezsen başlamadan önce istediğin kadar kart değiştirebilirsin. Süre dolunca oyun kendiliğinden başlar.';
    else if (V.phase === 'draw') r.note.textContent = V.auto
      ? 'Otomatik mod: kartın kendiliğinden kapanır, ödüller otomatik verilir. Sen sadece heyecanlan!'
      : 'Çıkan sayı kartındaysa üstüne tıkla. Bir satırın dolunca “Çinko!”, kartın dolunca “Tombala!” de.';
    else r.note.textContent = '';
    updateClaimButtons(api.serverNow());
  }

  function updateClaimButtons(now) {
    if (!V || !r || r.claims.hidden) return;
    const locked = now < V.lockUntil;
    const secs = Math.ceil((V.lockUntil - now) / 1000);
    const cinkoOpen = V.prizes.slice(0, 2).some((p) => p.open) && !V.ending;
    r.cinkoBtn.disabled = locked || !cinkoOpen;
    r.tombalaBtn.disabled = locked;
    r.cinkoBtn.textContent = locked ? `Ceza ${secs} sn` : cinkoOpen ? 'Çinko!' : 'Çinkolar bitti';
    r.tombalaBtn.textContent = locked ? `Ceza ${secs} sn` : 'Tombala!';
  }

  function renderSide() {
    r.prizes.innerHTML = '';
    for (const p of V.prizes) {
      const won = p.names.length > 0;
      r.prizes.append(
        api.h('li', { class: `${won ? 'won' : ''}${p.ids.includes(api.me) ? ' mine' : ''}` },
          api.h('span', { class: 'lbl', text: p.label }),
          api.h('span', { class: 'who', text: won ? p.names.join(', ') : 'henüz yok' })),
      );
    }
    r.players.innerHTML = '';
    const sorted = [...V.players].sort((a, b) => (b.active - a.active) || (a.left - b.left) || a.name.localeCompare(b.name, 'tr'));
    for (const p of sorted) {
      const idx = V.players.indexOf(p);
      r.players.append(
        api.h('li', { class: `${p.id === api.me ? 'me' : ''}${p.active ? '' : ' left'}` },
          api.h('span', { class: 'dot', style: `background:${api.playerColor(idx)}` }),
          api.h('span', { class: 'nm', text: p.name + (p.id === api.me ? ' (sen)' : '') }),
          V.phase === 'cards' ? api.h('span', { class: 'rows', text: p.ready ? '✓ hazır' : 'seçiyor' }) : p.rows ? api.h('span', { class: 'rows', text: `${p.rows} satır` }) : null,
          api.h('b', { class: p.left <= 2 && V.phase !== 'cards' ? 'hot' : '', text: V.phase === 'cards' ? '15' : p.left })),
      );
    }
  }

  function onCardClick(e) {
    const cell = e.target.closest('.tb-cell');
    if (!cell || !V || V.auto || V.phase !== 'draw' || !isPlayer()) return;
    const n = Number(cell.dataset.n);
    if (!n) return;
    if (!V.drawn.includes(n)) {
      api.bump(cell, 'shake');
      return;
    }
    cell.classList.toggle('marked'); // anında geri bildirim, sunucu onaylar
    api.sfx.click();
    api.send({ a: 'mark', n });
  }

  KK.register({
    id: 'tombala',
    accent: '#c2410c',
    accentSoft: '#fde8dc',
    icon: `<svg viewBox="0 0 120 80" aria-hidden="true">
      <rect x="6" y="18" width="78" height="44" rx="6" fill="#fff" stroke="#e2a58a" stroke-width="2"/>
      ${[0, 1, 2].map((rr) => [0, 1, 2, 3, 4, 5].map((cc) => {
        const filled = (rr * 7 + cc * 3) % 5 < 3;
        return `<rect x="${11 + cc * 12}" y="${23 + rr * 12}" width="10" height="10" rx="2" fill="${filled ? '#fff6ef' : '#f3d9cb'}" stroke="#f0c6b0"/>${filled && (rr + cc) % 2 ? `<circle cx="${16 + cc * 12}" cy="${28 + rr * 12}" r="4" fill="#d4433a"/>` : ''}`;
      }).join('')).join('')}
      <circle cx="98" cy="34" r="16" fill="#ffd43b" stroke="#c99a00" stroke-width="2"/>
      <text x="98" y="40" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="900" font-size="16" fill="#1d2230">42</text>
      <circle cx="94" cy="62" r="8" fill="#d4433a"/>
    </svg>`,

    mount(root, a) {
      api = a;
      root.innerHTML = TEMPLATE;
      r = api.refs(root);
      buildCard();
      buildBoard();
      r.card.addEventListener('click', onCardClick);
      r.rerollBtn.addEventListener('click', () => { api.send({ a: 'reroll' }); api.sfx.click(); });
      r.readyBtn.addEventListener('click', () => { api.send({ a: 'ready' }); api.sfx.click(); });
      r.cinkoBtn.addEventListener('click', () => api.send({ a: 'claim', type: 'cinko' }));
      r.tombalaBtn.addEventListener('click', () => api.send({ a: 'claim', type: 'tombala' }));
    },

    render(view) {
      V = view;
      if (lastDrawCount >= 0 && V.drawn.length > lastDrawCount) api.bump(r.ball, 'pop');
      lastDrawCount = V.drawn.length;
      renderDraw();
      renderCard();
      renderSide();
    },

    onFx(fx) {
      if (!V) return;
      if (fx.kind === 'draw') {
        api.sfx.tick();
      } else if (fx.kind === 'prize') {
        if (fx.ids.includes(api.me)) api.sfx.win();
        else api.sfx.found();
        api.toast(`🎉 ${fx.label}: ${fx.names.join(', ')}`);
      } else if (fx.kind === 'false') {
        api.sfx.miss();
        api.toast(fx.by === api.me ? 'Yanlış alarm! 5 saniye ceza.' : `${fx.name} yanlış alarm verdi 😅`, fx.by === api.me ? 'error' : '');
      }
    },

    tick(now) {
      updateClaimButtons(now);
    },

    unmount() {
      V = null;
      r = null;
      lastDrawCount = -1;
    },
  });
})();
