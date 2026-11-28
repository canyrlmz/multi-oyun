/* Casus Kim? — tarayıcı modülü */
(() => {
  'use strict';

  let api = null;
  let r = null;
  let V = null;
  let roundKey = '';
  let hidden = false;
  let struck = new Set();
  let accuseSel = null;
  let guessMode = false;
  let guessSel = null;

  const TEMPLATE = `
  <div class="cs-wrap">
    <section class="cs-main">
      <div class="cs-card card" data-ref="cardBox">
        <div class="cs-face" data-ref="face"></div>
        <button class="btn small ghost cs-hide" type="button" data-ref="hideBtn">Kartı gizle</button>
      </div>
      <div class="cs-panel card" data-ref="panel"></div>
      <div class="cs-locs card">
        <h4 class="sub" data-ref="locTitle">Olası mekânlar</h4>
        <div class="cs-loc-grid" data-ref="locs"></div>
      </div>
    </section>
    <aside class="cs-side card">
      <h4 class="sub">Puan durumu</h4>
      <ol class="cs-scores" data-ref="scores"></ol>
      <p class="muted small cs-tip">İpucu: Sesli oynamıyorsanız soruları sağ alttaki sohbetten sorun.</p>
    </aside>
  </div>`;

  const me = () => V.players.find((p) => p.id === api.me && p.active) || null;
  const nameOf = (id) => V.players.find((p) => p.id === id)?.name ?? '—';
  const colorOf = (id) => api.playerColor(Math.max(0, V.players.findIndex((p) => p.id === id)));
  const others = () => V.players.filter((p) => p.active && p.id !== api.me);
  const isSpy = () => !!V.card?.spy;

  /* ---------- kart ---------- */
  function renderCard() {
    const face = r.face;
    face.innerHTML = '';
    r.cardBox.classList.toggle('spy', isSpy());
    r.cardBox.classList.toggle('hidden-card', hidden && !!V.card);
    r.hideBtn.hidden = !V.card;
    r.hideBtn.textContent = hidden ? 'Kartı göster' : 'Kartı gizle';
    if (V.card?.spy) {
      face.append(
        api.h('div', { class: 'cs-icon', text: '🕵️' }),
        api.h('div', null,
          api.h('span', { class: 'eyebrow', text: `Tur ${V.round}/${V.rounds}` }),
          api.h('h2', { text: 'Casussun!' }),
          api.h('p', { text: 'Mekânı bilmiyorsun. Soruları dinle, belli etme. Mekânı anladığında aşağıdan tahmin et.' })),
      );
    } else if (V.card) {
      face.append(
        api.h('div', { class: 'cs-icon', text: '📍' }),
        api.h('div', null,
          api.h('span', { class: 'eyebrow', text: `Tur ${V.round}/${V.rounds} · Mekân` }),
          api.h('h2', { text: V.card.location }),
          api.h('p', null, 'Rolün: ', api.h('b', { text: V.card.role }), '. Casus aranızda; soruların çok açık olmasın!')),
      );
    } else if (V.phase === 'roundEnd' || V.phase === 'over') {
      face.append(
        api.h('div', { class: 'cs-icon', text: '🔎' }),
        api.h('div', null, api.h('span', { class: 'eyebrow', text: `Tur ${V.round}/${V.rounds}` }), api.h('h2', { text: 'Tur bitti' }), api.h('p', { text: 'Mekân ve casus aşağıda.' })),
      );
    } else {
      face.append(
        api.h('div', { class: 'cs-icon', text: '👀' }),
        api.h('div', null, api.h('span', { class: 'eyebrow', text: 'İzleyici' }), api.h('h2', { text: 'İzliyorsun' }), api.h('p', { text: 'Mekânı ve casusu tur sonunda göreceksin.' })),
      );
    }
  }

  /* ---------- panel ---------- */
  function playerButtons(onPick, selected, disabledFn = () => false) {
    const wrap = api.h('div', { class: 'cs-people' });
    for (const p of others()) {
      wrap.append(api.h('button', {
        type: 'button',
        class: `cs-person${selected === p.id ? ' sel' : ''}`,
        style: `--c:${colorOf(p.id)}`,
        disabled: disabledFn(p),
        onclick: () => onPick(p.id),
      }, api.h('span', { class: 'dot' }), p.name));
    }
    return wrap;
  }

  function renderPanel() {
    const panel = r.panel;
    panel.innerHTML = '';
    const mine = me();

    if (V.phase === 'play') {
      panel.append(api.h('p', { class: 'cs-lead' }, 'İlk soruyu ', api.h('b', { text: nameOf(V.firstAsker) }), ' soruyor. Cevap veren bir sonraki soruyu sorar.'));
      if (!mine) return;
      if (isSpy()) {
        panel.append(api.h('div', { class: 'cs-spybox' },
          api.h('div', null, api.h('b', { text: 'Mekânı mı çözdün?' }), api.h('p', { class: 'muted small', text: 'Doğru tahmin turu kazandırır (+3), yanlış tahmin kaybettirir.' })),
          api.h('button', {
            type: 'button',
            class: `btn ${guessMode ? '' : 'primary'}`,
            text: guessMode ? 'Vazgeç' : 'Mekânı tahmin et',
            onclick: () => { guessMode = !guessMode; guessSel = null; render(); },
          })));
        if (guessMode) {
          panel.append(api.h('button', {
            type: 'button',
            class: 'btn primary big',
            disabled: !guessSel,
            text: guessSel ? `Tahminim: ${guessSel} — gönder` : 'Aşağıdaki listeden bir mekân seç',
            onclick: () => { if (guessSel) api.send({ a: 'guess', location: guessSel }); },
          }));
        }
      }
      const used = mine.usedAccuse;
      panel.append(api.h('h4', { class: 'sub', text: used ? 'Bu turdaki suçlama hakkını kullandın' : 'Birinden şüpheleniyor musun?' }));
      panel.append(playerButtons((id) => { accuseSel = accuseSel === id ? null : id; render(); }, accuseSel, () => used));
      if (accuseSel && !used) {
        panel.append(api.h('button', {
          type: 'button',
          class: 'btn primary big',
          text: `${nameOf(accuseSel)} casus! Oylamayı başlat`,
          onclick: () => { api.send({ a: 'accuse', target: accuseSel }); accuseSel = null; },
        }));
        panel.append(api.h('p', { class: 'muted small center-text', text: 'Diğer herkes “evet” derse suçlanan açıklanır. Turda tek hakkın var.' }));
      }
      return;
    }

    if (V.phase === 'vote') {
      const v = V.vote;
      panel.classList.add('alert');
      panel.append(api.h('h3', null, api.h('span', { style: `color:${colorOf(v.by)}`, text: nameOf(v.by) }), ', ', api.h('span', { style: `color:${colorOf(v.target)}`, text: nameOf(v.target) }), ' oyuncusunu casuslukla suçluyor!'));
      panel.append(api.h('p', { class: 'muted', text: `Herkes evet derse ${nameOf(v.target)} açıklanır. Bir kişi bile hayır derse oyun kaldığı yerden devam eder. (${v.yes}/${v.eligible} evet)` }));
      if (!mine) return;
      if (api.me === v.target) {
        panel.append(api.h('p', { class: 'cs-big', text: 'Seni suçluyorlar! Kendini savun.' }));
      } else if (v.myVote === null) {
        panel.append(api.h('div', { class: 'cs-votes' },
          api.h('button', { type: 'button', class: 'btn primary', text: 'Evet, casus o', onclick: () => api.send({ a: 'vote', yes: true }) }),
          api.h('button', { type: 'button', class: 'btn', text: 'Hayır', onclick: () => api.send({ a: 'vote', yes: false }) })));
      } else {
        panel.append(api.h('p', { class: 'cs-big', text: v.myVote ? 'Evet dedin. Diğerleri bekleniyor…' : 'Hayır dedin.' }));
      }
      return;
    }

    if (V.phase === 'final') {
      panel.classList.add('alert');
      panel.append(api.h('h3', { text: 'Süre doldu! Sence casus kim?' }));
      const voted = V.players.filter((p) => p.finalVoted).length;
      const total = V.players.filter((p) => p.active).length;
      panel.append(api.h('p', { class: 'muted', text: `En çok oyu alan açıklanır. Beraberlikte casus kazanır. (${voted}/${total} oy verildi)` }));
      if (mine) panel.append(playerButtons((id) => api.send({ a: 'final', target: id }), V.myFinal));
      return;
    }

    if (V.lastResult) {
      const res = V.lastResult;
      const spyWon = res.winner === 'spy';
      panel.classList.add(spyWon ? 'spywin' : 'townwin');
      const how = {
        caught: `${res.accuserName} casusu suçladı ve herkes onayladı.`,
        'caught-final': 'Son oylamada casus yakalandı.',
        wrong: `Yanlış kişi açıklandı: ${res.targetName} casus değildi!`,
        tie: 'Son oylamada beraberlik çıktı, casus kaçtı.',
        'guess-right': `Casus mekânı doğru tahmin etti: ${res.guess}.`,
        'guess-wrong': `Casus mekânı yanlış tahmin etti: ${res.guess}.`,
        'spy-left': 'Casus oyundan ayrıldı, tur puansız geçti.',
      }[res.how];
      const iAmSpy = res.spyId === api.me;
      panel.append(
        api.h('span', { class: 'eyebrow', text: `Tur ${res.round} sonucu` }),
        api.h('h3', { class: 'cs-result-title', text: spyWon ? (iAmSpy ? 'Kazandın, kimse çakmadı! 🕵️' : 'Casus kazandı!') : iAmSpy ? 'Yakalandın!' : 'Casus yakalandı!' }),
        api.h('div', { class: 'cs-reveal' },
          api.h('div', null, api.h('small', { text: 'Mekân' }), api.h('b', { text: res.location })),
          api.h('div', null, api.h('small', { text: 'Casus' }), api.h('b', { style: `color:${colorOf(res.spyId)}`, text: res.spyName }))),
        api.h('p', { text: how }),
      );
      if (res.points.length) {
        panel.append(api.h('p', { class: 'muted small', text: `Puanlar: ${res.points.map((x) => `${x.name} +${x.p}`).join(', ')}` }));
      }
    }
  }

  /* ---------- mekân listesi ---------- */
  function renderLocations() {
    const guessing = guessMode && isSpy() && V.phase === 'play';
    r.locTitle.innerHTML = '';
    if (guessing) r.locTitle.append('Tahmin için bir mekân seç');
    else r.locTitle.append('Olası mekânlar ', api.h('small', { text: '· tıkla, üstünü çiz' }));
    r.locs.classList.toggle('guessing', guessing);
    r.locs.innerHTML = '';
    for (const name of V.locations) {
      const revealed = V.lastResult && V.lastResult.location === name;
      r.locs.append(api.h('button', {
        type: 'button',
        class: `cs-loc${struck.has(name) ? ' struck' : ''}${guessSel === name && guessing ? ' sel' : ''}${revealed ? ' real' : ''}`,
        text: name,
        onclick: () => {
          if (guessing) guessSel = name;
          else if (struck.has(name)) struck.delete(name);
          else struck.add(name);
          render();
        },
      }));
    }
  }

  function renderScores() {
    r.scores.innerHTML = '';
    [...V.players].sort((a, b) => b.score - a.score).forEach((p) => {
      r.scores.append(api.h('li', { class: `${p.id === api.me ? 'me' : ''}${p.active ? '' : ' left'}` },
        api.h('span', { class: 'dot', style: `background:${colorOf(p.id)}` }),
        api.h('span', { class: 'nm', text: p.name + (p.id === api.me ? ' (sen)' : '') + (p.active ? '' : ' · ayrıldı') }),
        V.phase === 'play' && p.usedAccuse ? api.h('span', { class: 'tag warn', text: 'suçladı' }) : null,
        V.phase === 'final' && p.finalVoted ? api.h('span', { class: 'tag ok', text: 'oy verdi' }) : null,
        api.h('b', { text: p.score })));
    });
  }

  function render() {
    if (!V || !r) return;
    r.panel.className = 'cs-panel card';
    renderCard();
    renderPanel();
    renderLocations();
    renderScores();
  }

  KK.register({
    id: 'casus',
    accent: '#7a4fd0',
    accentSoft: '#eee7fb',
    icon: `<svg viewBox="0 0 120 80" aria-hidden="true">
      <circle cx="44" cy="40" r="26" fill="#3b2a63"/>
      <path d="M20 34h48l-6-14a6 6 0 0 0-6-4H32a6 6 0 0 0-6 4z" fill="#1d2230"/>
      <rect x="16" y="32" width="56" height="6" rx="3" fill="#1d2230"/>
      <circle cx="35" cy="47" r="6" fill="#fff"/><circle cx="53" cy="47" r="6" fill="#fff"/>
      <circle cx="36" cy="48" r="2.5" fill="#1d2230"/><circle cx="54" cy="48" r="2.5" fill="#1d2230"/>
      <rect x="78" y="16" width="34" height="46" rx="6" fill="#fff" stroke="#cdbcf0" stroke-width="2"/>
      <text x="95" y="46" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="900" font-size="26" fill="#7a4fd0">?</text>
    </svg>`,

    mount(root, a) {
      api = a;
      root.innerHTML = TEMPLATE;
      r = api.refs(root);
      r.hideBtn.addEventListener('click', () => { hidden = !hidden; renderCard(); });
      r.cardBox.addEventListener('click', (e) => {
        if (hidden && e.target !== r.hideBtn) { hidden = false; renderCard(); }
      });
    },

    render(view) {
      V = view;
      const key = `${V.round}`;
      if (key !== roundKey) {
        roundKey = key;
        struck = new Set();
        accuseSel = null;
        guessMode = false;
        guessSel = null;
      }
      if (V.phase !== 'play') {
        guessMode = false;
        accuseSel = null;
      }
      render();
    },

    onFx(fx) {
      if (!V) return;
      if (fx.kind === 'accuse') {
        api.sfx.alarm();
        api.toast(`${fx.byName}, ${fx.targetName} oyuncusunu suçladı! Oylama başladı.`);
      } else if (fx.kind === 'voteFail') {
        api.sfx.miss();
        api.toast(`Oylama tutmadı, ${fx.name} açıklanmadı. Oyun devam ediyor.`);
      } else if (fx.kind === 'round') {
        const spyWon = fx.winner === 'spy';
        const iAmSpy = V.card?.spy;
        if (spyWon === !!iAmSpy) api.sfx.found();
        else api.sfx.lose();
      }
    },

    unmount() {
      V = null;
      r = null;
      roundKey = '';
      struck = new Set();
      accuseSel = null;
      guessMode = false;
      guessSel = null;
    },
  });
})();
