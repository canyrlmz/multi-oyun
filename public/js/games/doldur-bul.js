/* Doldur & Bul — tarayıcı modülü */
(() => {
  'use strict';

  const BOARD = 100;
  let api = null;
  let r = null; // data-ref ile işaretli elemanlar
  let V = null; // sunucudan gelen son görünüm
  let phaseKey = '';
  let localPick = null;
  const pendingFills = new Map();
  const pendingGuesses = new Set();

  const TEMPLATE = `
  <div class="db-arena">
    <article class="db-paper me">
      <header class="db-head">
        <span class="dot"></span>
        <div><h2 data-ref="meTitle">Senin kâğıdın</h2><div class="who" data-ref="meWho"></div></div>
        <span class="count"><b data-ref="meCount">0</b>/100</span>
      </header>
      <div class="db-progress"><i data-ref="meProg"></i></div>
      <div class="db-board" data-ref="boardMe"></div>
      <p class="db-hint" data-ref="meHint"></p>
    </article>

    <section class="db-center card">
      <div class="db-view" data-v="prep">
        <div class="db-result" data-ref="resultBar" hidden><b data-ref="resultMain"></b><span data-ref="resultSub"></span></div>
        <div class="db-prep-head">
          <div><span class="eyebrow" data-ref="prepEyebrow"></span><h3 data-ref="prepRole"></h3></div>
          <ul class="db-ready" data-ref="readyList"></ul>
        </div>
        <div class="stack" data-ref="prepFiller">
          <div class="db-pick-head">
            <span class="db-pick-label">Hedef sayın: <b class="db-pick-val marker" data-ref="pickVal">—</b></span>
            <button class="btn small" type="button" data-ref="randomBtn">Rastgele</button>
          </div>
          <p class="muted small">Daha önce seçilen sayıların üstü çizili. <span data-ref="leftCount"></span></p>
          <div class="db-numgrid" data-ref="pickGrid"></div>
        </div>
        <div class="db-wait" data-ref="prepWait">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <h4 data-ref="prepWaitTitle"></h4>
          <p data-ref="prepWaitText"></p>
        </div>
        <button class="btn primary big" type="button" data-ref="readyBtn">Hazırım</button>
      </div>

      <div class="db-view" data-v="play">
        <div class="stack" data-ref="playFinder">
          <div class="db-play-head"><h3>Sayıyı bul!</h3><span class="db-hint-badge" data-ref="hintBadge">İlk tahminini yap</span></div>
          <p class="muted small" data-ref="rangeText"></p>
          <div class="db-numgrid" data-ref="guessGrid"></div>
        </div>
        <div class="stack" data-ref="playWatch">
          <div><h3 data-ref="watchTitle"></h3><p class="muted" data-ref="watchText"></p></div>
          <div class="db-secret" data-ref="secretCard"><span>Senin gizli sayın</span><b data-ref="secretVal">—</b></div>
          <div class="db-stats">
            <div class="db-stat"><small>Bu tur doldurulan</small><b data-ref="roundFilledVal">0</b></div>
            <div class="db-stat"><small>Rakibin tahmini</small><b data-ref="watchTries">0</b></div>
          </div>
          <div>
            <h4 class="db-log-title">Tahminler <small class="muted" data-ref="watchRange"></small></h4>
            <ul class="db-log" data-ref="guessLog"></ul>
          </div>
        </div>
      </div>

      <div class="db-view db-reveal" data-v="reveal">
        <div class="db-reveal-num" data-ref="revealNum"></div>
        <h3 data-ref="revealTitle"></h3>
        <p class="muted" data-ref="revealText"></p>
        <p class="muted small">Roller değişiyor…</p>
      </div>

      <div class="db-view" data-v="over">
        <h3>Son durum</h3>
        <div class="db-final" data-ref="finalScores"></div>
      </div>
    </section>

    <article class="db-paper opp" data-ref="paperOpp">
      <header class="db-head">
        <span class="dot"></span>
        <div><h2 data-ref="oppTitle">Rakibin kâğıdı</h2><div class="who" data-ref="oppWho"></div></div>
        <span class="count"><b data-ref="oppCount">0</b>/100</span>
      </header>
      <div class="db-progress"><i data-ref="oppProg"></i></div>
      <div class="db-board" data-ref="boardOpp"></div>
      <p class="db-hint"></p>
    </article>
  </div>`;

  /* ---------- yardımcılar ---------- */
  const isSpectator = () => !V.players.some((p) => p.id === api.me);
  const isFiller = () => !isSpectator() && api.me === V.fillerId;
  const meIdx = () => Math.max(0, V.players.findIndex((p) => p.id === api.me));
  const mine = () => V.players[meIdx()];
  const theirs = () => V.players[1 - meIdx()];
  const nameOf = (id) => V.players.find((p) => p.id === id)?.name ?? '—';
  const fillerName = () => nameOf(V.fillerId);
  const finderName = () => nameOf(V.players.find((p) => p.id !== V.fillerId)?.id);
  const canFill = () => V.phase === 'play' && isFiller();

  function available() {
    const used = new Set(V.used);
    const out = [];
    for (let n = 1; n <= V.maxNumber; n++) if (!used.has(n)) out.push(n);
    return out;
  }

  function hintRange() {
    let lo = 1;
    let hi = V.maxNumber;
    for (const g of V.guesses) {
      if (g.hint === 'up') lo = Math.max(lo, g.n + 1);
      else if (g.hint === 'down') hi = Math.min(hi, g.n - 1);
    }
    return [lo, hi];
  }

  function buildBoard(el) {
    for (let i = 0; i < BOARD; i++) {
      el.append(api.h('div', { class: 'db-cell', dataset: { i }, style: `--r:${(Math.random() * 6 - 3).toFixed(1)}deg` }));
    }
  }

  function ensureNumGrid(grid) {
    if (Number(grid.dataset.max) === V.maxNumber) return;
    grid.dataset.max = V.maxNumber;
    grid.style.setProperty('--cols', V.maxNumber > 64 ? 10 : 8);
    grid.innerHTML = '';
    for (let n = 1; n <= V.maxNumber; n++) grid.append(api.h('button', { type: 'button', class: 'db-num', dataset: { n }, text: n }));
  }

  /* ---------- çizim ---------- */
  function paintBoard(boardEl, p, pending, now) {
    const board = p ? p.board : '';
    const cells = boardEl.children;
    let count = 0;
    for (let i = 0; i < BOARD; i++) {
      let on = board[i] === '1';
      if (!on && pending && pending.has(i)) {
        if (now - pending.get(i) < 1500) on = true;
        else pending.delete(i);
      }
      if (on) count++;
      if (cells[i].classList.contains('on') !== on) cells[i].classList.toggle('on', on);
    }
    return count;
  }

  function renderBoards() {
    const spec = isSpectator();
    const now = performance.now();
    const a = paintBoard(r.boardMe, mine(), spec ? null : pendingFills, now);
    const b = paintBoard(r.boardOpp, theirs(), null, now);
    const active = canFill();
    r.boardMe.classList.toggle('active', active);
    r.meTitle.textContent = spec ? '1. oyuncu' : 'Senin kâğıdın';
    r.meWho.textContent = mine()?.name ?? '';
    r.oppTitle.textContent = spec ? '2. oyuncu' : 'Rakibin kâğıdı';
    r.oppWho.textContent = theirs()?.name ?? '';
    r.meCount.textContent = a;
    r.oppCount.textContent = b;
    r.meProg.style.width = `${a}%`;
    r.oppProg.style.width = `${b}%`;
    r.meHint.textContent = active ? 'Hızlı ol! Boş kutulara tek tek tıkla.' : '';
    if (V.phase === 'play' && isFiller()) r.roundFilledVal.textContent = V.roundFilled + pendingFills.size;
  }

  function renderReadyList() {
    r.readyList.innerHTML = '';
    for (const p of V.players) {
      r.readyList.append(
        api.h('li', { class: p.ready ? 'ready' : '' },
          api.h('span', { text: p.name + (p.id === api.me ? ' (sen)' : '') }),
          api.h('span', { class: 'st', text: p.ready ? '✓ hazır' : 'bekliyor' })),
      );
    }
  }

  function renderPrep() {
    const spec = isSpectator();
    const filler = isFiller();
    const res = V.lastResult;
    r.resultBar.hidden = !res;
    if (res) {
      r.resultBar.className = `db-result ${res.found ? 'ok' : 'late'}`;
      r.resultMain.textContent = res.found ? `✓ Hedef (${res.secret}) bulundu!` : `Süre doldu, hedef ${res.secret} idi`;
      r.resultSub.textContent = `${res.fillerName} +${res.filled} kutu`;
    }
    r.prepEyebrow.textContent = `Tur #${V.round} hazırlığı`;
    r.prepRole.textContent = spec ? `${fillerName()} dolduracak` : filler ? 'Rolün: Kutuları doldur' : 'Rolün: Sayıyı bul';
    renderReadyList();

    r.prepFiller.hidden = !filler;
    r.prepWait.hidden = filler;
    const pick = localPick ?? V.secret;
    const meReady = !spec && !!mine()?.ready;

    if (filler) {
      r.pickVal.textContent = pick ?? '—';
      ensureNumGrid(r.pickGrid);
      const used = new Set(V.used);
      for (const b of r.pickGrid.children) {
        const n = Number(b.dataset.n);
        const isUsed = used.has(n);
        b.classList.toggle('used', isUsed);
        b.classList.toggle('sel', n === pick);
        b.disabled = isUsed || meReady;
      }
      r.leftCount.textContent = `${available().length} sayı kaldı.`;
      r.randomBtn.disabled = meReady;
    } else {
      const f = V.players.find((p) => p.id === V.fillerId);
      r.prepWaitTitle.textContent = f?.ready ? `${f.name} hedef sayıyı seçti ve hazır!` : `${f?.name ?? 'Rakip'} hedef sayıyı seçiyor…`;
      r.prepWaitText.textContent = spec
        ? 'Oyuncular hazırlanıyor.'
        : `Tur başlayınca 1–${V.maxNumber} arasından sayıyı bulmaya çalış. ` +
          (V.hints ? 'Her yanlışta “daha büyük / daha küçük” ipucu alırsın. ' : 'Bu odada ipucu kapalı! ') +
          'Sen ararken o kutularını dolduracak.';
    }

    const readyCount = V.players.filter((p) => p.ready).length;
    r.readyBtn.hidden = spec;
    r.readyBtn.classList.toggle('done', meReady);
    if (meReady) {
      r.readyBtn.disabled = true;
      r.readyBtn.textContent = `✓ Hazırsın · rakip bekleniyor (${readyCount}/2)`;
    } else if (filler) {
      r.readyBtn.disabled = pick == null;
      r.readyBtn.textContent = pick == null ? 'Önce bir sayı seç' : `Hazırım! (${pick} sayısını seç) · ${readyCount}/2`;
    } else {
      r.readyBtn.disabled = false;
      r.readyBtn.textContent = `Hazırım! (${readyCount}/2)`;
    }
  }

  function renderGuessGrid() {
    ensureNumGrid(r.guessGrid);
    const used = new Set(V.used);
    const guessed = new Map(V.guesses.map((g) => [g.n, g.hint]));
    const [lo, hi] = hintRange();
    for (const b of r.guessGrid.children) {
      const n = Number(b.dataset.n);
      const isUsed = used.has(n);
      const g = guessed.has(n);
      b.classList.toggle('used', isUsed);
      b.classList.toggle('miss', g);
      b.classList.toggle('up', g && guessed.get(n) === 'up');
      b.classList.toggle('down', g && guessed.get(n) === 'down');
      b.classList.toggle('out', !isUsed && !g && V.hints && (n < lo || n > hi));
      b.classList.toggle('pending', pendingGuesses.has(n));
      b.disabled = isUsed || g;
    }
    const last = V.guesses[V.guesses.length - 1];
    const badge = r.hintBadge;
    if (!last) {
      badge.textContent = V.phase === 'play' ? 'İlk tahminini yap' : 'Hazır ol…';
      badge.dataset.kind = '';
    } else if (last.hint === 'up') {
      badge.textContent = `${last.n} → daha BÜYÜK ↑`;
      badge.dataset.kind = 'up';
    } else if (last.hint === 'down') {
      badge.textContent = `${last.n} → daha KÜÇÜK ↓`;
      badge.dataset.kind = 'down';
    } else {
      badge.textContent = `${last.n} değil ✗`;
      badge.dataset.kind = 'no';
    }
    r.rangeText.textContent = V.hints
      ? `Olası aralık: ${lo}–${hi} · ${V.guesses.length} yanlış tahmin`
      : `${V.guesses.length} yanlış tahmin · ipucu kapalı`;
  }

  function renderWatch() {
    const filler = isFiller();
    r.watchTitle.textContent = filler ? 'Kâğıdını doldur!' : `${fillerName()} dolduruyor`;
    r.watchText.textContent = filler
      ? `${finderName()} sayını arıyor. Bulana kadar kendi kâğıdında olabildiğince çok kutuya tıkla!`
      : `${finderName()} gizli sayıyı arıyor.`;
    r.secretCard.hidden = !filler;
    if (filler) r.secretVal.textContent = V.secret ?? '—';
    r.roundFilledVal.textContent = V.roundFilled + (filler ? pendingFills.size : 0);
    r.watchTries.textContent = V.guesses.length;
    const [lo, hi] = hintRange();
    r.watchRange.textContent = V.hints && V.guesses.length ? `· aralık ${lo}–${hi}` : '';

    r.guessLog.innerHTML = '';
    if (!V.guesses.length) {
      r.guessLog.append(api.h('li', { class: 'empty', text: 'Henüz tahmin yok…' }));
      return;
    }
    [...V.guesses].reverse().forEach((g, k) => {
      r.guessLog.append(
        api.h('li', { class: `${g.hint || 'no'}${k === 0 ? ' latest' : ''}` },
          api.h('b', { text: g.n }),
          api.h('span', { text: g.hint === 'up' ? 'daha büyük ↑' : g.hint === 'down' ? 'daha küçük ↓' : 'değil ✗' })),
      );
    });
  }

  function renderPlay() {
    const watcher = isFiller() || isSpectator();
    r.playFinder.hidden = watcher;
    r.playWatch.hidden = !watcher;
    if (watcher) renderWatch();
    else renderGuessGrid();
  }

  function renderReveal() {
    const res = V.lastResult;
    if (!res) return;
    r.revealNum.textContent = res.secret;
    r.revealNum.classList.toggle('late', !res.found);
    r.revealTitle.textContent = res.found ? 'Bulundu!' : 'Süre doldu!';
    r.revealText.textContent = res.found
      ? `${res.finderName} ${res.tries}. tahminde buldu · ${res.fillerName} +${res.filled} kutu`
      : `${res.finderName} bulamadı · ${res.fillerName} +${res.filled} kutu`;
  }

  function renderOver() {
    r.finalScores.innerHTML = '';
    const winners = V.result?.winners || [];
    V.players.forEach((p, i) => {
      r.finalScores.append(
        api.h('div', { class: `db-fs ${i === meIdx() ? 'me' : 'opp'}${winners.includes(p.id) ? ' win' : ''}` },
          api.h('span', { text: p.name + (p.id === api.me ? ' (sen)' : '') }),
          api.h('b', { text: `${p.score}/100` })),
      );
    });
  }

  /* ---------- etkileşim ---------- */
  function onBoardPointer(e) {
    const cell = e.target.closest('.db-cell');
    if (!cell || !V || !canFill()) return;
    e.preventDefault();
    const i = Number(cell.dataset.i);
    if (mine().board[i] === '1' || pendingFills.has(i)) return;
    if (api.send({ a: 'fill', i })) {
      pendingFills.set(i, performance.now());
      api.sfx.fill();
      renderBoards();
      setTimeout(() => { if (V) renderBoards(); }, 1600); // onaylanmayan dolguyu geri al
    }
  }

  function choosePick(n) {
    if (!V || V.phase !== 'prep' || !isFiller() || mine()?.ready) return;
    localPick = n;
    api.send({ a: 'pick', n });
    api.sfx.click();
    renderPrep();
  }

  function pickRandom() {
    if (!V) return;
    const avail = available();
    if (!avail.length) return;
    const current = localPick ?? V.secret;
    let n;
    do { n = avail[Math.floor(Math.random() * avail.length)]; } while (avail.length > 1 && n === current);
    choosePick(n);
  }

  function onGuessPointer(e) {
    const b = e.target.closest('.db-num');
    if (!b || b.disabled || !V || V.phase !== 'play' || isSpectator() || isFiller()) return;
    e.preventDefault();
    const n = Number(b.dataset.n);
    if (pendingGuesses.has(n)) return;
    if (api.send({ a: 'guess', n })) {
      pendingGuesses.add(n);
      api.sfx.click();
      b.classList.add('pending');
    }
  }

  KK.register({
    id: 'doldur-bul',
    accent: '#2c50cf',
    accentSoft: '#e5ebfd',
    icon: `<svg viewBox="0 0 120 80" aria-hidden="true">
      <rect x="6" y="6" width="68" height="68" rx="8" fill="#fff" stroke="#c9cfe6" stroke-width="2"/>
      ${[0, 1, 2, 3, 4].map((rr) => [0, 1, 2, 3, 4].map((cc) => {
        const on = (rr === 0) || (cc >= 3 && rr <= 3) || (rr === 4 && cc >= 2);
        return `<rect x="${12 + cc * 12}" y="${12 + rr * 12}" width="10" height="10" rx="2" fill="${on ? '#2c50cf' : '#eef1fb'}"/>`;
      }).join('')).join('')}
      <circle cx="94" cy="36" r="18" fill="#ffd43b"/>
      <text x="94" y="43" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="900" font-size="20" fill="#1d2230">36</text>
      <path d="M86 60h16M90 66h8" stroke="#d4433a" stroke-width="3" stroke-linecap="round"/>
    </svg>`,

    mount(root, a) {
      api = a;
      root.innerHTML = TEMPLATE;
      r = api.refs(root);
      buildBoard(r.boardMe);
      buildBoard(r.boardOpp);
      r.boardMe.addEventListener('pointerdown', onBoardPointer);
      r.pickGrid.addEventListener('click', (e) => {
        const b = e.target.closest('.db-num');
        if (b && !b.disabled) choosePick(Number(b.dataset.n));
      });
      r.guessGrid.addEventListener('pointerdown', onGuessPointer);
      r.randomBtn.addEventListener('click', pickRandom);
      r.readyBtn.addEventListener('click', () => { if (api.send({ a: 'ready' })) api.sfx.click(); });
    },

    render(view) {
      const prevPhase = V?.phase;
      V = view;
      const key = `${V.phase}|${V.round}`;
      if (key !== phaseKey) {
        phaseKey = key;
        localPick = null;
        pendingGuesses.clear();
        pendingFills.clear();
        if (prevPhase && V.phase === 'play') api.sfx.go();
        if (prevPhase && V.phase === 'reveal' && !V.lastResult?.found) api.sfx.miss();
      } else {
        for (const n of pendingGuesses) if (V.guesses.some((g) => g.n === n)) pendingGuesses.delete(n);
        if (localPick != null && V.secret === localPick) localPick = null;
      }
      const me = mine();
      if (me) for (const i of pendingFills.keys()) if (me.board[i] === '1') pendingFills.delete(i);

      const shown = V.phase === 'countdown' ? 'play' : V.phase;
      for (const el of r.boardMe.closest('.db-arena').querySelectorAll('.db-view')) el.hidden = el.dataset.v !== shown;
      renderBoards();
      if (shown === 'prep') renderPrep();
      else if (shown === 'play') renderPlay();
      else if (shown === 'reveal') renderReveal();
      else if (shown === 'over') renderOver();
    },

    onFx(fx) {
      if (fx.kind === 'found') api.sfx.found();
      else if (fx.kind === 'miss') {
        api.sfx.miss();
        api.bump(r.hintBadge);
        api.bump(r.guessLog.firstElementChild, 'flash');
      }
    },

    unmount() {
      V = null;
      r = null;
      phaseKey = '';
      localPick = null;
      pendingFills.clear();
      pendingGuesses.clear();
    },
  });
})();
