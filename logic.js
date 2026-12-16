// Правила прогрессии. Чистые функции без DOM, проверяются в test/logic.test.mjs
export const DAY_MS = 86400000;
const clean = n => Math.round(n * 100) / 100;

export function lower(weight, step, part = 0.1) {
  if (!(weight > 0)) return weight;
  const s = step > 0 ? step : 1;
  const drop = Math.max(1, Math.round(weight * part / s)) * s;
  return clean(weight - drop > 0 ? weight - drop : weight);
}

// history: прошлые записи этого упражнения, от старых к новым
export function decide(ex, item, history = []) {
  const reps = item.reps.filter(r => r != null);
  const w = item.weight;
  const prev = history[history.length - 1];
  if (!reps.length) return { weight: ex.weight, dir: 0, why: 'Пропущено, вес прежний' };
  if (item.feel === 'pain') {
    const again = prev?.feel === 'pain';
    return { weight: lower(w, ex.step), dir: -1, stop: again,
      why: again ? 'Боль второй раз подряд. Убери упражнение и покажись врачу' : 'Была боль, вес снижен' };
  }
  if (!(w > 0)) return { weight: null, dir: 0, why: 'Вес не указан, впиши его в следующий раз' };
  if (reps.length < ex.sets) return { weight: w, dir: 0, why: 'Не все подходы, вес прежний' };
  if (reps.every(r => r >= ex.max)) {
    if (item.feel === 'hard') return { weight: w, dir: 0, why: 'Верх диапазона взят, но тяжело. Закрепи этот вес' };
    return { weight: clean(w + ex.step), dir: 1, why: `Все подходы по ${ex.max}, вес растёт` };
  }
  const weak = i => i.reps.filter(r => r != null).some(r => r < ex.min);
  if (weak(item) && prev && prev.weight === w && weak(prev))
    return { weight: lower(w, ex.step), dir: -1, why: `Дважды меньше ${ex.min} повторов, вес снижен` };
  return { weight: w, dir: 0, why: 'Вес прежний, добавь по повтору' };
}

export function plan(ex, history = [], now = Date.now()) {
  const last = history[history.length - 1];
  let weight = ex.weight, note = '';
  if (last && weight > 0) {
    const days = (now - last.date) / DAY_MS;
    if (days > 28) { weight = lower(weight, ex.step, 0.2); note = 'Перерыв больше 4 недель, вес снижен примерно на 20%'; }
    else if (days > 14) { weight = lower(weight, ex.step, 0.1); note = 'Перерыв больше 2 недель, вес снижен примерно на 10%'; }
  }
  const same = last && last.weight === weight;
  const reps = Array.from({ length: ex.sets }, (_, i) => {
    const r = same ? last.reps[i] : null;
    return r == null ? ex.min : Math.min(ex.max, Math.max(ex.min, r + 1));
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

export function historyOf(log, id) {
  return log.flatMap(s => s.items.filter(i => i.id === id).map(i => ({ ...i, date: s.date })));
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
export function cleanState(s) {
  if (!s || !Array.isArray(s.days) || !s.days.length || !Array.isArray(s.log)) throw new Error('Это не копия из приложения');
  const days = s.days.map(d => ({ id: str(d.id, 40), name: str(d.name, 60) || 'День', ex: (d.ex || []).map(cleanExercise) }));
  const log = s.log.filter(l => Number.isFinite(l.date)).map(l => ({
    date: l.date, day: str(l.day, 40), dayName: str(l.dayName, 60),
    items: (l.items || []).map(i => ({
      id: str(i.id, 40), name: str(i.name, 80), weight: num(i.weight, 0, 1000, 0) || null,
      reps: (i.reps || []).slice(0, 10).map(r => r == null ? null : Math.round(num(r, 0, 200, 0))),
      feel: FEELS.includes(i.feel) ? i.feel : 'ok'
    }))
  })).sort((a, b) => a.date - b.date);
  return { v: 1, week: cleanWeek(s.week), days, log, next: Math.round(num(s.next, 0, days.length - 1, 0)), draft: null };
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
export const WEEK = [1, 2, 4, 5];
export function cleanWeek(w) {
  const r = Array.isArray(w) ? [...new Set(w.filter(x => Number.isInteger(x) && x >= 0 && x < 7))] : WEEK.slice();
  return r.length ? r.sort() : WEEK.slice();
}
