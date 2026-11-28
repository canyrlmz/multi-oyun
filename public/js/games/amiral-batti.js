/* Amiral Battı — tarayıcı modülü */
(() => {
  'use strict';

  const SIZE = 10;
  const CELLS = SIZE * SIZE;
  const COLS = 'ABCDEFGHIJ';

  let api = null;
  let r = null;
  let V = null;
  let phaseKey = '';
  let fleetDef = [];
  let placement = []; // yerleştirilen gemiler (FLEET sırasıyla), yoksa null
  let selected = 0;
  let dir = 'h';
  let hover = -1;
  const pendingShots = new Set();

  /* ---------- filo yardımcıları (sunucudakiyle aynı kurallar) ---------- */
  function shipCells(s) {
    const out = [];
    for (let k = 0; k < s.len; k++) {
      const rr = s.r + (s.dir === 'v' ? k : 0);
      const cc = s.c + (s.dir === 'h' ? k : 0);
      if (rr < 0 || rr >= SIZE || cc < 0 || cc >= SIZE) return null;
      out.push(rr * SIZE + cc);
    }
    return out;
  }

  function neighbors(i) {
    const rr = Math.floor(i / SIZE);
    const cc = i % SIZE;
    const out = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const a = rr + dr;
        const b = cc + dc;
        if (a >= 0 && a < SIZE && b >= 0 && b < SIZE) out.push(a * SIZE + b);
      }
    }
    return out;
  }

  function occupancy(ships) {
    const occ = new Array(CELLS).fill(-1);
    for (let k = 0; k < ships.length; k++) {
      const s = ships[k];
      if (!s) continue;
      const cells = shipCells(s);
      if (!cells) return null;
      for (const i of cells) {
        if (occ[i] !== -1) return null;
        for (const j of neighbors(i)) if (occ[j] !== -1) return null;
      }
      for (const i of cells) occ[i] = k;
    }
    return occ;
  }

  function randomFleet() {
    const rand = (n) => Math.floor(Math.random() * n);
    for (;;) {
      const ships = [];
      for (const f of fleetDef) {
        for (let t = 0; t < 400; t++) {
          const s = { r: rand(SIZE), c: rand(SIZE), len: f.len, dir: rand(2) ? 'h' : 'v' };
          if (occupancy([...ships, s])) {
            ships.push(s);
            break;
          }
        }
      }
      if (ships.length === fleetDef.length) return ships;
    }
  }

  // Tıklanan kareye göre gemiyi konumlar; tahtadan taşacaksa içeri kaydırır.
  function candidateAt(k, i) {
    const len = fleetDef[k].len;
    let rr = Math.floor(i / SIZE);
    let cc = i % SIZE;
    if (dir === 'h') cc = Math.min(cc, SIZE - len);
    else rr = Math.min(rr, SIZE - len);
    return { r: rr, c: cc, len, dir };
  }

  function fits(k, ship) {
    const others = placement.map((s, j) => (j === k ? null : s));
    return !!occupancy([...others, ship]);
  }

  function segmentMap(ships) {
    const map = new Array(CELLS).fill(null);
    (ships || []).forEach((s) => {
      if (!s) return;
      const cells = shipCells(s) || [];
      cells.forEach((i, j) => {
        map[i] = `ship ${s.dir}${j === 0 ? ' start' : ''}${j === cells.length - 1 ? ' end' : ''}`;
      });
    });
    return map;
  }

  /* ---------- durum yardımcıları ---------- */
  const isSpectator = () => !V.boards.some((b) => b.id === api.me);
  const myBoard = () => V.boards[0];
  const oppBoard = () => V.boards[1];
  const meReady = () => !isSpectator() && myBoard().ready;
  const placing = () => V.phase === 'place' && !isSpectator();

  function armed(now) {
    if (V.phase !== 'battle' || isSpectator()) return false;
    if (V.mode === 'hiz') return now >= V.cooldownUntil;
    return V.turn === api.me;
  }

  /* ---------- şablon ---------- */
  const TEMPLATE = `
  <div class="ab-boards">
    <section class="ab-side mine card">
      <header class="ab-head">
        <span class="dot"></span>
        <div><h3 data-ref="myTitle">Senin denizin</h3><div class="who" data-ref="myWho"></div></div>
        <span class="ab-stat" data-ref="myStat"></span>
      </header>
      <div class="ab-grid" data-ref="myGrid"></div>
      <ul class="ab-fleet" data-ref="myFleet"></ul>
    </section>

    <section class="ab-side dock card" data-ref="dock">
      <header>
        <span class="eyebrow">Hazırlık</span>
        <h3>Filonu yerleştir</h3>
        <p class="muted small">Gemiyi seç, sonra denizde bir kareye tıkla. Gemiler birbirine değemez, çapraz da dahil. Yerleştirdiğin gemiye tıklarsan geri alırsın.</p>
      </header>
      <ul class="ab-ships" data-ref="shipList"></ul>
      <div class="ab-tools">
        <button class="btn small" type="button" data-ref="rotateBtn">↻ Döndür (R)</button>
        <button class="btn small" type="button" data-ref="randomBtn">Rastgele diz</button>
        <button class="btn small ghost" type="button" data-ref="clearBtn">Temizle</button>
      </div>
      <p class="ab-note muted small" data-ref="placeNote"></p>
      <button class="btn primary big" type="button" data-ref="readyBtn">Hazırım</button>
      <button class="btn ghost" type="button" data-ref="editBtn">Düzenle</button>
      <ul class="ab-ready" data-ref="readyList"></ul>
    </section>

    <section class="ab-side target card" data-ref="targetSide">
      <header class="ab-head">
        <span class="dot"></span>
        <div><h3 data-ref="oppTitle">Rakibin denizi</h3><div class="who" data-ref="oppWho"></div></div>
        <span class="ab-stat" data-ref="oppStat"></span>
      </header>
      <div class="ab-grid-wrap">
        <div class="ab-grid target" data-ref="oppGrid"></div>
        <div class="ab-banner" data-ref="banner" hidden></div>
      </div>
      <div class="ab-cool" data-ref="cool"><i data-ref="coolBar"></i><span data-ref="coolText"></span></div>
      <ul class="ab-fleet" data-ref="oppFleet"></ul>
    </section>
  </div>`;

  function buildGrid(el) {
    const cells = [];
    el.append(api.h('span', { class: 'ab-lbl' }));
    for (let c = 0; c < SIZE; c++) el.append(api.h('span', { class: 'ab-lbl', text: COLS[c] }));
    for (let rr = 0; rr < SIZE; rr++) {
      el.append(api.h('span', { class: 'ab-lbl', text: rr + 1 }));
      for (let c = 0; c < SIZE; c++) {
        const cell = api.h('div', { class: 'ab-cell', dataset: { i: rr * SIZE + c } });
        cells.push(cell);
        el.append(cell);
      }
    }
    el.cells = cells;
  }

  function setCell(cell, cls) {
    if (cell.className !== cls) cell.className = cls;
  }

  /* ---------- çizim ---------- */
  function renderMyGrid() {
    const b = myBoard();
    const place = placing() && !meReady();
    const ships = placing() ? placement : b.ships;
    const segs = segmentMap(ships);
    const sunk = segmentMap(b.sunkShips);
    let preview = null;
    let previewOk = false;
    if (place && selected != null && hover >= 0) {
      const cand = candidateAt(selected, hover);
      preview = new Set(shipCells(cand) || []);
      previewOk = fits(selected, cand);
    }
    const lastHere = V.last && V.last.by !== api.me && V.phase !== 'place' ? V.last.i : -1;
    r.myGrid.cells.forEach((cell, i) => {
      let cls = 'ab-cell';
      if (sunk[i]) cls += ` ${sunk[i]} sunk`;
      else if (segs[i]) cls += ` ${segs[i]}`;
      if (b.shots[i] === '2') cls += ' hit';
      else if (b.shots[i] === '1') cls += ' miss';
      if (preview?.has(i)) cls += previewOk ? ' pv-ok' : ' pv-bad';
      if (i === lastHere) cls += ' last';
      setCell(cell, cls);
    });
    r.myGrid.classList.toggle('placing', place);
  }

  function renderOppGrid() {
    const b = oppBoard();
    const sunk = segmentMap(b.sunkShips);
    const ghost = V.phase === 'over' ? segmentMap(b.ships) : null;
    const lastHere = V.last && V.last.by === api.me ? V.last.i : -1;
    r.oppGrid.cells.forEach((cell, i) => {
      const s = b.shots[i];
      let cls = 'ab-cell';
      if (sunk[i]) cls += ` ${sunk[i]} sunk`;
      else if (ghost?.[i]) cls += ` ${ghost[i]} ghost`;
      if (s === '2') cls += ' hit';
      else if (s === '1') cls += ' miss';
      else cls += pendingShots.has(i) ? ' pending' : ' unk';
      if (i === lastHere) cls += ' last';
      setCell(cell, cls);
    });
  }

  function renderFleet(ul, sunkFlags) {
    ul.innerHTML = '';
    fleetDef.forEach((f, k) => {
      ul.append(
        api.h('li', { class: sunkFlags[k] ? 'sunk' : '' },
          api.h('span', { class: 'pips' }, ...Array.from({ length: f.len }, () => api.h('i'))),
          api.h('span', { text: f.name })),
      );
    });
  }

  function renderDock() {
    const ready = meReady();
    r.shipList.innerHTML = '';
    fleetDef.forEach((f, k) => {
      const li = api.h('li', null,
        api.h('button', {
          type: 'button',
          class: `${selected === k ? 'sel' : ''} ${placement[k] ? 'placed' : ''}`,
          disabled: ready,
          onclick: () => {
            if (placement[k]) {
              dir = placement[k].dir;
              placement[k] = null;
            }
            selected = k;
            renderPlace();
          },
        },
        api.h('span', { class: 'pips' }, ...Array.from({ length: f.len }, () => api.h('i'))),
        api.h('span', { class: 'nm', text: f.name }),
        api.h('span', { class: 'st', text: placement[k] ? '✓' : selected === k ? 'seçili' : '' })),
      );
      r.shipList.append(li);
    });
    const allPlaced = placement.every(Boolean);
    for (const b of [r.rotateBtn, r.randomBtn, r.clearBtn]) b.disabled = ready;
    r.rotateBtn.textContent = `↻ Döndür (R) · ${dir === 'h' ? 'yatay' : 'dikey'}`;
    const readyCount = V.boards.filter((b) => b.ready).length;
    r.readyBtn.classList.toggle('done', ready);
    r.readyBtn.disabled = ready || !allPlaced;
    r.readyBtn.textContent = ready ? `✓ Hazırsın · rakip bekleniyor (${readyCount}/2)` : allPlaced ? `Hazırım! (${readyCount}/2)` : `${placement.filter(Boolean).length}/${fleetDef.length} gemi yerleşti`;
    r.editBtn.hidden = !ready;
    r.placeNote.textContent = ready ? 'Rakip hazır olana kadar “Düzenle” ile değiştirebilirsin.' : 'Süre dolarsa gemilerin rastgele dizilir.';
    r.readyList.innerHTML = '';
    for (const b of V.boards) {
      r.readyList.append(api.h('li', { class: b.ready ? 'ready' : '' }, api.h('span', { text: b.name + (b.id === api.me ? ' (sen)' : '') }), api.h('span', { text: b.ready ? '✓ hazır' : 'diziyor…' })));
    }
  }

  function renderPlace() {
    renderMyGrid();
    renderDock();
  }

  function renderHeads() {
    const spec = isSpectator();
    const a = myBoard();
    const b = oppBoard();
    r.myTitle.textContent = spec ? `${a.name} denizi` : 'Senin denizin';
    r.myWho.textContent = spec ? '' : a.name;
    r.oppTitle.textContent = spec ? `${b.name} denizi` : 'Rakibin denizi';
    r.oppWho.textContent = spec ? '' : b.name;
    // Her denizin başlığında o denize yapılan atışlar yazar.
    const stat = (shooter, label) => (shooter.fired ? `${label}: ${shooter.fired} atış · ${shooter.hits} isabet` : '');
    r.myStat.textContent = V.phase === 'place' ? '' : stat(b, spec ? b.name : 'Rakip');
    r.oppStat.textContent = V.phase === 'place' ? '' : stat(a, spec ? a.name : 'Sen');
  }

  function render() {
    const showDock = placing();
    r.dock.hidden = !showDock;
    r.targetSide.hidden = showDock;
    renderHeads();
    renderMyGrid();
    renderFleet(r.myFleet, myBoard().sunk);
    if (showDock) {
      renderDock();
    } else {
      renderOppGrid();
      renderFleet(r.oppFleet, oppBoard().sunk);
      r.cool.hidden = !(V.mode === 'hiz' && V.phase === 'battle' && !isSpectator());
    }
  }

  /* ---------- etkileşim ---------- */
  function cellIndex(e) {
    const cell = e.target.closest('.ab-cell');
    return cell ? Number(cell.dataset.i) : -1;
  }

  function onMyMove(e) {
    if (!V || !placing() || meReady()) return;
    const i = cellIndex(e);
    if (i !== hover) {
      hover = i;
      renderMyGrid();
    }
  }

  function onMyClick(e) {
    if (!V || !placing() || meReady()) return;
    const i = cellIndex(e);
    if (i < 0) return;
    const occ = occupancy(placement);
    const k = occ ? occ[i] : -1;
    if (k >= 0 && (selected == null || placement[selected])) {
      // yerleşmiş gemiyi geri al
      dir = placement[k].dir;
      placement[k] = null;
      selected = k;
      api.sfx.click();
      return renderPlace();
    }
    if (selected == null) return;
    const cand = candidateAt(selected, i);
    if (!fits(selected, cand)) {
      api.toast('Buraya sığmıyor: gemiler birbirine değemez.');
      api.bump(r.myGrid, 'shake');
      return;
    }
    placement[selected] = cand;
    const next = placement.findIndex((s) => !s);
    selected = next >= 0 ? next : null;
    api.sfx.click();
    renderPlace();
  }

  function rotate() {
    if (!V || !placing() || meReady()) return;
    dir = dir === 'h' ? 'v' : 'h';
    renderPlace();
  }

  function onKey(e) {
    const inField = e.target instanceof Element && e.target.closest('input, textarea');
    if ((e.key === 'r' || e.key === 'R') && !inField) rotate();
  }

  function onShoot(e) {
    if (!V) return;
    const i = cellIndex(e);
    if (i < 0 || V.phase !== 'battle' || isSpectator()) return;
    e.preventDefault();
    if (oppBoard().shots[i] !== '0' || pendingShots.has(i)) return;
    const now = api.serverNow();
    if (!armed(now)) {
      if (V.mode === 'sirali') api.toast('Sıra rakipte.');
      return;
    }
    if (api.send({ a: 'shoot', i })) {
      pendingShots.add(i);
      renderOppGrid();
    }
  }

  KK.register({
    id: 'amiral-batti',
    accent: '#1f6f8b',
    accentSoft: '#e0f0f5',
    icon: `<svg viewBox="0 0 120 80" aria-hidden="true">
      <rect x="8" y="6" width="104" height="68" rx="10" fill="#cfe7ef"/>
      <path d="M8 52c10-6 20 6 30 0s20 6 30 0 20 6 30 0 10 6 14 3V64a10 10 0 0 1-10 10H18A10 10 0 0 1 8 64z" fill="#9fcfdf"/>
      <rect x="22" y="30" width="54" height="14" rx="7" fill="#3b4a5c"/>
      <rect x="40" y="22" width="16" height="9" rx="2" fill="#3b4a5c"/>
      <circle cx="86" cy="30" r="13" fill="none" stroke="#d4433a" stroke-width="3"/>
      <path d="M86 12v10M86 38v10M68 30h10M94 30h10" stroke="#d4433a" stroke-width="3" stroke-linecap="round"/>
    </svg>`,

    mount(root, a) {
      api = a;
      root.innerHTML = TEMPLATE;
      r = api.refs(root);
      buildGrid(r.myGrid);
      buildGrid(r.oppGrid);
      r.myGrid.addEventListener('pointermove', onMyMove);
      r.myGrid.addEventListener('pointerleave', () => { hover = -1; if (V && placing()) renderMyGrid(); });
      r.myGrid.addEventListener('click', onMyClick);
      r.myGrid.addEventListener('contextmenu', (e) => { if (V && placing()) { e.preventDefault(); rotate(); } });
      r.oppGrid.addEventListener('pointerdown', onShoot);
      r.rotateBtn.addEventListener('click', rotate);
      r.randomBtn.addEventListener('click', () => { placement = randomFleet(); selected = null; api.sfx.click(); renderPlace(); });
      r.clearBtn.addEventListener('click', () => { placement = fleetDef.map(() => null); selected = 0; renderPlace(); });
      r.readyBtn.addEventListener('click', () => {
        if (!placement.every(Boolean)) return;
        api.send({ a: 'place', ships: placement });
        api.sfx.click();
      });
      r.editBtn.addEventListener('click', () => api.send({ a: 'edit' }));
      document.addEventListener('keydown', onKey);
    },

    render(view) {
      const prevPhase = V?.phase;
      V = view;
      if (!fleetDef.length) {
        fleetDef = V.fleet;
        placement = fleetDef.map(() => null);
        selected = 0;
      }
      // Yeniden bağlanınca: sunucudaki dizilimi yerele al.
      if (placing() && myBoard().ships && !placement.some(Boolean)) {
        placement = myBoard().ships.map((s) => ({ ...s }));
        selected = null;
      }
      const key = V.phase;
      if (key !== phaseKey) {
        phaseKey = key;
        hover = -1;
        if (prevPhase && V.phase === 'battle') api.sfx.go();
      }
      pendingShots.clear();
      render();
    },

    onFx(fx) {
      if (fx.kind === 'shot') {
        const mine = fx.by === api.me;
        if (fx.res === 'miss') api.sfx.splash();
        else if (fx.res === 'hit') api.sfx.boom();
        else api.sfx.sunk();
        if (fx.res === 'sunk') api.toast(mine ? `${fx.ship} batırıldı!` : `Gemin battı: ${fx.ship}`);
        if (!mine && fx.res !== 'miss' && r) api.bump(r.myGrid, 'shake');
      } else if (fx.kind === 'turn' && fx.timeout && fx.turn === api.me) {
        api.toast('Rakibin süresi doldu, sıra sende!');
      }
    },

    tick(now) {
      if (!V || !r || V.phase !== 'battle') {
        r?.oppGrid.classList.remove('armed');
        if (r) r.banner.hidden = true;
        return;
      }
      const isArmed = armed(now);
      r.oppGrid.classList.toggle('armed', isArmed);
      if (V.mode === 'hiz') {
        const remain = Math.max(0, V.cooldownUntil - now);
        r.coolBar.style.transform = `scaleX(${Math.min(1, remain / V.missCooldown)})`;
        r.coolText.textContent = isArmed ? 'Ateşe hazır!' : 'Topçular yeniden dolduruyor…';
        r.cool.classList.toggle('ready', isArmed);
        r.banner.hidden = true;
      } else {
        const spec = isSpectator();
        r.banner.hidden = spec || isArmed;
        if (!r.banner.hidden) r.banner.textContent = 'Sıra rakipte…';
      }
    },

    unmount() {
      document.removeEventListener('keydown', onKey);
      V = null;
      r = null;
      phaseKey = '';
      fleetDef = [];
      placement = [];
      selected = 0;
      dir = 'h';
      hover = -1;
      pendingShots.clear();
    },
  });
})();
