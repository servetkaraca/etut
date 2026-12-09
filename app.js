import * as C from './calc.js';

const KEY = 'etut.v1';
const REPO_URL = 'https://github.com/servetkaraca/etut';
const app = document.getElementById('app');

let db = load();
let raf = 0;
let wakeLock = null;

/* ---------- Depolama ---------- */
function defaultLine() {
  return { availableMin: 450, demand: 800, tasks: [] };
}
function load() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (data && Array.isArray(data.studies)) {
      return { studies: data.studies, line: { ...defaultLine(), ...(data.line || {}) } };
    }
  } catch { /* bozuk veri: sıfırdan başla */ }
  return { studies: [], line: defaultLine() };
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    toast('Kaydedilemedi: tarayıcı depolama alanı dolu olabilir.');
  }
}

/* ---------- Yardımcılar ---------- */
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (value, fallback = 0) => {
  const n = Number(String(value ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
};
const inVal = (value) => String(value ?? '').replace('.', ',');
const findStudy = (id) => db.studies.find((s) => s.id === id);

function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2400);
}

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const slug = (s) => String(s || 'etut').toLocaleLowerCase('tr-TR')
  .replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'etut';

function freshTimer() {
  return { state: 'idle', lastMark: 0, pausedElapsed: 0, cycle: 1, idx: 0 };
}

function newStudy() {
  return {
    id: uid(),
    name: 'Yeni etüt',
    operation: '',
    station: '',
    analyst: '',
    allowance: 15,
    createdAt: new Date().toISOString(),
    elements: [
      { id: uid(), name: 'Parçayı al ve yerleştir', rating: 100, frequency: 1 },
      { id: uid(), name: 'İşlemi yap', rating: 100, frequency: 1 },
      { id: uid(), name: 'Parçayı bırak', rating: 100, frequency: 1 },
    ],
    observations: [],
    timer: freshTimer(),
  };
}

/* Tekrarlanabilir örnek veri (mulberry32) */
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function demoStudy() {
  const random = rng(2026);
  const base = [
    ['Gövdeyi fikstüre yerleştir', 6.2, 100],
    ["O-ring'i tak", 4.1, 105],
    ['Kapağı yerleştir', 9.5, 95],
    ['4 cıvatayı sık', 12.8, 110],
    ['Sızdırmazlık testi', 15.0, 100],
    ['Etiketle ve kutuya koy', 3.4, 100],
  ];
  const study = newStudy();
  Object.assign(study, {
    name: 'Örnek: Vana montaj istasyonu',
    operation: 'Küresel vana montajı',
    station: 'Montaj hattı 2',
    analyst: 'Örnek veri',
    allowance: 15,
    elements: base.map(([name, , rating]) => ({ id: uid(), name, rating, frequency: 1 })),
  });
  for (let cycle = 1; cycle <= 12; cycle += 1) {
    base.forEach(([, sec], i) => {
      let value = sec * (0.92 + random() * 0.16);
      if (cycle === 7 && i === 3) value *= 1.9; // vida yalama → aykırı okuma
      study.observations.push({ id: uid(), cycle, el: study.elements[i].id, ms: Math.round(value * 1000) });
    });
  }
  study.timer = { ...freshTimer(), state: 'paused', cycle: 13 };
  return study;
}

/* ---------- Paylaşılan "örnekle aç" linki: ?ornek ---------- */
if (new URLSearchParams(location.search).has('ornek')) {
  let demo = db.studies.find((s) => s.demo);
  if (!demo) {
    demo = Object.assign(demoStudy(), { demo: true });
    db.studies.push(demo);
  }
  if (!db.line.tasks.length) {
    const r = C.studyResults(demo);
    const takt = C.taktTime(num(db.line.availableMin), num(db.line.demand));
    db.line.tasks = C.autoAssign(r.elements.map((e) => ({ id: uid(), name: e.name, sec: Math.round(e.perUnit * 100) / 100, station: 1 })), takt);
  }
  save();
  history.replaceState(null, '', location.pathname + (location.hash || `#/etut/${demo.id}/sonuc`));
}

/* ---------- Yönlendirme ---------- */
window.addEventListener('hashchange', route);
route();

function route() {
  cancelAnimationFrame(raf);
  releaseWake();
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  let nav = 'home';
  if (parts[0] === 'etut' && parts[1]) {
    const study = findStudy(parts[1]);
    if (!study) { location.hash = '#/'; return; }
    if (parts[2] === 'kronometre') renderTimer(study);
    else if (parts[2] === 'sonuc') renderResults(study);
    else renderSetup(study);
  } else if (parts[0] === 'hat') {
    nav = 'line';
    renderLine();
  } else if (parts[0] === 'hakkinda') {
    nav = 'about';
    renderAbout();
  } else {
    renderHome();
  }
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === nav));
  if (!route.keepScroll) window.scrollTo(0, 0);
  route.keepScroll = false;
}
function rerender() {
  route.keepScroll = true;
  route();
}

/* ---------- Uygulamayı yükleme (PWA) ---------- */
var installPrompt = null; // var: route() ilk kez bu satırdan önce çalışıyor
function isStandalone() { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }
function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  if (document.getElementById('install-card')) rerender();
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  toast('Etüt yüklendi; ana ekranınızdan açabilirsiniz.');
  if (document.getElementById('install-card')) rerender();
});

function installCard() {
  if (isStandalone()) return '';
  let body;
  if (installPrompt) {
    body = `<p class="small" style="margin-top:0">Etüt'ü telefonunuza ya da bilgisayarınıza uygulama olarak yükleyin: ana ekrandan açılır, internet olmadan çalışır. Mağaza ve üyelik gerekmez.</p>
      <button class="btn primary" data-action="install">Uygulamayı yükle</button>`;
  } else if (isIOS()) {
    body = `<p class="small" style="margin-top:0">iPhone / iPad'e yüklemek için Safari'de alttaki <b>Paylaş</b> düğmesine (kare ve yukarı ok), ardından <b>Ana Ekrana Ekle</b>'ye dokunun. Etüt ana ekranınızda uygulama gibi açılır ve internetsiz çalışır.</p>`;
  } else {
    body = `<p class="small" style="margin-top:0">Android'de Chrome menüsünden (⋮) <b>Uygulamayı yükle</b> ya da <b>Ana ekrana ekle</b>'yi seçin. Bilgisayarda Chrome veya Edge adres çubuğundaki yükle simgesine tıklayın. Mağaza ve üyelik gerekmez; internetsiz çalışır.</p>`;
  }
  return `<div class="card install" id="install-card"><h3 style="margin-top:0">📲 Uygulamayı yükle</h3>${body}</div>`;
}

/* ---------- Ana sayfa ---------- */
function renderHome() {
  const list = db.studies.slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  app.innerHTML = `
    <section class="card hero">
      <h1>Cepte zaman etüdü</h1>
      <p>Kronometre, kâğıt ve Excel'e geçirme derdi bitti. İş öğelerini tanımla, telefonla ölç; standart süre, gerekli gözlem sayısı ve hat dengeleme anında hazır.</p>
      <div class="row">
        <button class="btn primary" data-action="new-study">+ Yeni etüt</button>
        <button class="btn" data-action="demo">Örnek etüdü dene</button>
      </div>
    </section>
    ${installCard()}
    <h2>Etütlerim</h2>
    ${list.length ? list.map(studyCard).join('') : `
      <div class="card empty">Henüz etüt yok. <b>Yeni etüt</b> ile başlayın ya da <b>örnek etüdü</b> açıp sonuç ekranını inceleyin.</div>`}
    <h2>Yedek</h2>
    <div class="card">
      <p class="muted small" style="margin-top:0">Veriler yalnızca bu cihazın tarayıcısında saklanır; hiçbir sunucuya gönderilmez. Cihaz değiştirirken yedeği indirip diğer cihazda yükleyin.</p>
      <div class="row">
        <button class="btn sm" data-action="backup">Yedeği indir</button>
        <label class="btn sm">Yedeği yükle<input type="file" accept="application/json,.json" data-action-change="restore" hidden></label>
      </div>
    </div>
    <p class="footer">Etüt · açık kaynak · <a href="${REPO_URL}" target="_blank" rel="noopener">GitHub</a></p>`;
}

function studyCard(study) {
  const r = C.studyResults(study);
  const status = !study.observations.length
    ? '<span class="pill warn">Ölçüm yok</span>'
    : r.enough ? '<span class="pill">Yeterli gözlem</span>' : '<span class="pill warn">Gözlem az</span>';
  const target = study.observations.length ? 'sonuc' : '';
  return `
    <a class="card study-item" href="#/etut/${study.id}${target ? '/' + target : ''}">
      <div>
        <h3>${esc(study.name)}</h3>
        <div class="muted small">${esc([study.operation, study.station].filter(Boolean).join(' · ') || 'Açıklama yok')}</div>
        <div class="small" style="margin-top:6px">${status} ${r.cycleStandard ? `&nbsp;<b>${C.fmt(r.cycleStandard)} sn</b>/adet · ${r.cycles} döngü` : ''}</div>
      </div>
      <span aria-hidden="true" class="muted">›</span>
    </a>`;
}

/* ---------- Etüt alt menüsü ---------- */
function studyTabs(study, current) {
  const tab = (key, label) => `<a class="btn sm ${current === key ? 'dark' : ''}" href="#/etut/${study.id}${key ? '/' + key : ''}">${label}</a>`;
  return `<div class="row no-print" style="margin-bottom:12px">${tab('', '1 · Kurulum')}${tab('kronometre', '2 · Kronometre')}${tab('sonuc', '3 · Sonuç')}</div>`;
}

/* ---------- Kurulum ---------- */
function renderSetup(study) {
  app.innerHTML = `
    ${studyTabs(study, '')}
    <h1>Etüt kurulumu</h1>
    <p class="lead">İşlemi gözlemlenebilir iş öğelerine bölün. Her öğenin net bir bitiş anı olsun (ör. "cıvata sıkıldı").</p>
    <div class="card grid2">
      <label class="field">Etüt adı<input data-field="name" value="${esc(study.name)}" maxlength="80"></label>
      <label class="field">İşlem<input data-field="operation" value="${esc(study.operation)}" placeholder="ör. Vana montajı" maxlength="80"></label>
      <label class="field">İstasyon / hat<input data-field="station" value="${esc(study.station)}" placeholder="ör. Montaj hattı 2" maxlength="80"></label>
      <label class="field">Etüdü yapan<input data-field="analyst" value="${esc(study.analyst)}" maxlength="60"></label>
      <label class="field">Tolerans payı (%)<input data-field="allowance" inputmode="decimal" value="${esc(inVal(study.allowance))}"></label>
    </div>
    <h2>İş öğeleri</h2>
    <div class="card">
      <div class="el-row small muted" style="border:0;padding-top:0"><span></span><span>Öğe</span><span>Performans %</span><span>Tekrar/adet</span><span></span></div>
      ${study.elements.map((el, i) => `
        <div class="el-row">
          <span class="num">${i + 1}</span>
          <input aria-label="${i + 1}. öğe adı" data-el="${el.id}" data-field="name" value="${esc(el.name)}" maxlength="80">
          <input aria-label="${i + 1}. öğe performansı" data-el="${el.id}" data-field="rating" inputmode="decimal" value="${esc(inVal(el.rating))}">
          <input aria-label="${i + 1}. öğe tekrar sayısı" data-el="${el.id}" data-field="frequency" inputmode="decimal" value="${esc(inVal(el.frequency))}">
          <button class="icon-btn" data-action="del-el" data-id="${el.id}" aria-label="${i + 1}. öğeyi sil">×</button>
        </div>`).join('')}
      <div class="row" style="margin-top:12px"><button class="btn sm" data-action="add-el">+ Öğe ekle</button></div>
      <p class="muted small">Performans: operatör normal tempoda ise 100, daha hızlıysa 100'ün üstü (ör. 110), yavaşsa altı. Tekrar/adet: öğe her üründe bir kez yapılıyorsa 1, 10 üründe bir yapılıyorsa 0,1.</p>
    </div>
    <div class="row">
      <a class="btn primary" href="#/etut/${study.id}/kronometre">Kronometreyi aç ›</a>
      ${study.observations.length ? `<button class="btn danger" data-action="clear-obs">Okumaları sil (${study.observations.length})</button>` : ''}
      <button class="btn danger ghost" data-action="del-study">Etüdü sil</button>
    </div>`;
  app.dataset.study = study.id;
}

/* ---------- Kronometre ---------- */
function elapsedNow(timer) {
  if (timer.state === 'running') return Date.now() - timer.lastMark;
  if (timer.state === 'paused') return timer.pausedElapsed;
  return 0;
}

function renderTimer(study) {
  app.dataset.study = study.id;
  const t = study.timer || (study.timer = freshTimer());
  if (!study.elements.length) {
    app.innerHTML = `${studyTabs(study, 'kronometre')}<div class="card empty">Önce kurulum ekranında en az bir iş öğesi tanımlayın.</div>`;
    return;
  }
  if (t.idx >= study.elements.length) t.idx = 0;
  const el = study.elements[t.idx];
  const next = study.elements[(t.idx + 1) % study.elements.length];
  const recent = study.observations.slice(-6).reverse();
  const elName = (id) => study.elements.find((e) => e.id === id)?.name || '?';
  const label = t.state === 'idle' ? 'BAŞLAT' : t.state === 'paused' ? 'DEVAM ET' : 'ÖĞE BİTTİ';
  const sub = t.state === 'running' ? `Sıradaki: ${esc(next.name)}` : t.state === 'idle' ? 'İlk öğe başladığında dokunun' : 'Kronometre duraklatıldı';
  app.innerHTML = `
    ${studyTabs(study, 'kronometre')}
    <div class="timer">
      <div class="timer-head"><b>${esc(study.name)}</b><span class="muted small">Döngü ${t.cycle} · Öğe ${t.idx + 1}/${study.elements.length}</span></div>
      <div class="timer-face">
        <div class="now">Şu anki öğe</div>
        <div class="el-name">${esc(el.name)}</div>
        <div class="clock" id="clock">${C.clock(elapsedNow(t))}</div>
        <div class="cycle-clock">Döngü süresi <span id="cycle-clock">${C.clock(cycleElapsed(study))}</span></div>
        <div class="steps">${study.elements.map((_, i) => `<span class="${i < t.idx ? 'done' : i === t.idx ? 'cur' : ''}"></span>`).join('')}</div>
      </div>
      <button id="tap" class="tap ${t.state === 'idle' ? 'start' : t.state === 'paused' ? 'paused' : ''}">${label}<small>${sub}</small></button>
      <div class="timer-actions">
        <button class="btn" data-action="pause" ${t.state !== 'running' ? 'disabled' : ''}>Duraklat</button>
        <button class="btn" data-action="undo" ${study.observations.length ? '' : 'disabled'}>Geri al</button>
        <button class="btn dark" data-action="finish" ${study.observations.length ? '' : 'disabled'}>Bitir ›</button>
      </div>
      <div class="card log">
        <div class="row spread"><b style="font-family:inherit">Son okumalar</b><span class="muted small">${study.observations.length} okuma</span></div>
        ${recent.length ? `<ol>${recent.map((o) => `<li><span>D${o.cycle} · ${esc(elName(o.el))}</span><b>${C.fmt(o.ms / 1000)} sn</b></li>`).join('')}</ol>` : '<p class="muted small">Henüz okuma yok. Klavyede boşluk tuşu da çalışır.</p>'}
      </div>
    </div>`;
  if (t.state === 'running') {
    requestWake();
    const tick = () => {
      const clock = document.getElementById('clock');
      if (!clock) return;
      clock.textContent = C.clock(elapsedNow(t));
      document.getElementById('cycle-clock').textContent = C.clock(cycleElapsed(study));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
}

function cycleElapsed(study) {
  const t = study.timer;
  const done = study.observations.filter((o) => o.cycle === t.cycle).reduce((s, o) => s + o.ms, 0);
  return done + elapsedNow(t);
}

function timerPrimary(study) {
  const t = study.timer;
  const now = Date.now();
  if (t.state === 'idle') {
    Object.assign(t, { state: 'running', lastMark: now, pausedElapsed: 0 });
  } else if (t.state === 'paused') {
    Object.assign(t, { state: 'running', lastMark: now - t.pausedElapsed, pausedElapsed: 0 });
  } else {
    const ms = now - t.lastMark;
    if (ms < 200) return; // çift dokunma koruması
    study.observations.push({ id: uid(), cycle: t.cycle, el: study.elements[t.idx].id, ms });
    t.lastMark = now;
    t.idx += 1;
    if (t.idx >= study.elements.length) {
      t.idx = 0;
      t.cycle += 1;
      toast(`${t.cycle - 1}. döngü tamamlandı`);
    }
    if (navigator.vibrate) navigator.vibrate(25);
  }
  save();
  rerender();
}

function timerPause(study) {
  const t = study.timer;
  if (t.state !== 'running') return;
  Object.assign(t, { state: 'paused', pausedElapsed: Date.now() - t.lastMark });
  save();
}

function timerUndo(study) {
  const last = study.observations.pop();
  if (!last) return;
  const t = study.timer;
  // Yanlışlıkla basılan tur: süre, devam eden öğeye geri eklenir.
  if (t.state === 'running') t.lastMark -= last.ms;
  else t.pausedElapsed += last.ms;
  t.cycle = last.cycle;
  t.idx = Math.max(0, study.elements.findIndex((e) => e.id === last.el));
  if (t.state === 'idle') t.state = 'paused';
  save();
  toast('Son okuma geri alındı');
}

async function requestWake() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch { /* desteklenmiyor: önemli değil */ }
}
function releaseWake() {
  if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
}

/* ---------- Sonuçlar ---------- */
function renderResults(study) {
  app.dataset.study = study.id;
  const r = C.studyResults(study);
  if (!study.observations.length) {
    app.innerHTML = `${studyTabs(study, 'sonuc')}<div class="card empty">Henüz okuma yok. <a href="#/etut/${study.id}/kronometre">Kronometreyi açın</a>.</div>`;
    return;
  }
  const lacking = r.elements.filter((e) => e.required != null && e.required > e.n);
  const outliers = r.elements.reduce((s, e) => s + e.readings.filter((x) => x.outlier && !x.excluded).length, 0);
  app.innerHTML = `
    ${studyTabs(study, 'sonuc')}
    <h1>${esc(study.name)}</h1>
    <p class="lead">${esc([study.operation, study.station, study.analyst && 'Etüdü yapan: ' + study.analyst].filter(Boolean).join(' · '))}${study.operation || study.station || study.analyst ? ' · ' : ''}Tolerans %${C.fmt(num(study.allowance), 0)}</p>
    <div class="kpis">
      <div class="kpi accent"><span>Standart süre</span><b>${C.fmt(r.cycleStandard)} sn</b><span>adet başına</span></div>
      <div class="kpi"><span>Kapasite</span><b>${C.fmt(r.unitsPerHour, 1)}</b><span>adet / saat</span></div>
      <div class="kpi"><span>Normal süre</span><b>${C.fmt(r.cycleNormal)} sn</b><span>performans düzeltmeli</span></div>
      <div class="kpi"><span>Gözlenen süre</span><b>${C.fmt(r.cycleObserved)} sn</b><span>${r.cycles} tam döngü</span></div>
    </div>
    ${lacking.length
      ? `<p class="note">Güvenilirlik için daha fazla gözlem gerekli (%95 güven, ±%5 hata): ${lacking.map((e) => `<b>${esc(e.name)}</b> ${e.n}/${e.required}`).join(', ')}. En az <b>${r.maxRequired}</b> döngüye tamamlayın.</p>`
      : '<p class="note ok">Gözlem sayısı yeterli: tüm öğeler %95 güven, ±%5 hata koşulunu sağlıyor.</p>'}
    ${outliers ? `<p class="note">${outliers} okuma ortalamadan 2 standart sapmadan fazla uzak (turuncu). Olağan dışı bir duruma aitse (ör. alet düştü) dokunarak hesaptan çıkarın.</p>` : ''}
    <div class="card table-wrap">
      <table>
        <thead><tr><th>Öğe</th><th>n</th><th>Ort. sn</th><th>Std. sapma</th><th>Perf.</th><th>Normal</th><th>Standart</th><th>Gerekli n</th></tr></thead>
        <tbody>${r.elements.map((e) => `
          <tr><td>${esc(e.name)}${num(e.frequency, 1) !== 1 ? ` <span class="muted small">×${C.fmt(num(e.frequency, 1), 2)}</span>` : ''}</td><td>${e.n}</td><td>${C.fmt(e.mean)}</td><td>${C.fmt(e.sd)}</td><td>%${C.fmt(num(e.rating, 100), 0)}</td><td>${C.fmt(e.normal)}</td><td><b>${C.fmt(e.standard)}</b></td><td>${e.required == null ? '–' : e.required > e.n ? `<span class="pill warn">${e.required}</span>` : `<span class="pill">${e.required}</span>`}</td></tr>`).join('')}
        </tbody>
        <tfoot><tr><td>Döngü (adet başına)</td><td></td><td>${C.fmt(r.cycleObserved)}</td><td></td><td></td><td>${C.fmt(r.cycleNormal)}</td><td>${C.fmt(r.cycleStandard)}</td><td></td></tr></tfoot>
      </table>
    </div>
    <h2>Okumalar</h2>
    <p class="muted small no-print" style="margin-top:-4px">Bir okumaya dokunarak hesaptan çıkarın veya geri ekleyin.</p>
    ${r.elements.map((e) => `
      <div class="card el-card">
        <div class="row spread"><h3>${esc(e.name)}</h3><span class="muted small">ort. ${C.fmt(e.mean)} sn · min ${C.fmt(e.min)} · maks ${C.fmt(e.max)}</span></div>
        <div class="chips">${e.readings.map((x) => `<button class="chip ${x.outlier ? 'outlier' : ''} ${x.excluded ? 'excluded' : ''}" data-action="toggle-obs" data-id="${x.id}" title="Döngü ${x.cycle}">${C.fmt(x.sec, 1)}</button>`).join('')}</div>
      </div>`).join('')}
    <div class="row no-print" style="margin-top:14px">
      <button class="btn primary" data-action="csv">Excel'e aktar</button>
      <button class="btn" data-action="print">Yazdır / PDF</button>
      <button class="btn" data-action="to-line">Hat dengelemeye aktar ›</button>
    </div>
    <p class="muted small">Standart süre = ortalama × performans × (1 + tolerans). Gerekli gözlem: n' = (40·√(nΣx² − (Σx)²) / Σx)².</p>`;
}

function exportCsv(study) {
  const r = C.studyResults(study);
  const rows = [
    ['Etüt', study.name], ['İşlem', study.operation], ['İstasyon', study.station], ['Etüdü yapan', study.analyst],
    ['Tolerans (%)', num(study.allowance)], ['Tarih', new Date().toLocaleString('tr-TR')], [],
    ['Öğe', 'Gözlem (n)', 'Ortalama (sn)', 'Std. sapma', 'Min', 'Maks', 'Performans (%)', 'Tekrar/adet', 'Normal (sn)', 'Standart (sn)', 'Adet başına (sn)', 'Gerekli n'],
    ...r.elements.map((e) => [e.name, e.n, e.mean, e.sd, e.min, e.max, num(e.rating, 100), num(e.frequency, 1), e.normal, e.standard, e.perUnit, e.required ?? '']),
    ['Toplam', '', r.cycleObserved, '', '', '', '', '', r.cycleNormal, '', r.cycleStandard, ''],
    ['Kapasite (adet/saat)', r.unitsPerHour], [],
    ['Okumalar (sn) — * hesaptan çıkarılmış'],
    ['Döngü', ...study.elements.map((e) => e.name)],
  ];
  const cycles = [...new Set(study.observations.map((o) => o.cycle))].sort((a, b) => a - b);
  for (const cycle of cycles) {
    rows.push([cycle, ...study.elements.map((e) => {
      const o = study.observations.find((x) => x.cycle === cycle && x.el === e.id);
      return o ? (o.excluded ? `${C.fmt(o.ms / 1000, 3)}*` : o.ms / 1000) : '';
    })]);
  }
  download(`${slug(study.name)}.csv`, C.toCsv(rows), 'text/csv;charset=utf-8');
  toast('Excel dosyası indirildi');
}

function sendToLine(study) {
  const r = C.studyResults(study);
  const tasks = r.elements.map((e) => ({ id: uid(), name: e.name, sec: Math.round(e.perUnit * 100) / 100, station: 1 }));
  const takt = C.taktTime(num(db.line.availableMin), num(db.line.demand));
  db.line.tasks = C.autoAssign(tasks, takt);
  save();
  location.hash = '#/hat';
  toast(`${tasks.length} öğe aktarıldı ve istasyonlara dağıtıldı`);
}

/* ---------- Hat dengeleme ---------- */
function renderLine() {
  const line = db.line;
  app.innerHTML = `
    <h1>Hat dengeleme</h1>
    <p class="lead">Talebi karşılamak için kaç istasyon gerekir, darboğaz nerede? Görev sürelerini girin ya da bir etütten aktarın.</p>
    <div class="card grid2">
      <label class="field">Vardiya net çalışma süresi (dk)<input data-line="availableMin" inputmode="decimal" value="${esc(inVal(line.availableMin))}"></label>
      <label class="field">Vardiya talebi (adet)<input data-line="demand" inputmode="decimal" value="${esc(inVal(line.demand))}"></label>
    </div>
    <div id="line-results"></div>
    <h2>Görevler</h2>
    <div class="card">
      <div class="task-row small muted" style="border:0;padding-top:0"><span>Görev (sıra = öncelik)</span><span>Süre (sn)</span><span>İstasyon</span><span></span></div>
      ${line.tasks.map((task, i) => `
        <div class="task-row">
          <input aria-label="${i + 1}. görev adı" data-task="${task.id}" data-field="name" value="${esc(task.name)}" maxlength="80">
          <input aria-label="${i + 1}. görev süresi" data-task="${task.id}" data-field="sec" inputmode="decimal" value="${esc(inVal(task.sec))}">
          <input aria-label="${i + 1}. görev istasyonu" data-task="${task.id}" data-field="station" inputmode="numeric" value="${esc(task.station)}">
          <button class="icon-btn" data-action="del-task" data-id="${task.id}" aria-label="${i + 1}. görevi sil">×</button>
        </div>`).join('') || '<p class="muted">Henüz görev yok.</p>'}
      <div class="row" style="margin-top:12px">
        <button class="btn sm" data-action="add-task">+ Görev ekle</button>
        <button class="btn sm primary" data-action="auto-assign" ${line.tasks.length ? '' : 'disabled'}>Otomatik dağıt</button>
        ${line.tasks.length ? '<button class="btn sm danger ghost" data-action="clear-line">Temizle</button>' : ''}
      </div>
    </div>
    ${db.studies.length ? `
      <div class="card row">
        <label class="field" style="flex:1;min-width:200px">Etütten aktar
          <select id="import-study">${db.studies.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select>
        </label>
        <button class="btn" data-action="import-study" style="align-self:end">Aktar</button>
      </div>` : ''}
    <p class="muted small">Otomatik dağıtım görev sırasını korur ve bir istasyonun yükü takt süresini aşacaksa sonraki istasyona geçer. Hat verimliliği = Σ görev süresi / (istasyon sayısı × çevrim süresi).</p>`;
  renderLineResults();
}

function renderLineResults() {
  const box = document.getElementById('line-results');
  if (!box) return;
  const line = db.line;
  const r = C.lineBalance(line.tasks.map((t) => ({ ...t, sec: num(t.sec), station: num(t.station, 1) })), {
    availableMin: num(line.availableMin), demand: num(line.demand),
  });
  if (!line.tasks.length) {
    box.innerHTML = `<div class="kpis"><div class="kpi accent"><span>Takt süresi</span><b>${C.fmt(r.takt)} sn</b><span>talebi karşılamak için</span></div></div>`;
    return;
  }
  const verdict = r.meetsDemand == null ? ''
    : r.meetsDemand
      ? `<p class="note ok">Hat talebi karşılıyor: darboğaz (${r.bottleneck}. istasyon) ${C.fmt(r.cycle)} sn ≤ takt ${C.fmt(r.takt)} sn. Teorik en az ${r.minStations} istasyon, şu an ${r.count}.${r.minStations < r.count ? ' Görev sırası izin veriyorsa görevleri yeniden gruplayarak (ya da en uzun görevi bölerek) bir istasyon kazanabilirsiniz.' : ''}</p>`
      : `<p class="note">Talep karşılanamıyor: ${r.overTakt.join(', ')}. istasyon takt süresini (${C.fmt(r.takt)} sn) aşıyor. Vardiyada ${r.outputPerShift} adet çıkar, talep ${num(line.demand)}. Görevleri yeniden dağıtın ya da darboğazı iyileştirin.</p>`;
  box.innerHTML = `
    <div class="kpis">
      <div class="kpi accent"><span>Takt süresi</span><b>${C.fmt(r.takt)} sn</b><span>talebi karşılamak için</span></div>
      <div class="kpi"><span>Çevrim (darboğaz)</span><b>${C.fmt(r.cycle)} sn</b><span>${r.bottleneck}. istasyon</span></div>
      <div class="kpi"><span>Hat verimliliği</span><b>${C.pct(r.efficiency)}</b><span>denge kaybı ${C.pct(r.balanceDelay)}</span></div>
      <div class="kpi"><span>İstasyon</span><b>${r.count}</b><span>teorik en az ${r.minStations ?? '–'}</span></div>
      <div class="kpi"><span>Vardiya çıktısı</span><b>${r.outputPerShift}</b><span>adet</span></div>
    </div>
    ${verdict}
    <div class="card">${chart(r)}</div>`;
}

function chart(r) {
  const W = 360;
  const H = 240;
  const pad = { l: 34, r: 8, t: 22, b: 30 };
  const rawMax = Math.max(r.cycle, r.takt || 0) * 1.1 || 1;
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000].find((v) => v * 4 >= rawMax) || Math.ceil(rawMax / 4);
  const ticks = Math.ceil(rawMax / step);
  const maxY = step * ticks;
  const n = r.stations.length;
  const slot = (W - pad.l - pad.r) / n;
  const bw = Math.min(70, slot * 0.6);
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / maxY);
  const shades = ['#2fbf85', '#25a571', '#5fd3a3', '#1f9e6b'];
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="İstasyon yükleri ve takt süresi">`;
  for (let i = 0; i <= ticks; i += 1) {
    const v = step * i;
    svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="#e3e8ef"/><text x="${pad.l - 6}" y="${y(v) + 4}" font-size="10" text-anchor="end" fill="#5d6b7c">${C.fmt(v, 0)}</text>`;
  }
  r.stations.forEach((s, i) => {
    const x = pad.l + slot * i + (slot - bw) / 2;
    let acc = 0;
    const over = r.takt > 0 && s.load > r.takt + 1e-9;
    s.tasks.forEach((task, j) => {
      const sec = num(task.sec);
      const top = y(acc + sec);
      const h = y(acc) - top;
      svg += `<rect x="${x}" y="${top}" width="${bw}" height="${Math.max(0, h - 1)}" rx="3" fill="${over ? (j % 2 ? '#c94441' : '#e0524f') : shades[j % shades.length]}"><title>${esc(task.name)}: ${C.fmt(sec)} sn</title></rect>`;
      acc += sec;
    });
    svg += `<text x="${x + bw / 2}" y="${y(s.load) - 5}" font-size="11" font-weight="700" text-anchor="middle" fill="#16212e">${C.fmt(s.load, 1)}</text>`;
    svg += `<text x="${x + bw / 2}" y="${H - pad.b + 17}" font-size="11" text-anchor="middle" fill="#5d6b7c">İst. ${s.no}${s.no === r.bottleneck ? ' ★' : ''}</text>`;
  });
  if (r.takt > 0) {
    svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(r.takt)}" y2="${y(r.takt)}" stroke="#0f2238" stroke-width="2" stroke-dasharray="6 5"/>`;
    svg += `<text x="${W - pad.r}" y="${y(r.takt) - 5}" font-size="10.5" font-weight="700" text-anchor="end" fill="#0f2238">Takt ${C.fmt(r.takt, 1)} sn</text>`;
  }
  svg += `<text x="4" y="12" font-size="10" fill="#5d6b7c">sn</text></svg>`;
  return svg;
}

/* ---------- Hakkında ---------- */
function renderAbout() {
  app.innerHTML = `
    <h1>Etüt nasıl kullanılır?</h1>
    <div class="card">
      <ol>
        <li><b>Kurulum:</b> İşlemi iş öğelerine bölün; operatörün temposuna göre performans puanı (normal = 100) ve tolerans payı girin.</li>
        <li><b>Kronometre:</b> Telefonu elinize alın. İlk öğe başlarken <b>BAŞLAT</b>'a, her öğe bittiğinde dev yeşil düğmeye dokunun. Son öğeden sonra döngü kendiliğinden yeniden başlar (sürekli okuma yöntemi). Yanlış dokunursanız <b>Geri al</b>.</li>
        <li><b>Sonuç:</b> Standart süre, saatlik kapasite ve "kaç gözlem daha gerekli?" anında hesaplanır. Aykırı okumaları dokunarak çıkarın, Excel'e aktarın veya PDF yazdırın.</li>
        <li><b>Hat dengeleme:</b> Standart süreleri hatta aktarın, vardiya süresi ve talebi girin; takt süresi, darboğaz istasyon ve hat verimliliği grafikle görünür.</li>
      </ol>
    </div>
    <h2>Formüller</h2>
    <div class="card small">
      <p><b>Normal süre</b> = ortalama gözlenen süre × performans / 100</p>
      <p><b>Standart süre</b> = normal süre × (1 + tolerans / 100) × tekrar/adet</p>
      <p><b>Gerekli gözlem</b> (%95 güven, ±%5 hata): n' = (40 · √(nΣx² − (Σx)²) / Σx)²</p>
      <p><b>Takt süresi</b> = net çalışma süresi / talep</p>
      <p><b>Hat verimliliği</b> = Σ görev süresi / (istasyon sayısı × çevrim süresi)</p>
    </div>
    <h2>Gizlilik</h2>
    <div class="card small">Etüt bir sunucuya bağlanmaz. Veriler yalnızca bu cihazın tarayıcısında saklanır. Uygulama bir kez açıldıktan sonra internet olmadan da çalışır; ana ekrana ekleyip uygulama gibi kullanabilirsiniz.</div>
    <p class="footer">Servet Karaca tarafından, Claude Code ile yapay zekâ destekli olarak geliştirildi · <a href="${REPO_URL}" target="_blank" rel="noopener">Kaynak kod</a></p>`;
}

/* ---------- Olaylar ---------- */
const actions = {
  async install() {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => null);
    installPrompt = null;
    rerender();
  },
  'new-study'() {
    const study = newStudy();
    db.studies.push(study);
    save();
    location.hash = `#/etut/${study.id}`;
  },
  demo() {
    const study = demoStudy();
    db.studies.push(study);
    save();
    location.hash = `#/etut/${study.id}/sonuc`;
    toast('Örnek etüt yüklendi: 12 döngü, 6 öğe');
  },
  backup() {
    download(`etut-yedek-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(db, null, 2), 'application/json');
  },
  'add-el'(study) {
    study.elements.push({ id: uid(), name: `Öğe ${study.elements.length + 1}`, rating: 100, frequency: 1 });
    save();
    rerender();
    const inputs = app.querySelectorAll('input[data-el][data-field="name"]');
    inputs[inputs.length - 1]?.select();
  },
  'del-el'(study, btn) {
    const id = btn.dataset.id;
    const count = study.observations.filter((o) => o.el === id).length;
    if (study.elements.length <= 1) { toast('En az bir öğe olmalı'); return; }
    if (count && !confirm(`Bu öğenin ${count} okuması da silinecek. Emin misiniz?`)) return;
    study.elements = study.elements.filter((e) => e.id !== id);
    study.observations = study.observations.filter((o) => o.el !== id);
    if (study.timer.idx >= study.elements.length) study.timer.idx = 0;
    save();
    rerender();
  },
  'clear-obs'(study) {
    if (!confirm(`${study.observations.length} okuma silinecek. Bu geri alınamaz. Emin misiniz?`)) return;
    study.observations = [];
    study.timer = freshTimer();
    save();
    rerender();
    toast('Okumalar silindi');
  },
  'del-study'(study) {
    if (!confirm(`"${study.name}" etüdü ve tüm okumaları silinecek. Bu geri alınamaz. Emin misiniz?`)) return;
    db.studies = db.studies.filter((s) => s.id !== study.id);
    save();
    location.hash = '#/';
    toast('Etüt silindi');
  },
  pause(study) { timerPause(study); rerender(); },
  undo(study) { timerUndo(study); rerender(); },
  finish(study) {
    timerPause(study);
    location.hash = `#/etut/${study.id}/sonuc`;
  },
  'toggle-obs'(study, btn) {
    const o = study.observations.find((x) => x.id === btn.dataset.id);
    if (!o) return;
    o.excluded = !o.excluded;
    save();
    rerender();
  },
  csv(study) { exportCsv(study); },
  print() { window.print(); },
  'to-line'(study) { sendToLine(study); },
  'add-task'() {
    const tasks = db.line.tasks;
    const station = tasks.length ? num(tasks[tasks.length - 1].station, 1) : 1;
    tasks.push({ id: uid(), name: `Görev ${tasks.length + 1}`, sec: 10, station });
    save();
    rerender();
  },
  'del-task'(_, btn) {
    db.line.tasks = db.line.tasks.filter((t) => t.id !== btn.dataset.id);
    save();
    rerender();
  },
  'auto-assign'() {
    const takt = C.taktTime(num(db.line.availableMin), num(db.line.demand));
    if (!takt) { toast('Önce vardiya süresi ve talebi girin'); return; }
    db.line.tasks = C.autoAssign(db.line.tasks.map((t) => ({ ...t, sec: num(t.sec) })), takt);
    save();
    rerender();
    toast('Görevler takt süresine göre dağıtıldı');
  },
  'clear-line'() {
    if (!confirm('Tüm görevler silinecek. Emin misiniz?')) return;
    db.line.tasks = [];
    save();
    rerender();
  },
  'import-study'() {
    const study = findStudy(document.getElementById('import-study').value);
    if (!study) return;
    if (!study.observations.length) { toast('Bu etütte henüz okuma yok'); return; }
    sendToLine(study);
    rerender();
  },
};

app.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-action]');
  if (!btn || btn.disabled) return;
  const study = findStudy(app.dataset.study);
  actions[btn.dataset.action]?.(study, btn, event);
});

// Kronometre düğmesi: dokunma anını kaçırmamak için pointerdown kullanılır.
app.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('#tap')) return;
  event.preventDefault();
  const study = findStudy(app.dataset.study);
  if (study) timerPrimary(study);
});
document.addEventListener('keydown', (event) => {
  if (!document.getElementById('tap')) return;
  if (event.code !== 'Space' && event.code !== 'Enter') return;
  if (event.target.matches('input, select, textarea')) return;
  if (event.target.closest('[data-action]')) return; // odaklı başka bir düğme kendi işini yapsın
  event.preventDefault();
  const study = findStudy(app.dataset.study);
  if (study && !event.repeat) timerPrimary(study);
});

app.addEventListener('input', (event) => {
  const input = event.target;
  if (input.dataset.line) {
    db.line[input.dataset.line] = input.value;
    save();
    renderLineResults();
    return;
  }
  if (input.dataset.task) {
    const task = db.line.tasks.find((t) => t.id === input.dataset.task);
    if (task) task[input.dataset.field] = input.dataset.field === 'name' ? input.value : input.value;
    save();
    renderLineResults();
    return;
  }
  const study = findStudy(app.dataset.study);
  if (!study || !input.dataset.field) return;
  const target = input.dataset.el ? study.elements.find((e) => e.id === input.dataset.el) : study;
  if (target) {
    target[input.dataset.field] = input.value;
    save();
  }
});

app.addEventListener('change', async (event) => {
  const input = event.target;
  if (input.dataset.actionChange !== 'restore' || !input.files?.[0]) return;
  try {
    const data = JSON.parse(await input.files[0].text());
    if (!Array.isArray(data.studies)) throw new Error('format');
    const known = new Set(db.studies.map((s) => s.id));
    const added = data.studies.filter((s) => !known.has(s.id));
    db.studies.push(...added);
    if (data.line?.tasks?.length && !db.line.tasks.length) db.line = { ...defaultLine(), ...data.line };
    save();
    rerender();
    toast(`${added.length} etüt yüklendi`);
  } catch {
    toast('Yedek dosyası okunamadı');
  }
});

// Kronometre arka planda çalışırken ekran geri gelince güncelle
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && document.getElementById('tap')) rerender();
});

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
