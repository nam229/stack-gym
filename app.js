import { decide, plan, warmup, historyOf, cleanExercise, cleanState, schedule, cardioPlan, cleanCardio, forecast, expected, planned, dateKey, WEEK, DAY_MS } from './logic.js';
import { defaultDays } from './program.js';
import { baseId, mediaOf } from './media.js';

const VERSION = 11; // то же число, что в sw.js

const KEY = 'stack-gym:v1';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmt = n => n == null ? '—' : String(n).replace('.', ',');
const day = t => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
const parse = v => { const n = Number(String(v).replace(',', '.')); return n > 0 ? Math.min(1000, Math.round(n * 100) / 100) : null; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

let state = load(), tab = 'train', result = null, chosen = null, timer = null, armed = null, open = new Set(), audio;

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const s = JSON.parse(raw), c = cleanState(s); c.draft = s.draft || null;
      // Старая программа на 2 дня, по которой ещё не занимались, меняется сама
      if (!c.log.length && !c.draft && c.days.map(d => d.id).join() === 'a,b') useDefault(c);
      return c; }
  } catch (e) {
    const raw = localStorage.getItem(KEY);
    if (raw) localStorage.setItem(KEY + ':broken', raw);
  }
  return { v: 1, pv: 6, auto: true, cardio: cleanCardio(), saved: 0, goals: {}, marks: {}, week: WEEK.slice(), days: defaultDays(), log: [], next: 0, draft: null };
}
function useDefault(s) {
  const old = new Map(s.days.flatMap(d => d.ex).map(e => [e.id, e]));
  s.days = defaultDays();
  s.days.flatMap(d => d.ex).forEach(e => { const o = old.get(e.id); if (o) { e.weight = o.weight; e.stop = o.stop; } });
  s.next = 0;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { toast('Не удалось сохранить. Скачай копию в разделе «Программа»'); }
}
let toastId;
function toast(t) { $('#toast').textContent = t; clearTimeout(toastId); toastId = setTimeout(() => $('#toast').textContent = '', 3500); }

const findEx = id => state.days.flatMap(d => d.ex).find(e => e.id === id);
const draftDay = () => state.days.find(d => d.id === state.draft?.day);

function start() {
  const d = state.days[state.next];
  if (!d.ex.length) return toast('В этом дне нет упражнений');
  state.draft = { day: d.id, date: Date.now(), items: d.ex.map(ex => {
    const p = plan(ex, historyOf(state.log, ex.id));
    return { id: ex.id, weight: p.weight, reps: p.reps, done: p.reps.map(() => false), feel: 'ok', note: p.note };
  }) };
  result = null;
}

function finish() {
  const d = draftDay(), items = [], out = [];
  for (const it of state.draft.items) {
    const ex = findEx(it.id);
    if (!ex) continue;
    const reps = it.reps.map((r, i) => it.done[i] ? r : null);
    if (!reps.some(r => r != null)) continue;
    const item = { id: ex.id, name: ex.name, weight: it.weight, reps, feel: it.feel };
    const r = decide(ex, item, historyOf(state.log, ex.id), state.auto);
    out.push({ name: ex.name, from: it.weight, ...r });
    ex.weight = r.weight; ex.stop = !!r.stop;
    items.push(item);
  }
  if (!items.length) return toast('Отметь хотя бы один подход');
  state.log.push({ date: state.draft.date, day: d.id, dayName: d.name, items });
  state.next = (state.days.indexOf(d) + 1) % state.days.length;
  state.draft = null; result = out; stopTimer();
}

/* Свои фото тренажёров лежат в IndexedDB этого браузера */
const photos = new Map();
let photoFor = null;
const db = new Promise((ok, no) => {
  const q = indexedDB.open('stack-gym', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('photos');
  q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
});
const store = (mode, fn) => db.then(d => new Promise((ok, no) => {
  const t = d.transaction('photos', mode), q = fn(t.objectStore('photos'));
  t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error);
}));
function setPhoto(id, blob) {
  if (photos.has(id)) URL.revokeObjectURL(photos.get(id));
  blob ? photos.set(id, URL.createObjectURL(blob)) : photos.delete(id);
}
async function loadPhotos() {
  const keys = await store('readonly', s => s.getAllKeys()), vals = await store('readonly', s => s.getAll());
  keys.forEach((k, i) => setPhoto(k, vals[i]));
  if (keys.length) render();
}
// Уменьшаем и пересохраняем: так из файла пропадают геометка и прочие метаданные
async function shrink(file) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('photo')), 'image/jpeg', 0.82));
}

function guide(ex) {
  const m = mediaOf(ex.id), own = photos.get(baseId(ex.id)), p = m.photo;
  return `<div class="guide">${own ? `<img src="${own}" alt="Твоё фото: ${esc(ex.name)}">`
    : p ? `<figure><img src="${p.src}" alt="${esc(ex.name)}" loading="lazy"><figcaption>Пример, в твоём зале тренажёр может отличаться. Фото: <a href="${p.page}" target="_blank" rel="noopener noreferrer">${esc(p.author)}</a>, <a href="${p.licUrl}" target="_blank" rel="noopener noreferrer">${p.lic}</a>, уменьшено</figcaption></figure>`
    : '<p class="soft">Фото пока нет. Сними тренажёр в своём зале.</p>'}
    ${m.yt ? `<p class="soft">Видео: ${esc(m.by)}</p>` : ''}${ex.note ? `<p>${esc(ex.note)}</p>` : ''}${m.tip ? `<p class="soft">${esc(m.tip)}</p>` : ''}
    <div class="row"><button data-act="photo" data-v="${esc(baseId(ex.id))}">${own ? 'Заменить фото' : 'Добавить своё фото'}</button>
    ${own ? `<button class="bad" data-act="delPhoto" data-v="${esc(baseId(ex.id))}">Убрать фото</button>` : ''}</div></div>`;
}
// Видно сразу, без раскрытия карточки
const thumb = ex => { const src = photos.get(baseId(ex.id)) ?? mediaOf(ex.id).photo?.src; return src ? `<img class="thumb" src="${src}" alt="">` : ''; };
function video(ex) {
  const m = mediaOf(ex.id), url = m.yt ? `https://www.youtube.com/watch?v=${m.yt}` : 'https://www.youtube.com/results?search_query=' + encodeURIComponent(ex.name + ' техника');
  return `<a class="play" href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="${m.yt ? `Видео: ${esc(ex.name)}, ${esc(m.by)}` : `Найти видео: ${esc(ex.name)}`}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg></a>`;
}
const fold = (key, head, body) => `<details data-id="${esc(key)}" ${open.has(key) ? 'open' : ''}><summary>${head}</summary>${body}</details>`;

const toggle = (act, on, text) => `<button class="switch" role="switch" data-act="${act}" aria-checked="${on}"><span>${text}</span><i aria-hidden="true"></i></button>`;
const autoToggle = () => toggle('auto', state.auto, 'Автоувеличение веса');
const CARDIO = 'Спокойная ходьба по ровному, в темпе, при котором можешь говорить. Без бега, наклона и степпера. Только если врач разрешил нагрузку на ноги.';
// Вырос ли вес хоть в одном упражнении по сравнению с прошлым разом
const grew = i => state.log[i].items.some(x => { const b = historyOf(state.log.slice(0, i), x.id).at(-1); return b?.weight > 0 && x.weight > b.weight; });

/* Календарь */
let monthShift = 0, picked = null;
const letter = (d, i) => d.name.match(/^День\s+(\S)/i)?.[1] ?? String(i + 1);
function calendar() {
  const now = new Date(), first = new Date(now.getFullYear(), now.getMonth() + monthShift, 1), last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  const plan = schedule(state, last, now), fc = forecast(state, plan, now), cardio = cardioPlan(state.cardio, plan, last, now), today = dateKey(now), cells = Array((first.getDay() + 6) % 7).fill('<span></span>');
  for (let n = 1; n <= last.getDate(); n++) {
    const d = new Date(first.getFullYear(), first.getMonth(), n), k = dateKey(d), p = plan.get(k);
    const run = !p && cardio.has(k), ran = run && cardio.get(k), up = p && (p.done ? grew(p.log) : fc.get(k)?.some(x => x.up));
    const idx = p?.done ? state.days.findIndex(x => x.id === state.log[p.log].day) : p?.day;
    const mark = !p ? run ? 'К' : '' : idx >= 0 ? letter(state.days[idx], idx) : '✓';
    const label = `${d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}${p ? `, ${p.done ? 'сделано: ' + state.log[p.log].dayName : 'план: ' + state.days[p.day].name}${up ? ', вес больше' : ''}` : run ? `, кардио${ran ? ' сделано' : ''}` : ', отдых'}`;
    cells.push(`<button class="day ${p ? p.done ? 'was' : 'plan' : run ? ran ? 'ran' : 'run' : ''}" data-act="calDay" data-v="${k}" aria-pressed="${picked === k}" ${k === today ? 'aria-current="date"' : ''} aria-label="${esc(label)}">${n}<i>${esc(mark)}${up ? '↑' : ''}</i></button>`);
  }
  let info = '<p class="soft">Жёлтый: силовая, синий: кардио. Рамка: план, заливка: сделано. ↑ вес больше, чем в прошлый раз. Нажми на день.</p>';
  if (picked?.startsWith(dateKey(first).slice(0, 7))) {
    const p = plan.get(picked), s = p?.done && state.log[p.log], [y, m, n] = picked.split('-').map(Number);
    const title = new Date(y, m - 1, n).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
    info = `<div class="info" role="status"><b>${esc(title)}</b>${s ? `<p>${esc(s.dayName)}, сделано</p><p class="soft">${s.items.map(i => `${esc(i.name)}: ${fmt(i.weight)} кг, ${i.reps.map(r => r ?? '—').join(' / ')}`).join('<br>')}</p>`
      : p ? `<p>${esc(state.days[p.day].name)}</p>${fc.has(picked) ? `<p class="soft">${fc.get(picked).map(e => `${esc(e.name)}: ${e.stop ? 'пропустить, была боль' : e.weight ? `${fmt(e.weight)} кг × ${e.reps.join(' / ')}${e.up ? ' ↑' : ''}` : 'вес подберём'}`).join('<br>')}</p><p class="soft">Это прогноз. После каждой тренировки он пересчитывается.</p>`
        : `<p class="soft">${state.days[p.day].ex.map(e => esc(e.name)).join('<br>')}</p><p class="soft">Веса считаем только на 8 недель вперёд.</p>`}`
      : cardio.has(picked) ? `<p>Кардио${cardio.get(picked) ? ', сделано' : `, ${state.cardio.min} минут`}</p><p class="soft">${CARDIO}</p>` : '<p>Отдых</p>'}</div>`;
  }
  return `<section class="card"><div class="month"><button data-act="cal" data-v="-1" aria-label="Прошлый месяц">‹</button><h2>${esc(first.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }))}</h2><button data-act="cal" data-v="1" aria-label="Следующий месяц">›</button></div>
    <div class="cal">${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(x => `<span class="wd">${x}</span>`).join('')}${cells.join('')}</div>${info}${autoToggle()}</section>`;
}

function cardioToday() {
  const now = new Date(), k = dateKey(now), c = cardioPlan(state.cardio, schedule(state, now, now), now, now);
  if (!c.has(k)) return '';
  return `<section class="card"><h2>Сегодня кардио, ${state.cardio.min} минут</h2><p class="soft">${CARDIO}</p>
    <button data-act="cardioDone" data-v="${k}" aria-pressed="${c.get(k)}">${c.get(k) ? '✓ Сделано' : 'Отметить сделанным'}</button></section>`;
}

/* Экраны */
function trainView() {
  if (result) return `<h1>Готово</h1><p class="soft">Вот что будет в следующий раз.</p>${result.map(r => `
    <section class="card ${r.stop ? 'alert' : ''}"><h2>${esc(r.name)}</h2>
    <p><b>${r.dir > 0 ? '↑' : r.dir < 0 ? '↓' : '='} ${fmt(r.weight)} кг</b>${r.dir ? ` <span class="soft">было ${fmt(r.from)}</span>` : ''}</p>
    <p class="soft">${esc(r.why)}</p></section>`).join('')}<button class="main" data-act="closeResult">Понятно</button>`;
  if (!state.draft) {
    const d = state.days[state.next], last = state.log.at(-1);
    const before = state.log.at(-2), third = state.log.at(-3), now = Date.now(), usual = state.week.includes(new Date().getDay());
    const early = last && (now - last.date < 0.6 * DAY_MS || (!usual && before && now - before.date < 2.6 * DAY_MS) || (third && now - third.date < 3.6 * DAY_MS));
    const sets = d.ex.reduce((a, e) => a + e.sets, 0), mins = Math.round((sets * 45 + d.ex.reduce((a, e) => a + e.sets * e.rest, 0) + 480) / 300) * 5;
    const [title, part] = d.name.split(/:\s*/);
    return `<header class="top"><span class="soft">${esc(cap(new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })))}</span></header>
    ${weekStrip()}
    <section class="card hero"><h1>${esc(part ? cap(part) : title)}</h1><p class="soft">${part ? esc(title) + ' · ' : ''}${sets} ${plural(sets, 'подход', 'подхода', 'подходов')} · около ${mins} минут</p>
      <div class="seg" role="group" aria-label="Выбор дня">${state.days.map((x, i) => `<button data-act="pick" data-v="${i}" aria-pressed="${i === state.next}" aria-label="${esc(x.name)}">${esc(letter(x, i))}</button>`).join('')}</div>
      ${early ? '<p class="alert">Ты уже занимался в последние дни. Сегодня лучше отдохнуть.</p>' : ''}
      <button class="main" data-act="start">Начать тренировку</button></section>
    ${cardioToday()}
    <section class="card list">${d.ex.map(e => `<div class="item">${exHead('home:' + e.id, e, `${e.sets} × ${e.min}–${e.max}${e.weight ? ` · ${fmt(e.weight)} кг` : ''}`)}</div>`).join('') || '<p>Добавь упражнения в разделе «Программа».</p>'}</section>
    ${calendar()}`;
  }
  const all = state.draft.items.flatMap(i => i.done), ready = all.filter(Boolean).length;
  return `<div class="bar" role="progressbar" aria-label="Сделано подходов" aria-valuenow="${ready}" aria-valuemax="${all.length}"><b>${ready} из ${all.length}</b><progress value="${ready}" max="${all.length}"></progress></div>
    <h1>${esc(draftDay()?.name)}</h1>
    ${state.draft.items.map(exerciseCard).join('')}
    <button class="main" data-act="finish">Закончить тренировку</button>
    <p class="center"><button class="bad plain" data-act="cancel">${armed === 'cancel' ? 'Точно отменить?' : 'Отменить без записи'}</button></p>`;
}

const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c;

// Текущая неделя одной строкой
function weekStrip() {
  const now = new Date(), mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay() + 6) % 7), end = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  const plan = schedule(state, end, now), cardio = cardioPlan(state.cardio, plan, end, now);
  return `<div class="strip" aria-label="Эта неделя">${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map((w, i) => {
    const d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i), k = dateKey(d), p = plan.get(k), run = !p && cardio.has(k);
    const idx = p?.done ? state.days.findIndex(x => x.id === state.log[p.log].day) : p?.day;
    const cls = p ? p.done ? 'was' : 'plan' : run ? cardio.get(k) ? 'ran' : 'run' : '', mark = p ? idx >= 0 ? letter(state.days[idx], idx) : '✓' : run ? 'К' : '·';
    return `<span class="${k === dateKey(now) ? 'now' : ''}"><small>${w}</small><i class="${cls}">${esc(mark)}</i></span>`;
  }).join('')}</div>`;
}

// Строка упражнения: фото, название, видео. Нажатие раскрывает подробности
const exHead = (key, ex, sub) => `<div class="ex">${fold(key, `${thumb(ex) || '<span class="thumb none" aria-hidden="true"></span>'}<span class="grow">${esc(ex.name)}<small>${sub}</small></span>`, guide(ex))}${video(ex)}</div>`;

function exerciseCard(it, n) {
  const ex = findEx(it.id);
  if (!ex) return '';
  const last = historyOf(state.log, ex.id).at(-1), warm = ex.warm ? warmup(it.weight, ex.step) : [], ready = it.done.every(Boolean);
  return `<section class="card work ${ex.stop ? 'alert' : ''} ${ready ? 'ready' : ''}">
    ${exHead('train:' + ex.id, ex, last ? `прошлый раз ${fmt(last.weight)} кг · ${last.reps.map(r => r ?? '—').join('/')}` : `${ex.sets} × ${ex.min}–${ex.max}`)}
    ${ex.stop ? '<p class="bad">Боль была два раза подряд. Пропусти и покажись врачу.</p>' : ''}${it.note ? `<p><b>${esc(it.note)}</b></p>` : ''}
    <div class="weight"><button data-act="w" data-n="${n}" data-v="-1" aria-label="Меньше вес">−</button>
      <label><input inputmode="decimal" data-in="weight" data-n="${n}" value="${it.weight == null ? '' : fmt(it.weight)}" placeholder="0" aria-label="Вес, кг"><span>кг</span></label>
      <button data-act="w" data-n="${n}" data-v="1" aria-label="Больше вес">+</button></div>
    ${warm.length ? `<p class="soft center">Разминка: ${warm.map(x => `${fmt(x.weight)} × ${x.reps}`).join(', затем ')}</p>` : ''}
    <div class="plates">${it.reps.map((r, i) => `<div class="plate ${it.done[i] ? 'done' : ''}"><span>${i + 1}</span>
      <button data-act="r" data-n="${n}" data-i="${i}" data-v="-1" aria-label="Меньше повторов">−</button><b>${r}</b>
      <button data-act="r" data-n="${n}" data-i="${i}" data-v="1" aria-label="Больше повторов">+</button>
      <button class="tick" data-act="done" data-n="${n}" data-i="${i}" aria-pressed="${it.done[i]}" aria-label="Подход ${i + 1} сделан">✓</button></div>`).join('')}</div>
    <div class="seg feel" role="group" aria-label="Как прошло">${[['ok', 'Нормально'], ['hard', 'Тяжело'], ['pain', 'Боль']].map(([v, t]) =>
      `<button data-act="feel" data-n="${n}" data-v="${v}" aria-pressed="${it.feel === v}">${t}</button>`).join('')}</div></section>`;
}

function statsView() {
  const names = new Map();
  state.days.forEach(d => d.ex.forEach(e => names.set(e.id, `${e.name}, ${d.name}`)));
  state.log.forEach(s => s.items.forEach(i => { if (!names.has(i.id)) names.set(i.id, i.name); }));
  if (!names.size) return '<h1>Прогресс</h1><p>Добавь упражнения в разделе «Программа».</p>';
  if (!names.has(chosen)) chosen = names.keys().next().value;
  const ex = findEx(chosen), goal = state.goals[chosen];
  const hist = [...historyOf(state.log, chosen), ...(state.marks[chosen] ?? []).map(m => ({ ...m, manual: true }))].sort((a, b) => a.date - b.date);
  const w = hist.filter(h => h.weight > 0), best = w.length ? Math.max(...w.map(h => h.weight)) : null, since = Date.now() - 28 * DAY_MS;
  return `<h1>Прогресс</h1><div class="facts"><div><b>${state.log.filter(s => s.date > since).length}</b><span class="soft">тренировок за 4 недели</span></div>
    <div><b>${fmt(best)}</b><span class="soft">кг, лучший вес</span></div></div>
    <select data-in="chosen" aria-label="Упражнение">${[...names].map(([id, n]) => `<option value="${esc(id)}" ${id === chosen ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
    <section class="card"><h2>Рабочий вес, кг</h2>${w.length > 1 || (goal && w.length) ? chart(w, goal) : '<p class="soft">Впиши текущий вес и цель ниже, и появится график.</p>'}${goal ? goalText(goal, ex, w.at(-1)) : ''}</section>
    ${ex ? goalForm(ex, goal) : ''}
    ${hist.length ? `<section class="card"><table><thead><tr><th>Дата</th><th>Вес</th><th>Повторы</th></tr></thead><tbody>${hist.slice().reverse().slice(0, 30).map(h =>
      `<tr><td>${day(h.date)}</td><td>${fmt(h.weight)}</td><td>${h.manual ? 'записано вручную' : h.reps.map(r => r ?? '—').join(' / ') + (h.feel === 'pain' ? ', боль' : '')}</td></tr>`).join('')}</tbody></table></section>` : ''}
    ${state.log.length ? '<h2>Тренировки</h2>' : ''}${state.log.map((s, i) => [s, i]).reverse().slice(0, 20).map(([s, i]) =>
      `<div class="row"><span>${day(s.date)}, ${esc(s.dayName)}</span><button class="bad" data-act="delLog" data-v="${i}">${armed === 'delLog' + i ? 'Точно удалить?' : 'Удалить'}</button></div>`).join('')}`;
}

const full = t => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/ г\.$/, ' года');
function goalText(goal, ex, last) {
  if (last && last.weight >= goal.weight) return '<p><b>Цель достигнута.</b> Можно поставить новую.</p>';
  if (Date.now() > goal.date) return '<p>Срок прошёл. Поставь новую дату, это нормально.</p>';
  const x = ex && expected(state, ex.id, goal.date);
  return `<p>Цель: <b>${fmt(goal.weight)} кг</b> к ${full(goal.date)}. По плану сегодня ${fmt(planned(goal, Date.now()))} кг${last ? `, сейчас ${fmt(last.weight)} кг` : ''}.</p>
    ${x ? `<p class="soft">${x >= goal.weight ? `Реально: по прогнозу к этой дате до ${fmt(x)} кг, если добавлять по повтору каждый раз.` : `Это быстрее прогноза: даже при идеальном ходе выйдет около ${fmt(x)} кг. Лучше сдвинь дату, а не гонись за весом.`}</p>` : ''}`;
}
function goalForm(ex, goal) {
  const now = new Date(), soon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7), far = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());
  const def = new Date(now.getFullYear(), now.getMonth() + 3, now.getDate());
  return `<section class="card"><h2>Текущий вес и цель</h2><div class="form">
    <label>Сейчас, кг<input id="gNow" inputmode="decimal" value="${ex.weight ? fmt(ex.weight) : ''}"></label>
    <label>Цель, кг<input id="gGoal" inputmode="decimal" value="${goal ? fmt(goal.weight) : ''}"></label>
    <label class="wide">К какой дате<input id="gDate" type="date" min="${dateKey(soon)}" max="${dateKey(far)}" value="${dateKey(goal ? new Date(goal.date) : def)}"></label></div>
    <p class="soft">Новый текущий вес появится на графике и на следующей тренировке. Цель можно не ставить.</p>
    <div class="row"><button data-act="saveGoal">Сохранить</button>${goal ? `<button class="bad" data-act="delGoal">${armed === 'delGoal' ? 'Точно убрать?' : 'Убрать цель'}</button>` : ''}</div></section>`;
}

let points = [];
function chart(h, goal) {
  h = h.slice(-40);
  const vals = [...h.map(x => x.weight), ...(goal ? [goal.from, goal.weight] : [])], lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = Math.max(2.5, (hi0 - lo0) * 0.15);
  const lo = Math.max(0, lo0 - pad), hi = hi0 + pad, t0 = Math.min(h[0].date, goal?.fromDate ?? Infinity), t1 = Math.max(h.at(-1).date, goal?.date ?? 0), span = t1 - t0 || 1;
  const x = t => 44 + (t - t0) / span * 280, y = v => 150 - (v - lo) / (hi - lo) * 135;
  points = h.map(p => ({ x: x(p.date), y: y(p.weight), t: `${day(p.date)}: ${fmt(p.weight)} кг${p.manual ? ', вручную' : ', ' + p.reps.map(r => r ?? '—').join(' / ')}` }));
  const line = points.map(p => `${p.x},${p.y}`).join(' '), now = points.length - 1;
  if (goal) points.push({ x: x(goal.date), y: y(goal.weight), goal: true, t: `Цель, ${day(goal.date)}: ${fmt(goal.weight)} кг` });
  const ticks = lo0 === hi0 ? [lo0] : [lo0, hi0];
  return `<p class="soft" id="read">${points[now].t}</p><svg id="chart" viewBox="0 0 340 176" role="img" aria-label="Вес по датам${goal ? ' и линия плана до цели' : ''}, числа есть ниже">
    ${ticks.map(v => `<line class="grid" x1="40" x2="332" y1="${y(v)}" y2="${y(v)}"/><text x="34" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`).join('')}
    ${goal ? `<line class="aim" x1="${x(goal.fromDate)}" y1="${y(goal.from)}" x2="${x(goal.date)}" y2="${y(goal.weight)}"/>` : ''}
    <polyline class="path" points="${line}"/>
    ${points.map((p, i) => `<circle class="dot ${p.goal ? 'aimdot' : ''} ${i === now ? 'on' : ''}" cx="${p.x}" cy="${p.y}" r="${p.goal ? 6 : 5}"/>`).join('')}
    <text x="40" y="172">${day(t0)}</text><text x="332" y="172" text-anchor="end">${day(t1)}</text></svg>
    ${goal ? '<p class="soft legend"><span><i></i>факт</span><span><i class="dash"></i>план до цели</span></p>' : ''}`;
}

function programView() {
  const lock = state.draft ? '<p class="alert">Идёт тренировка. Закончи её, чтобы менять программу.</p>' : '';
  return `<h1>Программа</h1><p class="soft">Дни идут по очереди. Пропустил, просто продолжи со следующего: календарь сдвинется сам.</p>${lock}
  <section class="card"><h2>Дни тренировок</h2><div class="week">${[1, 2, 3, 4, 5, 6, 0].map((w, i) => `<button data-act="week" data-v="${w}" aria-pressed="${state.week.includes(w)}">${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'][i]}</button>`).join('')}</div>${autoToggle()}<p class="soft">Если выключить, приложение только подскажет, когда можно добавить. При боли вес снижается в любом случае.</p></section>
  <section class="card">${toggle('cardio', state.cardio.on, 'Лёгкое кардио')}${state.cardio.on ? `<div class="week">${[1, 2, 3, 4, 5, 6, 0].map((w, i) => `<button data-act="cardioDay" data-v="${w}" aria-pressed="${state.cardio.days.includes(w)}" aria-label="Кардио: ${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'][i]}">${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'][i]}</button>`).join('')}</div>
    <div class="row"><button data-act="cardioMin" data-v="-5" aria-label="Меньше минут">−</button><b>${state.cardio.min} минут</b><button data-act="cardioMin" data-v="5" aria-label="Больше минут">+</button></div>` : ''}<p class="soft">${CARDIO}</p></section>
  ${lock ? '' : state.days.map((d, di) => `<section class="card"><input class="title" data-in="dayName" data-d="${di}" value="${esc(d.name)}" maxlength="60" aria-label="Название дня">
    ${d.ex.map((e, ei) => `<details data-id="${esc(e.id)}" ${open.has(e.id) ? 'open' : ''}><summary><span>${esc(e.name)}</span><span class="soft">${e.sets} × ${e.min}–${e.max}</span></summary>
      <div class="form">${[['name', 'Название', 1], ['note', 'Подсказка', 1], ['sets', 'Подходы'], ['weight', 'Следующий вес, кг'], ['min', 'Повторы от'], ['max', 'Повторы до'], ['step', 'Шаг веса, кг'], ['rest', 'Отдых, секунд']].map(([k, t, wide]) =>
        `<label class="${wide ? 'wide' : ''}">${t}<input data-in="ex" data-k="${k}" data-d="${di}" data-e="${ei}" ${wide ? `maxlength="${k === 'name' ? 80 : 400}"` : 'inputmode="decimal"'} value="${esc(wide ? e[k] : e[k] == null ? '' : fmt(e[k]))}"></label>`).join('')}
      <label class="wide"><input type="checkbox" data-in="warm" data-d="${di}" data-e="${ei}" ${e.warm ? 'checked' : ''}>Считать разминку</label>
      ${e.stop ? `<div class="wide"><button data-act="unstop" data-d="${di}" data-e="${ei}">Снять отметку о боли</button></div>` : ''}
      <div class="row wide"><button data-act="up" data-d="${di}" data-e="${ei}" ${ei ? '' : 'disabled'}>Выше</button>
      <button class="bad" data-act="delEx" data-d="${di}" data-e="${ei}">${armed === `delEx${di}-${ei}` ? 'Точно убрать?' : 'Убрать'}</button></div></div></details>`).join('')}
    <div class="row"><button data-act="addEx" data-d="${di}">Добавить упражнение</button>${state.days.length > 1 ? `<button class="bad" data-act="delDay" data-d="${di}">${armed === 'delDay' + di ? 'Точно удалить?' : 'Удалить день'}</button>` : ''}</div></section>`).join('') + `<div class="row"><button data-act="addDay">Добавить день</button><button class="bad" data-act="default">${armed === 'default' ? 'Точно заменить?' : 'Вернуть программу на 4 дня'}</button></div>`}
  <section class="card"><h2>Копия данных</h2><p class="soft">Всё хранится только в этом браузере. Скачивай копию раз в пару недель. Свои фото в неё не входят.${state.log.length > 7 && Date.now() - state.saved > 21 * DAY_MS ? ' <b>Копии давно не было, скачай сейчас.</b>' : ''}</p>
    <div class="row"><button data-act="export">Скачать копию</button><button data-act="import">Загрузить копию</button></div>
    <input type="file" id="file" accept="application/json,.json" hidden><p class="soft">Версия ${VERSION}</p></section>`;
}

function render() {
  $('#app').innerHTML = { train: trainView, stats: statsView, program: programView }[tab]();
  $('nav').dataset.tab = tab;
  document.querySelectorAll('nav button').forEach(b => b.dataset.v === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
}

/* Таймер отдыха: считаем от времени окончания, чтобы он не врал после блокировки экрана */
function runTimer(sec) {
  if (!sec) return;
  timer = Date.now() + sec * 1000;
  try { audio ??= new AudioContext(); audio.resume(); } catch {}
  tick();
}
function stopTimer() { timer = null; $('#timer').hidden = true; }
function tick() {
  if (!timer) return;
  const s = Math.ceil((timer - Date.now()) / 1000);
  if (s <= 0) {
    stopTimer(); toast('Отдых закончен'); navigator.vibrate?.([200, 100, 200]);
    try { const o = audio.createOscillator(), g = audio.createGain(); g.gain.value = 0.15; o.frequency.value = 880; o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.35); } catch {}
    return;
  }
  $('#timer').hidden = false;
  $('#left').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
setInterval(tick, 500);

/* Опасные кнопки срабатывают со второго нажатия */
const confirmTap = key => { if (armed === key) { armed = null; return true; } armed = key; return false; };

const acts = {
  tab(d) { tab = d.v; scrollTo(0, 0); },
  cal(d) { monthShift += +d.v; picked = null; },
  calDay(d) { picked = picked === d.v ? null : d.v; },
  week(d) {
    const w = +d.v, has = state.week.includes(w);
    if (has && state.week.length === 1) return toast('Нужен хотя бы один день');
    state.week = has ? state.week.filter(x => x !== w) : [...state.week, w].sort();
  },
  saveGoal() {
    if (state.draft) { toast('Сначала закончи тренировку'); return false; }
    const ex = findEx(chosen), now = Date.now(), cur = parse($('#gNow').value), aim = parse($('#gGoal').value), [y, m, d] = $('#gDate').value.split('-').map(Number);
    if (!cur) { toast('Впиши текущий вес'); return false; }
    const date = new Date(y, m - 1, d, 12).getTime(), old = state.goals[chosen];
    if (aim && aim <= cur && !(old && old.weight === aim)) { toast('Цель должна быть больше текущего веса'); return false; }
    if (aim && !(date > now + 5 * DAY_MS && date < now + 367 * DAY_MS)) { toast('Выбери дату от недели до года вперёд'); return false; }
    const list = state.marks[chosen] ?? [], last = [...historyOf(state.log, chosen), ...list].sort((a, b) => a.date - b.date).at(-1);
    if (last?.weight !== cur) state.marks[chosen] = [...list.filter(x => dateKey(new Date(x.date)) !== dateKey(new Date())), { date: now, weight: cur }];
    ex.weight = cur;
    // Линия плана начинается заново, только если поменялась сама цель
    if (!aim) delete state.goals[chosen];
    else if (!old || old.weight !== aim || dateKey(new Date(old.date)) !== dateKey(new Date(date))) state.goals[chosen] = { weight: aim, date, from: cur, fromDate: now };
    toast('Сохранено');
  },
  delGoal() { if (confirmTap('delGoal')) delete state.goals[chosen]; },
  auto() { state.auto = !state.auto; },
  cardio() { state.cardio.on = !state.cardio.on; },
  cardioDay(d) { const w = +d.v, c = state.cardio; c.days = c.days.includes(w) ? c.days.filter(x => x !== w) : [...c.days, w]; },
  cardioMin(d) { state.cardio.min = Math.min(45, Math.max(10, state.cardio.min + +d.v)); },
  cardioDone(d) { const c = state.cardio; c.done = c.done.includes(d.v) ? c.done.filter(k => k !== d.v) : [...c.done, d.v]; },
  photo(d) { photoFor = d.v; $('#photo').click(); return false; },
  delPhoto(d) { store('readwrite', s => s.delete(d.v)).then(() => { setPhoto(d.v, null); render(); }, () => toast('Не удалось убрать фото')); return false; },
  pick(d) { state.next = +d.v; },
  start() { start(); scrollTo(0, 0); },
  finish() { finish(); scrollTo(0, 0); },
  closeResult() { result = null; scrollTo(0, 0); },
  cancel() { if (confirmTap('cancel')) { state.draft = null; stopTimer(); } },
  w(d) { const it = state.draft.items[d.n], ex = findEx(it.id); it.weight = parse((it.weight || 0) + d.v * ex.step); },
  r(d) { const it = state.draft.items[d.n]; it.reps[d.i] = Math.min(200, Math.max(0, it.reps[d.i] + +d.v)); },
  done(d) {
    const it = state.draft.items[d.n]; it.done[d.i] = !it.done[d.i];
    if (it.done[d.i]) runTimer(findEx(it.id).rest);
  },
  feel(d) { state.draft.items[d.n].feel = d.v; },
  more() { if (timer) { timer += 30000; tick(); } },
  stopTimer,
  delLog(d) { if (confirmTap('delLog' + d.v)) { state.log.splice(+d.v, 1); toast('Удалено. Вес в программе не изменился'); } },
  addEx(d) { const e = cleanExercise({ id: uid(), name: 'Новое упражнение' }); state.days[d.d].ex.push(e); open.add(e.id); },
  up(d) { const a = state.days[d.d].ex, i = +d.e; if (i) [a[i - 1], a[i]] = [a[i], a[i - 1]]; },
  unstop(d) { state.days[d.d].ex[d.e].stop = false; },
  delEx(d) { if (confirmTap(`delEx${d.d}-${d.e}`)) state.days[d.d].ex.splice(+d.e, 1); },
  addDay() { state.days.push({ id: uid(), name: `День ${state.days.length + 1}`, ex: [] }); },
  default() { if (confirmTap('default')) { useDefault(state); toast('Программа заменена, история на месте'); } },
  delDay(d) { if (confirmTap('delDay' + d.d)) { state.days.splice(+d.d, 1); state.next = 0; } },
  export() {
    state.saved = Date.now();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ ...state, draft: null }, null, 1)], { type: 'application/json' }));
    a.download = `stack-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  import() { if (state.draft) return toast('Сначала закончи тренировку'); $('#file').click(); return false; }
};

document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-act]');
  if (!b) return;
  const before = armed;
  const r = acts[b.dataset.act](b.dataset);
  if (armed === before) armed = null;
  if (r === false) return;
  save();
  const sel = '[data-act]' + ['act', 'n', 'i', 'v', 'd', 'e'].filter(k => b.dataset[k] != null).map(k => `[data-${k}="${CSS.escape(b.dataset[k])}"]`).join('');
  render();
  $(sel)?.focus({ preventScroll: true });
});

document.addEventListener('change', async ev => {
  const t = ev.target, d = t.dataset;
  if (t.id === 'file') {
    try { state = cleanState(JSON.parse(await t.files[0].text())); save(); toast('Копия загружена'); }
    catch { toast('Файл не подошёл, данные не изменились'); }
    return render();
  }
  if (t.id === 'photo') {
    const f = t.files[0], id = photoFor; t.value = '';
    if (!f || !id) return;
    try { const b = await shrink(f); await store('readwrite', s => s.put(b, id)); setPhoto(id, b); render(); toast('Фото сохранено на этом устройстве'); }
    catch { toast('Не удалось сохранить это фото'); }
    return;
  }
  if (!d.in) return;
  if (d.in === 'weight') state.draft.items[d.n].weight = parse(t.value);
  if (d.in === 'chosen') chosen = t.value;
  if (d.in === 'dayName') state.days[d.d].name = t.value.trim() || 'День';
  if (d.in === 'warm') state.days[d.d].ex[d.e].warm = t.checked;
  if (d.in === 'ex') {
    const list = state.days[d.d].ex, text = d.k === 'name' || d.k === 'note';
    const v = text ? t.value.trim() : parse(t.value);
    if (text || v || d.k === 'weight' || d.k === 'rest') list[d.e] = cleanExercise({ ...list[d.e], [d.k]: v ?? 0 });
  }
  save();
  if (d.in === 'weight' || d.in === 'chosen') return render();
  // В форме экран не перерисовываем, чтобы не сбить фокус, только возвращаем проверенное значение
  if (d.in === 'ex') {
    const e = state.days[d.d].ex[d.e];
    t.closest('.form').querySelectorAll('[data-k]').forEach(i => { const v = e[i.dataset.k]; i.value = typeof v === 'number' ? fmt(v) : v ?? ''; });
    const s = t.closest('details').querySelectorAll('summary span'); s[0].textContent = e.name; s[1].textContent = `${e.sets} × ${e.min}–${e.max}`;
  }
});
document.addEventListener('toggle', ev => { const id = ev.target.dataset?.id; if (id) ev.target.open ? open.add(id) : open.delete(id); }, true);

const probe = ev => {
  const svg = ev.target.closest?.('#chart');
  if (!svg) return;
  const b = svg.getBoundingClientRect(), x = (ev.clientX - b.left) / b.width * 340;
  let k = 0; points.forEach((p, i) => { if (Math.abs(p.x - x) < Math.abs(points[k].x - x)) k = i; });
  $('#read').textContent = points[k].t;
  svg.querySelectorAll('.dot').forEach((c, i) => c.classList.toggle('on', i === k));
};
document.addEventListener('pointermove', probe);
document.addEventListener('pointerdown', probe);

/* Преломление на кромке нижней панели. Умеет только Chromium, в остальных остаётся обычное размытие */
function lens() {
  const nav = $('nav'), w = nav.offsetWidth, h = nav.offsetHeight, c = document.createElement('canvas'), g = c.getContext('2d');
  if (!w || !navigator.userAgentData?.brands.some(b => b.brand === 'Chromium')) return;
  c.width = w; c.height = h;
  const img = g.createImageData(w, h), r = h / 2, edge = 16;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const cx = Math.min(w - r, Math.max(r, x + 0.5)), dx = x + 0.5 - cx, dy = y + 0.5 - r, len = Math.hypot(dx, dy) || 1;
    const k = Math.max(0, 1 - (r - len) / edge) ** 2, i = (y * w + x) * 4;
    img.data[i] = 128 - dx / len * k * 127; img.data[i + 1] = 128 - dy / len * k * 127; img.data[i + 2] = 128; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const f = $('#lens'), m = f.querySelector('feImage');
  for (const el of [f, m]) { el.setAttribute('width', w); el.setAttribute('height', h); }
  m.setAttribute('href', c.toDataURL());
  document.documentElement.classList.add('lens');
}
let lensId;
addEventListener('resize', () => { clearTimeout(lensId); lensId = setTimeout(lens, 200); });

// Экран не гаснет, пока идёт тренировка
let lock = null;
async function awake() {
  const need = !!state.draft && !document.hidden;
  try {
    if (need && (!lock || lock.released)) lock = await navigator.wakeLock?.request('screen');
    else if (!need && lock) { await lock.release(); lock = null; }
  } catch { lock = null; }
}
document.addEventListener('visibilitychange', awake);
document.addEventListener('click', () => setTimeout(awake, 0));

render();
lens();
loadPhotos().catch(() => {});
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) {
  // Новая версия ставится сама. Тренировка сохраняется после каждого нажатия, поэтому перезагрузка ничего не теряет
  const had = !!navigator.serviceWorker.controller;
  let fresh = false;
  const apply = () => { if (fresh && !document.activeElement?.matches('input, select')) location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { fresh = true; apply(); } });
  document.addEventListener('focusout', () => setTimeout(apply, 300));
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(r => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); });
  }, () => {});
}
