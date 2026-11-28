/* İsim-Şehir — tarayıcı modülü */
(() => {
  'use strict';

  const ALPHABET = [...'ABCÇDEFGHIİKLMNOÖPRSŞTUÜVYZ'];
  const lower = (s) => s.toLocaleLowerCase('tr');

  let api = null;
  let r = null;
  let V = null;
  let phaseKey = '';
  let formKey = '';
  let answers = {};
  let inputs = {};
  let sendTimer = 0;
  let lastShuffle = 0;
  let landed = false;

  const TEMPLATE = `
  <div class="is-wrap">
    <section class="is-main card">
      <header class="is-head">
        <div class="is-letter" data-ref="letter">?</div>
        <div>
          <span class="eyebrow" data-ref="roundText"></span>
          <h3 data-ref="title"></h3>
          <p class="muted small" data-ref="subtitle"></p>
        </div>
      </header>

      <div class="is-view is-spin" data-v="letter">
        <p>Harf çekiliyor… Kalemler hazır!</p>
      </div>

      <div class="is-view" data-v="write">
        <div class="is-stopbar" data-ref="stopBar" hidden></div>
        <div class="is-form" data-ref="form"></div>
        <p class="is-watch muted" data-ref="watchNote" hidden>Oyuncular yazıyor…</p>
        <button class="btn primary big" type="button" data-ref="stopBtn">Bitti! STOP</button>
      </div>

      <div class="is-view" data-v="review">
        <p class="muted small" data-ref="reviewHelp"></p>
        <div class="is-review" data-ref="reviewList"></div>
        <button class="btn primary big" type="button" data-ref="doneBtn">Oylamayı bitirdim</button>
      </div>

      <div class="is-view" data-v="results">
        <div class="is-table-wrap"><table class="is-table" data-ref="resultTable"></table></div>
      </div>
    </section>

    <aside class="is-side card">
      <h4 class="sub">Puan durumu</h4>
      <ol class="is-scores" data-ref="scoreList"></ol>
      <div data-ref="progressBox">
        <h4 class="sub">Kim ne kadar yazdı</h4>
        <ul class="is-progress" data-ref="progressList"></ul>
      </div>
    </aside>
  </div>`;

  /* ---------- yardımcılar ---------- */
  const isPlayer = () => V.players.some((p) => p.id === api.me && p.active);
  const myRow = () => V.players.find((p) => p.id === api.me);
  const colorOf = (id) => api.playerColor(Math.max(0, V.players.findIndex((p) => p.id === id)));
  const filledCount = () => V.cats.filter((c) => (answers[c] || '').trim()).length;
  const allFilled = () => filledCount() === V.cats.length;

  function letterOk(text) {
    const t = lower(text.trim());
    return !t || t.startsWith(lower(V.letter));
  }

  function sendAnswers() {
    clearTimeout(sendTimer);
    sendTimer = 0;
    if (V?.phase === 'write' && isPlayer()) api.send({ a: 'answers', answers });
  }

  function scheduleSend() {
    clearTimeout(sendTimer);
    sendTimer = setTimeout(sendAnswers, V.stopBy ? 0 : 250);
  }

  function stop() {
    if (!allFilled() || V.stopBy) return;
    clearTimeout(sendTimer);
    api.send({ a: 'stop', answers });
  }

  /* ---------- yazma formu ---------- */
  function buildForm() {
    r.form.innerHTML = '';
    inputs = {};
    if (!isPlayer()) return;
    if (V.myAnswers && !Object.keys(answers).length) answers = { ...V.myAnswers }; // yeniden bağlanınca
    V.cats.forEach((cat, k) => {
      const input = api.h('input', {
        class: 'input',
        maxlength: '30',
        autocomplete: 'off',
        autocapitalize: 'words',
        spellcheck: 'false',
        placeholder: `${V.letter} ile başlayan…`,
        enterkeyhint: k === V.cats.length - 1 ? 'done' : 'next',
      });
      input.value = answers[cat] || '';
      input.addEventListener('input', () => {
        answers[cat] = input.value;
        markInput(input);
        scheduleSend();
        renderStopBtn();
        renderProgress();
      });
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const next = inputs[V.cats[k + 1]];
        if (next) next.focus();
        else if (allFilled()) stop();
      });
      markInput(input);
      inputs[cat] = input;
      r.form.append(api.h('label', { class: 'is-field' }, api.h('span', { text: cat }), input));
    });
    setTimeout(() => inputs[V.cats[0]]?.focus(), 50);
  }

  function markInput(input) {
    const v = input.value.trim();
    input.classList.toggle('bad', !!v && !letterOk(v));
    input.classList.toggle('ok', !!v && letterOk(v));
  }

  function renderStopBtn() {
    const btn = r.stopBtn;
    btn.hidden = !isPlayer();
    if (V.stopBy) {
      btn.disabled = true;
      btn.textContent = `${V.stopBy} STOP dedi!`;
    } else {
      btn.disabled = !allFilled();
      btn.textContent = allFilled() ? 'Bitti! STOP' : `STOP için hepsini doldur (${filledCount()}/${V.cats.length})`;
    }
  }

  /* ---------- çizim ---------- */
  function renderHead() {
    r.roundText.textContent = `Tur ${V.round}/${V.rounds}`;
    if (V.phase !== 'letter') r.letter.textContent = V.letter || '?';
    r.letter.classList.toggle('spinning', V.phase === 'letter' && !landed);
    const titles = {
      letter: ['Harf çekiliyor…', ''],
      write: [`“${V.letter}” ile başlayanlar`, 'Bütün kutuları doldurunca STOP diyebilirsin.'],
      review: ['Cevapları kontrol et', 'Şüpheli cevapları işaretle, sonra “Oylamayı bitirdim”e bas.'],
      results: [`Tur ${V.round} sonuçları`, 'Farklı cevap 10 · aynı cevap 5 · tek geçerli cevap 20'],
      over: ['Son turun sonuçları', 'Farklı cevap 10 · aynı cevap 5 · tek geçerli cevap 20'],
    };
    const [title, sub] = titles[V.phase] || ['', ''];
    r.title.textContent = title;
    r.subtitle.textContent = sub;
  }

  function renderWrite() {
    const key = `${V.round}|${V.cats.join(',')}|${isPlayer()}`;
    if (key !== formKey) {
      formKey = key;
      buildForm();
    }
    r.watchNote.hidden = isPlayer();
    r.stopBar.hidden = !V.stopBy;
    if (V.stopBy) r.stopBar.textContent = `⏱ ${V.stopBy} STOP dedi! Son saniyeler, hızlı yaz!`;
    renderStopBtn();
  }

  function renderReview() {
    const voters = V.voters;
    r.reviewHelp.textContent = voters === 1
      ? 'Rakibin cevabı uymuyorsa ✗ ile işaretle. İşaretlediğin cevap geçersiz sayılır. Harfi uymayan ve boş cevaplar zaten sayılmaz.'
      : `Uymayan cevapları ✗ ile işaretle. Diğer ${voters} oyuncunun yarısından fazlası işaretlerse cevap geçersiz sayılır. Harfi uymayan ve boş cevaplar zaten sayılmaz.`;
    const mine = myRow();
    const canVote = isPlayer() && !mine?.done;
    r.reviewList.innerHTML = '';
    for (const cat of V.cats) {
      const block = api.h('div', { class: 'is-cat' }, api.h('h4', { text: cat }));
      for (const row of V.table) {
        const c = row.cells[cat];
        const own = row.id === api.me;
        const rejected = c.auto === 'ok' && c.rejects * 2 > voters;
        const state = c.auto !== 'ok' ? 'bad' : rejected ? 'rejected' : 'ok';
        block.append(
          api.h('div', { class: `is-ans ${state}` },
            api.h('span', { class: 'who', style: `--c:${colorOf(row.id)}`, text: row.name }),
            api.h('span', { class: 'txt', text: c.text || '—' }),
            c.auto === 'empty' ? api.tag('boş') : null,
            c.auto === 'letter' ? api.tag('harf uymuyor', 'warn') : null,
            c.auto === 'ok' && c.rejects ? api.tag(`${c.rejects} ✗`, 'warn') : null,
            own ? api.tag('sen', 'you') : null,
            !own && c.auto === 'ok' && canVote
              ? api.h('button', {
                  type: 'button',
                  class: `is-vote${c.myVote ? ' on' : ''}`,
                  title: c.myVote ? 'İşareti kaldır' : 'Bu cevap uymuyor',
                  text: c.myVote ? '✗ Uymuyor' : '✗',
                  onclick: () => api.send({ a: 'vote', id: row.id, cat, reject: !c.myVote }),
                })
              : null),
        );
      }
      r.reviewList.append(block);
    }
    const active = V.players.filter((p) => p.active);
    const doneCount = active.filter((p) => p.done).length;
    r.doneBtn.hidden = !isPlayer();
    r.doneBtn.disabled = !!mine?.done;
    r.doneBtn.classList.toggle('done', !!mine?.done);
    r.doneBtn.textContent = mine?.done ? `✓ Bitirdin · diğerleri bekleniyor (${doneCount}/${active.length})` : `Oylamayı bitirdim (${doneCount}/${active.length})`;
  }

  function renderResults() {
    const t = r.resultTable;
    t.innerHTML = '';
    if (!V.table) return;
    const head = api.h('tr', null, api.h('th', { text: 'Oyuncu' }), ...V.cats.map((c) => api.h('th', { text: c })), api.h('th', { text: 'Tur' }), api.h('th', { text: 'Toplam' }));
    t.append(api.h('thead', null, head));
    const body = api.h('tbody');
    const rows = V.table
      .map((row) => ({ row, p: V.players.find((x) => x.id === row.id) }))
      .sort((a, b) => (b.p?.score ?? 0) - (a.p?.score ?? 0));
    for (const { row, p } of rows) {
      body.append(
        api.h('tr', { class: row.id === api.me ? 'me' : '' },
          api.h('td', { class: 'nm' }, api.h('span', { class: 'dot', style: `background:${colorOf(row.id)}` }), row.name),
          ...V.cats.map((cat) => {
            const c = row.cells[cat];
            return api.h('td', { class: c.valid ? 'v' : 'x' },
              api.h('span', { class: 'ans', text: c.text || '—' }),
              api.h('b', { class: `pts p${c.pts}`, text: c.pts }));
          }),
          api.h('td', { class: 'sum', text: `+${p?.roundTotal ?? 0}` }),
          api.h('td', { class: 'total', text: p?.score ?? 0 })),
      );
    }
    t.append(body);
  }

  function renderScores() {
    r.scoreList.innerHTML = '';
    [...V.players].sort((a, b) => b.score - a.score).forEach((p) => {
      r.scoreList.append(
        api.h('li', { class: `${p.id === api.me ? 'me' : ''}${p.active ? '' : ' left'}` },
          api.h('span', { class: 'dot', style: `background:${colorOf(p.id)}` }),
          api.h('span', { class: 'nm', text: p.name + (p.id === api.me ? ' (sen)' : '') + (p.active ? '' : ' · ayrıldı') }),
          ['results', 'over'].includes(V.phase) && p.roundTotal != null ? api.h('span', { class: 'delta', text: `+${p.roundTotal}` }) : null,
          api.h('b', { text: p.score })),
      );
    });
  }

  function renderProgress() {
    const show = V.phase === 'write';
    r.progressBox.hidden = !show;
    if (!show) return;
    r.progressList.innerHTML = '';
    for (const p of V.players.filter((x) => x.active)) {
      const filled = p.id === api.me ? filledCount() : p.filled ?? 0;
      const pct = Math.round((filled / V.cats.length) * 100);
      r.progressList.append(
        api.h('li', null,
          api.h('span', { class: 'nm', text: p.name + (p.id === api.me ? ' (sen)' : '') }),
          api.h('span', { class: 'bar' }, api.h('i', { style: `width:${pct}%;background:${colorOf(p.id)}` })),
          api.h('b', { text: `${filled}/${V.cats.length}` })),
      );
    }
  }

  KK.register({
    id: 'isim-sehir',
    accent: '#d9721c',
    accentSoft: '#fdebd9',
    icon: `<svg viewBox="0 0 120 80" aria-hidden="true">
      <rect x="40" y="8" width="72" height="64" rx="8" fill="#fff" stroke="#f0c9a3" stroke-width="2"/>
      <path d="M50 24h52M50 38h52M50 52h52" stroke="#f0c9a3" stroke-width="2"/>
      <path d="M52 21h20M52 35h26M52 49h16" stroke="#1d2230" stroke-width="3" stroke-linecap="round"/>
      <circle cx="26" cy="40" r="20" fill="#d9721c"/>
      <text x="26" y="48" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="900" font-size="24" fill="#fff">A</text>
      <rect x="84" y="58" width="24" height="10" rx="5" fill="#d4433a"/>
      <text x="96" y="66" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="900" font-size="8" fill="#fff">STOP</text>
    </svg>`,

    mount(root, a) {
      api = a;
      root.innerHTML = TEMPLATE;
      r = api.refs(root);
      r.stopBtn.addEventListener('click', stop);
      r.doneBtn.addEventListener('click', () => { api.send({ a: 'done' }); api.sfx.click(); });
    },

    render(view) {
      const prevPhase = V?.phase;
      V = view;
      const key = `${V.phase}|${V.round}`;
      if (key !== phaseKey) {
        phaseKey = key;
        if (V.phase === 'letter') {
          answers = {};
          formKey = '';
          landed = false;
        }
        if (prevPhase && V.phase === 'results') api.sfx.found();
      }
      const shown = V.phase === 'over' ? 'results' : V.phase;
      for (const el of r.form.closest('.is-main').querySelectorAll('.is-view')) el.hidden = el.dataset.v !== shown;
      renderHead();
      if (shown === 'write') renderWrite();
      else if (shown === 'review') renderReview();
      else if (shown === 'results') renderResults();
      renderScores();
      renderProgress();
    },

    onFx(fx) {
      if (fx.kind === 'stop') {
        api.sfx.alarm();
        if (fx.by !== api.me) {
          api.toast(`${fx.name} STOP dedi! 5 saniye!`);
          sendAnswers();
        }
      }
    },

    tick(now) {
      if (!V || !r || V.phase !== 'letter') return;
      if (now < V.deadline - 700) {
        if (now - lastShuffle > 70) {
          lastShuffle = now;
          r.letter.textContent = ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
        }
      } else if (!landed) {
        landed = true;
        r.letter.textContent = V.letter;
        r.letter.classList.remove('spinning');
        api.bump(r.letter, 'pop');
        api.sfx.go();
      }
    },

    unmount() {
      clearTimeout(sendTimer);
      V = null;
      r = null;
      phaseKey = '';
      formKey = '';
      answers = {};
      inputs = {};
      landed = false;
    },
  });
})();
