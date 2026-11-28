'use strict';

/*
 * Tahmin Yarışması (1–10 kişi)
 * Sayısal bir soru gelir, herkes bir sayı tahmin eder. Cevaba en yakın olan(lar) 3 puan alır,
 * tam bilen +2 bonus alır. Herkes cevap verince ya da süre dolunca doğru cevap açıklanır.
 */

// Cevapları tartışmasız, iyi bilinen sorular. note: açıklamada gösterilir.
const QUESTIONS = [
  // Tarih
  { cat: 'Tarih', q: 'Türkiye Cumhuriyeti hangi yıl ilan edildi?', a: 1923 },
  { cat: 'Tarih', q: 'İstanbul hangi yıl fethedildi?', a: 1453 },
  { cat: 'Tarih', q: 'Malazgirt Meydan Muharebesi hangi yıl yapıldı?', a: 1071 },
  { cat: 'Tarih', q: 'TBMM hangi yıl açıldı?', a: 1920 },
  { cat: 'Tarih', q: 'Büyük Taarruz hangi yıl başladı?', a: 1922 },
  { cat: 'Tarih', q: 'Çanakkale Kara Savaşları hangi yıl yapıldı?', a: 1915 },
  { cat: 'Tarih', q: 'Atatürk hangi yıl doğdu?', a: 1881 },
  { cat: 'Tarih', q: 'Harf İnkılabı hangi yıl yapıldı?', a: 1928 },
  { cat: 'Tarih', q: 'Türkiye\'de kadınlara milletvekili seçme ve seçilme hakkı hangi yıl tanındı?', a: 1934 },
  { cat: 'Tarih', q: 'Fatih Sultan Mehmet İstanbul\'u fethettiğinde kaç yaşındaydı?', a: 21 },
  { cat: 'Tarih', q: 'Ay\'a ilk insanlı iniş hangi yıl yapıldı?', a: 1969 },
  { cat: 'Tarih', q: 'Berlin Duvarı hangi yıl yıkıldı?', a: 1989 },
  { cat: 'Tarih', q: 'İkinci Dünya Savaşı hangi yıl sona erdi?', a: 1945 },
  { cat: 'Tarih', q: 'Fransız İhtilali hangi yıl başladı?', a: 1789 },
  { cat: 'Tarih', q: 'Kristof Kolomb Amerika kıtasına hangi yıl ulaştı?', a: 1492 },
  { cat: 'Tarih', q: 'Leonardo da Vinci hangi yıl doğdu?', a: 1452 },
  // Coğrafya
  { cat: 'Coğrafya', q: 'Türkiye\'de kaç il var?', a: 81 },
  { cat: 'Coğrafya', q: 'Türkiye kaç ülkeyle kara sınırı paylaşır?', a: 8 },
  { cat: 'Coğrafya', q: 'Ağrı Dağı kaç metre yüksekliğindedir?', a: 5137, unit: 'm' },
  { cat: 'Coğrafya', q: 'Everest Dağı kaç metre yüksekliğindedir?', a: 8849, unit: 'm', note: '2020 ölçümüne göre 8.848,86 m' },
  { cat: 'Coğrafya', q: 'Kilimanjaro Dağı kaç metre yüksekliğindedir?', a: 5895, unit: 'm' },
  { cat: 'Coğrafya', q: 'Türkiye\'nin yüzölçümü yaklaşık kaç km²\'dir?', a: 783562, unit: 'km²' },
  { cat: 'Coğrafya', q: 'Türkiye\'nin en uzun nehri Kızılırmak kaç km uzunluğundadır?', a: 1355, unit: 'km' },
  { cat: 'Coğrafya', q: 'Nil Nehri yaklaşık kaç km uzunluğundadır?', a: 6650, unit: 'km' },
  { cat: 'Coğrafya', q: 'Dünya\'nın ekvatordaki çevresi yaklaşık kaç km\'dir?', a: 40075, unit: 'km' },
  { cat: 'Coğrafya', q: 'Eyfel Kulesi kaç metre yüksekliğindedir (antenleriyle)?', a: 330, unit: 'm' },
  { cat: 'Coğrafya', q: 'Dünya nüfusu yaklaşık kaç milyardır?', a: 8, unit: 'milyar', note: '2025 itibarıyla 8,2 milyar civarı' },
  { cat: 'Coğrafya', q: 'Türkiye\'nin nüfusu yaklaşık kaç milyondur?', a: 86, unit: 'milyon', note: 'TÜİK 2024 sonu: 85,7 milyon' },
  // Bilim ve doğa
  { cat: 'Bilim', q: 'Güneş Sistemi\'nde kaç gezegen var?', a: 8 },
  { cat: 'Bilim', q: 'Yetişkin bir insanın vücudunda kaç kemik vardır?', a: 206 },
  { cat: 'Bilim', q: 'İnsanda kaç kromozom bulunur?', a: 46 },
  { cat: 'Bilim', q: 'Bir yetişkinin ağzında (20 yaş dişleri dahil) kaç diş vardır?', a: 32 },
  { cat: 'Bilim', q: 'Periyodik tabloda bilinen kaç element var?', a: 118 },
  { cat: 'Bilim', q: 'Suyun deniz seviyesindeki kaynama noktası kaç °C\'dir?', a: 100, unit: '°C' },
  { cat: 'Bilim', q: 'Işık saniyede yaklaşık kaç km yol alır?', a: 300000, unit: 'km', note: 'Tam değeri 299.792 km' },
  { cat: 'Bilim', q: 'Ay\'ın Dünya\'ya ortalama uzaklığı yaklaşık kaç km\'dir?', a: 384400, unit: 'km' },
  { cat: 'Bilim', q: 'Güneş\'in Dünya\'ya uzaklığı yaklaşık kaç milyon km\'dir?', a: 150, unit: 'milyon km' },
  { cat: 'Bilim', q: 'Güneş ışığı Dünya\'ya yaklaşık kaç dakikada ulaşır?', a: 8, unit: 'dk' },
  { cat: 'Bilim', q: 'Mars\'ın kaç uydusu var?', a: 2 },
  { cat: 'Bilim', q: 'Bir su molekülünde kaç atom bulunur?', a: 3 },
  { cat: 'Bilim', q: 'Ahtapotun kaç kolu vardır?', a: 8 },
  { cat: 'Bilim', q: 'Arının kaç bacağı vardır?', a: 6 },
  { cat: 'Bilim', q: 'Fillerin gebelik süresi yaklaşık kaç aydır?', a: 22, unit: 'ay' },
  { cat: 'Bilim', q: 'Mavi balina yaklaşık kaç metre uzunluğa ulaşabilir?', a: 30, unit: 'm' },
  { cat: 'Bilim', q: 'Yetişkin bir insan beyni yaklaşık kaç gramdır?', a: 1400, unit: 'g' },
  // Spor
  { cat: 'Spor', q: 'Maraton koşusu kaç metredir?', a: 42195, unit: 'm' },
  { cat: 'Spor', q: 'Brezilya Dünya Kupası\'nı kaç kez kazandı?', a: 5 },
  { cat: 'Spor', q: 'FIFA Dünya Kupası ilk kez hangi yıl düzenlendi?', a: 1930 },
  { cat: 'Spor', q: 'Modern Olimpiyat Oyunları ilk kez hangi yıl düzenlendi?', a: 1896 },
  { cat: 'Spor', q: 'Galatasaray UEFA Kupası\'nı hangi yıl kazandı?', a: 2000 },
  { cat: 'Spor', q: 'Türkiye 2002 Dünya Kupası\'nı kaçıncı sırada bitirdi?', a: 3 },
  { cat: 'Spor', q: 'Voleybolda (beşinci set hariç) bir set kaç sayıda biter?', a: 25 },
  { cat: 'Spor', q: 'Bir futbol maçının normal süresi kaç dakikadır?', a: 90, unit: 'dk' },
  { cat: 'Spor', q: 'Olimpiyat bayrağında kaç halka vardır?', a: 5 },
  // Gündelik hayat ve oyunlar
  { cat: 'Gündelik', q: 'Satranç tahtasında kaç kare vardır?', a: 64 },
  { cat: 'Gündelik', q: 'Tavlada her oyuncunun kaç pulu vardır?', a: 15 },
  { cat: 'Gündelik', q: 'Bir okey setinde kaç taş vardır?', a: 106 },
  { cat: 'Gündelik', q: 'Jokersiz bir iskambil destesinde kaç kart vardır?', a: 52 },
  { cat: 'Gündelik', q: 'Bir zarın karşılıklı yüzlerinin toplamı kaçtır?', a: 7 },
  { cat: 'Gündelik', q: 'Standart bir piyanoda kaç tuş vardır?', a: 88 },
  { cat: 'Gündelik', q: 'Standart bir gitarda kaç tel vardır?', a: 6 },
  { cat: 'Gündelik', q: 'Türk alfabesinde kaç harf vardır?', a: 29 },
  { cat: 'Gündelik', q: 'Bir yılda kaç saat vardır (artık yıl değil)?', a: 8760 },
  { cat: 'Gündelik', q: 'Bir haftada kaç saat vardır?', a: 168 },
  { cat: 'Gündelik', q: 'Bir günde kaç dakika vardır?', a: 1440 },
  { cat: 'Gündelik', q: 'Rubik küpünün bir yüzünde kaç kare vardır?', a: 9 },
  { cat: 'Gündelik', q: 'Türk bayrağındaki yıldızın kaç köşesi vardır?', a: 5 },
  // Kültür
  { cat: 'Kültür', q: 'Beethoven kaç senfoni besteledi?', a: 9 },
  { cat: 'Kültür', q: 'Harry Potter serisinde kaç kitap vardır?', a: 7 },
  { cat: 'Kültür', q: 'Mimar Sinan hangi yıl öldü?', a: 1588 },
  { cat: 'Gündelik', q: 'İzmir\'in plaka kodu kaçtır?', a: 35 },
];

const REVEAL_MS = 7_000;
const MAX_ABS = 1e12;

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

function shuffle(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function parseNumber(raw) {
  if (typeof raw === 'number') return raw;
  const s = String(raw ?? '').trim().replace(/\s/g, '');
  if (!s) return NaN;
  // 1.234.567 ya da 1,5 gibi yazımları kabul et
  let norm = s;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) norm = s.replace(/\./g, '').replace(',', '.');
  else norm = s.replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(norm) ? Number(norm) : NaN;
}

function startQuestion(g, ctx) {
  if (g.qi + 1 >= g.order.length) return finish(g, ctx);
  g.qi += 1;
  g.answers = {};
  g.reveal = null;
  setPhase(g, ctx, 'question', g.timeMs, () => reveal(g, ctx));
}

function reveal(g, ctx) {
  const q = g.order[g.qi];
  const rows = [...g.active].map((id) => {
    const v = g.answers[id];
    return { id, name: g.names[id], v: v ?? null, dist: v == null ? null : Math.abs(v - q.a), pts: 0 };
  });
  const answered = rows.filter((x) => x.dist != null);
  const best = answered.length ? Math.min(...answered.map((x) => x.dist)) : null;
  for (const row of answered) {
    if (row.dist === best) row.pts += 3;
    if (row.dist === 0) row.pts += 2;
    g.scores[row.id] += row.pts;
  }
  rows.sort((a, b) => (a.dist ?? Infinity) - (b.dist ?? Infinity));
  g.reveal = { q: q.q, cat: q.cat, a: q.a, unit: q.unit || '', note: q.note || '', rows };
  ctx.fx({ kind: 'reveal' });
  setPhase(g, ctx, 'reveal', REVEAL_MS, () => startQuestion(g, ctx));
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
    text: `${g.order.length} soru bitti. ` + active.sort((a, b) => g.scores[b] - g.scores[a]).map((id) => `${g.names[id]}: ${g.scores[id]}`).join(' · '),
  };
}

function create(ctx, { ids, names, settings }) {
  const g = {
    ids,
    names,
    active: new Set(ids),
    timeMs: settings.time * 1000,
    order: shuffle(QUESTIONS, ctx.rand).slice(0, settings.count),
    qi: -1,
    phase: 'question',
    phaseStart: 0,
    deadline: 0,
    answers: {},
    reveal: null,
    scores: Object.fromEntries(ids.map((id) => [id, 0])),
    finished: false,
    result: null,
  };
  startQuestion(g, ctx);
  return g;
}

function action(g, ctx, pid, msg) {
  if (msg.a !== 'answer' || g.phase !== 'question' || !g.active.has(pid)) return;
  if (g.answers[pid] != null) return 'Bu soruya zaten cevap verdin.';
  const v = parseNumber(msg.v);
  if (!Number.isFinite(v) || Math.abs(v) > MAX_ABS) return 'Geçerli bir sayı yaz.';
  g.answers[pid] = v;
  ctx.fx({ kind: 'answered', by: pid });
  if ([...g.active].every((id) => g.answers[id] != null)) reveal(g, ctx);
}

function onLeave(g, ctx, pid) {
  g.active.delete(pid);
  if (g.active.size < 1) return 'abort';
  if (g.phase === 'question' && [...g.active].every((id) => g.answers[id] != null)) reveal(g, ctx);
  return 'continue';
}

function view(g, ctx, vid) {
  const me = g.active.has(vid) ? vid : null;
  const q = g.order[g.qi];
  const label = `Soru ${g.qi + 1}/${g.order.length}`;
  let status = '';
  let timer = null;
  if (g.phase === 'question') {
    status = `${label} · ${Object.keys(g.answers).length}/${g.active.size} cevap verdi`;
    timer = { label: 'Süre', start: g.phaseStart, deadline: g.deadline };
  } else if (g.phase === 'reveal') {
    status = `${label} · doğru cevap ${g.reveal.a.toLocaleString('tr-TR')}`;
    timer = { label: 'Sonraki soru', start: g.phaseStart, deadline: g.deadline };
  } else {
    status = 'Oyun bitti';
  }
  return {
    phase: g.phase,
    index: g.qi + 1,
    total: g.order.length,
    question: g.phase === 'question' ? { q: q.q, cat: q.cat, unit: q.unit || '' } : null,
    myAnswer: me ? g.answers[me] ?? null : null,
    players: g.ids.map((id) => ({
      id,
      name: g.names[id],
      active: g.active.has(id),
      score: g.scores[id],
      answered: g.answers[id] != null,
    })),
    reveal: g.reveal,
    status,
    timer,
    countdown: null,
    result: g.result,
  };
}

module.exports = {
  id: 'tahmin',
  name: 'Tahmin Yarışması',
  tagline: '“Ağrı Dağı kaç metre?” Kesin bilmen gerekmiyor; en yakın tahmini yapan puanı alır. Tek başına da oynanır.',
  players: [1, 10],
  minutes: '5–10 dk',
  howTo: [
    'Her turda sayısal bir soru gelir. Cevabını bir sayı olarak yaz ve gönder.',
    'Herkes cevap verince ya da süre dolunca doğru cevap açıklanır.',
    'Cevaba en yakın olan(lar) 3 puan alır. Tam bilen 2 puan daha kazanır.',
    'Tek kişi de oynayabilirsin: kendi rekorunu kır!',
  ],
  settingsSchema: [
    {
      key: 'count',
      type: 'choice',
      label: 'Soru sayısı',
      default: 10,
      options: [5, 10, 15].map((v) => ({ value: v, label: `${v} soru` })),
    },
    {
      key: 'time',
      type: 'choice',
      label: 'Soru başına süre',
      default: 25,
      options: [15, 25, 40].map((v) => ({ value: v, label: `${v} sn` })),
    },
  ],
  QUESTIONS,
  parseNumber,
  create,
  action,
  view,
  onLeave,
};
