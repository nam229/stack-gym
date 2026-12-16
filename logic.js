// Правила прогрессии. Чистые функции без DOM, проверяются в test/logic.test.mjs
import { defaultDays } from './program.js';
export const DAY_MS = 86400000;
const clean = n => Math.round(n * 100) / 100;

export function lower(weight, step, part = 0.1) {
  if (!(weight > 0)) return weight;
  const s = step > 0 ? step : 1;
  const drop = Math.max(1, Math.round(weight * part / s)) * s;
  return clean(weight - drop > 0 ? weight - drop : weight);
}

// n: сколько тренировок уже записано. Первые 4 вводные, потом каждая седьмая неделя лёгкая
export const phase = n => n < 4 ? 'intro' : (n - 4) % 24 >= 20 ? 'light' : '';
export const setsFor = (ex, ph) => ph === 'intro' ? Math.min(2, ex.sets) : ph === 'light' ? Math.ceil(ex.sets / 2) : ex.sets;
// Слишком резкая прибавка: больше 15% и больше одного шага
export const tooBig = (weight, last, step) => last > 0 && weight > last * 1.15 && weight > last + step;

// history: прошлые записи этого упражнения, от старых к новым
export function decide(ex, item, history = [], auto = true) {
  const reps = item.reps.filter(r => r != null);
  const w = item.weight;
  const prev = history[history.length - 1];
  if (!reps.length) return { weight: ex.weight, dir: 0, why: 'Пропущено, вес прежний' };
  if (item.feel === 'pain') {
    const again = prev?.feel === 'pain';
    return { weight: lower(item.light ? ex.weight : w, ex.step), dir: -1, stop: again,
      why: again ? 'Боль второй раз подряд. Убери упражнение и покажись врачу' : 'Была боль, вес снижен' };
  }
  if (item.light) return { weight: ex.weight, dir: 0, why: 'Лёгкая неделя. Потом вернёшься к обычному весу' };
  if (!(w > 0)) return { weight: null, dir: 0, why: 'Вес не указан, впиши его в следующий раз' };
  if (reps.length < ex.sets) return { weight: w, dir: 0, why: 'Не все подходы, вес прежний' };
  if (reps.every(r => r >= ex.max)) {
    if (item.feel === 'hard') return { weight: w, dir: 0, why: 'Верх диапазона взят, но тяжело. Закрепи этот вес' };
    // Обычно вес поднимают на 2–10%. Если шаг тренажёра больше, сначала закрепляем результат ещё раз
    const firm = prev && prev.weight === w && prev.feel === 'ok' && prev.reps.length >= ex.sets && prev.reps.every(r => r >= ex.max);
    if (ex.step > w * 0.1 && !firm) return { weight: w, dir: 0, why: 'Шаг тренажёра для этого веса большой. Повтори так ещё раз, и вес вырастет' };
    if (!auto) return { weight: w, dir: 0, ready: true, why: `Можно добавить ${String(ex.step).replace('.', ',')} кг. Автоувеличение выключено` };
    return { weight: clean(w + ex.step), dir: 1, why: `Все подходы по ${ex.max}, вес растёт` };
  }
  const weak = i => i.reps.filter(r => r != null).some(r => r < ex.min);
  if (weak(item) && prev && prev.weight === w && weak(prev))
    return { weight: lower(w, ex.step), dir: -1, why: `Дважды меньше ${ex.min} повторов, вес снижен` };
  return { weight: w, dir: 0, why: 'Вес прежний, добавь по повтору' };
}

export function plan(ex, history = [], now = Date.now(), { ph = '', seen = 0 } = {}) {
  const last = history[history.length - 1];
  let weight = ex.weight, note = '';
  if (last && weight > 0) {
    const days = (now - Math.max(last.date, seen)) / DAY_MS;
    if (days > 28) { weight = lower(weight, ex.step, 0.2); note = 'Перерыв больше 4 недель, вес снижен примерно на 20%'; }
    else if (days > 15) { weight = lower(weight, ex.step, 0.1); note = 'Перерыв больше 2 недель, вес снижен примерно на 10%'; }
  }
  if (ph === 'light') weight = lower(weight, ex.step, 0.1);
  const same = ph !== 'light' && last && last.weight === weight;
  const reps = Array.from({ length: setsFor(ex, ph) }, (_, i) => {
    if (!same) return ex.min;
    // Подход, которого в прошлый раз не было, начинаем с худшего из сделанных
    const r = last.reps[i] == null ? Math.min(...last.reps.filter(x => x != null)) : last.reps[i] + 1;
    return Math.min(ex.max, Math.max(ex.min, r));
  });
  return { weight, reps, note };
}

export function warmup(weight, step) {
  if (!(weight > 0)) return [];
  const s = step > 0 ? step : 1;
  return [[0.5, 10], [0.7, 5]]
    .map(([p, reps]) => ({ weight: clean(Math.floor(weight * p / s) * s), reps }))
    .filter(x => x.weight > 0);
}

// Лёгкие тренировки не участвуют в прогрессии
export function historyOf(log, id, all = false) {
  return log.flatMap(s => s.items.filter(i => i.id === id && (all || !i.light)).map(i => ({ ...i, date: s.date })));
}

const num = (v, lo, hi, def) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
const str = (v, len) => String(v ?? '').slice(0, len);
const FEELS = ['ok', 'hard', 'pain'];

export function cleanExercise(e) {
  const min = Math.round(num(e.min, 1, 100, 10));
  return {
    id: str(e.id, 40), name: str(e.name, 80) || 'Без названия', note: str(e.note, 400),
    sets: Math.round(num(e.sets, 1, 10, 3)), min, max: Math.max(min, Math.round(num(e.max, 1, 100, 15))),
    step: num(e.step, 0.25, 50, 2.5), rest: Math.round(num(e.rest, 0, 900, 90)),
    weight: num(e.weight, 0, 1000, 0) || null, warm: !!e.warm, stop: !!e.stop
  };
}

// Проверяет файл копии, прежде чем он заменит данные
// Замены для версии 3: этих тренажёров в зале нет. У нового упражнения свой id, чтобы веса не смешались
const SWAP = { triceps: 'pushdown', triceps2: 'pushdown2', pullover: 'pulldown', pullover2: 'pulldown2' };
export function cleanState(s) {
  // Посреди тренировки программу не меняем, обновим при следующем запуске
  const from = s?.pv || 1, upgrade = !s?.draft;
  if (!s || !Array.isArray(s.days) || !s.days.length || !Array.isArray(s.log)) throw new Error('Это не копия из приложения');
  const days = s.days.map(d => ({ id: str(d.id, 40), name: str(d.name, 60) || 'День', ex: (d.ex || []).map(cleanExercise) }));
  const log = s.log.filter(l => Number.isFinite(l.date)).map(l => ({
    date: l.date, day: str(l.day, 40), dayName: str(l.dayName, 60),
    items: (l.items || []).map(i => ({
      id: str(i.id, 40), name: str(i.name, 80), weight: num(i.weight, 0, 1000, 0) || null,
      reps: (i.reps || []).slice(0, 10).map(r => r == null ? null : Math.round(num(r, 0, 200, 0))),
      feel: FEELS.includes(i.feel) ? i.feel : 'ok', ...(i.light ? { light: true } : {})
    }))
  })).sort((a, b) => a.date - b.date);
  // Версия 2 программы: в жиме сидя 4 подхода, чтобы на грудь выходило 10 в неделю
  if (upgrade && from < 2) days.flatMap(d => d.ex).forEach(e => { if (e.id === 'press' && e.sets === 3) e.sets = 4; });
  if (upgrade && from < 3) {
    const fresh = new Map(defaultDays().flatMap(d => d.ex).map(e => [e.id, e]));
    days.forEach(d => { d.ex = d.ex.map(e => Object.hasOwn(SWAP, e.id) && (e.name === 'Пуловер в тренажёре' || e.name === 'Разгибание рук в тренажёре') ? cleanExercise({ ...fresh.get(SWAP[e.id]), sets: e.sets }) : e); });
  }
  // Версия 6: верх груди и больше работы на средние дельты. Меняем только подходы, которые не правили вручную
  if (upgrade && from < 6) {
    const base = defaultDays().flatMap(d => d.ex), was = { lateral: 3, lateral2: 2, pushdown: 2, row2: 2, rear2: 2, press: 4 };
    const has = days.some(d => d.ex.some(e => e.id === 'incline'));
    days.forEach(d => {
      const at = d.ex.findIndex(e => e.id === 'press' && e.sets === was.press);
      d.ex.forEach(e => { if (Object.hasOwn(was, e.id) && e.sets === was[e.id] && (e.id !== 'press' || !has)) e.sets = base.find(b => b.id === e.id).sets; });
      if (at >= 0 && !has) d.ex.splice(at, 0, cleanExercise(base.find(b => b.id === 'incline')));
    });
  }
  let week = cleanWeek(s.week), cardio = cleanCardio(s.cardio);
  // Версия 5: силовые вт, ср, пт, сб, кардио вс и пн. Расписание, которое меняли вручную, не трогаем
  if (upgrade && from < 5) {
    if (['1,2,4,5', '2,4,5,6'].includes(week.join())) week = WEEK.slice();
    if (['0,6', '0'].includes(cardio.days.slice().sort().join())) cardio.days = [0, 1];
  }
  return { v: 1, pv: upgrade ? 6 : from, auto: s.auto !== false, saved: Number.isFinite(s.saved) ? s.saved : 0, cardio, goals: cleanGoals(s.goals), marks: cleanMarks(s.marks), week, days, log, next: Math.round(num(s.next, 0, days.length - 1, 0)), draft: null };
}

export const dateKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Раскладывает дни программы по выбранным дням недели, начиная с сегодня. Пропуски не копятся: план просто сдвигается
export function schedule(state, until, now = new Date()) {
  const out = new Map();
  state.log.forEach((s, i) => out.set(dateKey(new Date(s.date)), { done: true, log: i }));
  let n = state.next;
  for (let d = new Date(now.getFullYear(), now.getMonth(), now.getDate()); d <= until; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const k = dateKey(d);
    if (out.has(k) || !state.week.includes(d.getDay())) continue;
    out.set(k, { done: false, day: n });
    n = (n + 1) % state.days.length;
  }
  return out;
}
export const WEEK = [2, 3, 5, 6];
export function cleanWeek(w) {
  const r = Array.isArray(w) ? [...new Set(w.filter(x => Number.isInteger(x) && x >= 0 && x < 7))] : WEEK.slice();
  return r.length ? r.sort() : WEEK.slice();
}

export function cleanCardio(c) {
  const days = Array.isArray(c?.days) ? [...new Set(c.days.filter(x => Number.isInteger(x) && x >= 0 && x < 7))] : [0, 1];
  return { on: c?.on !== false, days, min: Math.round(num(c?.min, 10, 45, 20)),
    done: Array.isArray(c?.done) ? [...new Set(c.done.filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)))] : [] };
}

// Кардио не ставится на день силовой
export function cardioPlan(cardio, plan, until, now = new Date()) {
  const out = new Map(cardio.done.map(k => [k, true]));
  if (cardio.on) for (let d = new Date(now.getFullYear(), now.getMonth(), now.getDate()); d <= until; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const k = dateKey(d);
    if (cardio.days.includes(d.getDay()) && !plan.has(k) && !out.has(k)) out.set(k, false);
  }
  return out;
}

// Прогноз весов: считаем, что каждый раз выходит плюс повтор. Дальше 8 недель не гадаем
export function forecast(state, plan, now = new Date(), weeks = 8) {
  let n = state.log.length;
  const out = new Map(), sim = new Map(), end = now.getTime() + weeks * 7 * DAY_MS;
  for (const [k, p] of [...plan].filter(([, p]) => !p.done).sort(([a], [b]) => a < b ? -1 : 1)) {
    const [y, m, d] = k.split('-').map(Number), at = new Date(y, m - 1, d, 12).getTime();
    if (at > end) break;
    const ph = phase(n++), light = ph === 'light';
    out.set(k, state.days[p.day].ex.map(ex => {
      if (!sim.has(ex.id)) sim.set(ex.id, { weight: ex.weight, hist: historyOf(state.log, ex.id), seen: historyOf(state.log, ex.id, true).at(-1)?.date ?? 0 });
      const s = sim.get(ex.id), x = plan_({ ...ex, weight: s.weight }, s.hist, at, { ph, seen: s.seen }), last = s.hist.at(-1);
      const item = { weight: x.weight, reps: x.reps, feel: 'ok', date: at, ...(light ? { light } : {}) };
      s.weight = decide({ ...ex, weight: s.weight, sets: setsFor(ex, ph) }, item, s.hist, state.auto).weight; s.seen = at;
      if (!light) s.hist = [...s.hist, item];
      return { id: ex.id, name: ex.name, sets: ex.sets, weight: x.weight, reps: x.reps, stop: ex.stop, ph, up: !light && !!(last && x.weight > last.weight) };
    }));
  }
  return out;
}
const plan_ = plan;

const entries = o => o && typeof o === 'object' && !Array.isArray(o) ? Object.entries(o) : [];
const good = (w, t) => Number.isFinite(w) && w > 0 && w <= 1000 && Number.isFinite(t);
// Цель по рабочему весу: откуда начали, куда и к какой дате
export function cleanGoals(g) {
  return Object.fromEntries(entries(g).filter(([, x]) => x && good(x.weight, x.date) && good(x.from, x.fromDate) && x.date > x.fromDate)
    .map(([id, x]) => [id.slice(0, 40), { weight: x.weight, date: x.date, from: x.from, fromDate: x.fromDate }]));
}
// Веса, которые записаны вручную, без тренировки
export function cleanMarks(m) {
  return Object.fromEntries(entries(m).filter(([, a]) => Array.isArray(a))
    .map(([id, a]) => [id.slice(0, 40), a.filter(x => x && good(x.weight, x.date)).map(x => ({ date: x.date, weight: x.weight })).sort((p, q) => p.date - q.date)]));
}
export function planned(goal, at) {
  const k = Math.min(1, Math.max(0, (at - goal.fromDate) / (goal.date - goal.fromDate)));
  return Math.round((goal.from + (goal.weight - goal.from) * k) * 10) / 10;
}
// Сколько выйдет к дате, если на каждой тренировке добавлять по повтору
export function expected(state, id, date, now = new Date()) {
  const list = [...forecast({ ...state, auto: true }, schedule(state, new Date(date), now), now, 54).values()].flat().filter(x => x.id === id && x.ph !== 'light');
  return list.at(-1)?.weight ?? null;
}
