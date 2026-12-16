import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, phase, setsFor, tooBig, historyOf, plan, warmup, lower, cleanState, schedule, expected, planned, cleanGoals, cleanMarks, cleanWeek, forecast, cardioPlan, cleanCardio, DAY_MS } from '../logic.js';
import { defaultDays } from '../program.js';
const ex = { sets: 3, min: 8, max: 12, step: 2.5, weight: 40 };
const it = (reps, feel = 'ok', weight = 40) => ({ reps, feel, weight });
test('рост веса', () => assert.equal(decide(ex, it([12, 12, 12])).weight, 42.5));
test('тяжело: вес держим', () => assert.equal(decide(ex, it([12, 12, 12], 'hard')).weight, 40));
test('не все подходы', () => assert.equal(decide(ex, it([12, 12, null])).weight, 40));
test('один провал не снижает, два снижают', () => {
  assert.equal(decide(ex, it([8, 7, 6])).weight, 40);
  assert.equal(decide(ex, it([8, 7, 6]), [it([8, 7, 7])]).weight, 35);
});
test('боль снижает, повторная останавливает', () => {
  assert.equal(decide(ex, it([12, 12, 12], 'pain')).weight, 35);
  assert.equal(decide(ex, it([12, 12, 12], 'pain'), [it([8], 'pain')]).stop, true);
});
test('без веса ничего не придумываем', () => assert.equal(decide(ex, it([12, 12, 12], 'ok', null)).weight, null));
test('план: плюс повтор, перерыв, новый вес', () => {
  const now = 100 * DAY_MS, h = d => [{ ...it([10, 12, 8]), date: now - d * DAY_MS }];
  assert.deepEqual(plan(ex, h(3), now).reps, [11, 12, 9]);
  assert.equal(plan(ex, h(20), now).weight, 35);
  assert.equal(plan(ex, h(14.5), now).weight, 40);
  assert.equal(plan(ex, h(40), now).weight, 32.5);
  assert.deepEqual(plan({ ...ex, weight: 42.5 }, h(3), now).reps, [8, 8, 8]);
});
test('вес не уходит в ноль', () => { assert.equal(lower(2.5, 2.5), 2.5); assert.equal(lower(null, 2.5), null); });
test('разминка', () => assert.deepEqual(warmup(40, 2.5), [{ weight: 20, reps: 10 }, { weight: 27.5, reps: 5 }]));
test('копия проверяется', () => {
  assert.throws(() => cleanState({}));
  assert.equal(cleanState({ days: defaultDays(), log: [], next: 9 }).next, 3);
});
test('программа: id не повторяются', () => {
  const ids = defaultDays().flatMap(d => d.ex.map(e => e.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(defaultDays().length, 4);
});
test('календарь: дни по очереди, сделанное не двигается', () => {
  const now = new Date(2026, 11, 16), log = [{ date: new Date(2026, 11, 15, 19).getTime(), day: 'a', items: [] }];
  const m = schedule({ days: defaultDays(), week: [1, 2, 4, 5], next: 1, log }, new Date(2026, 11, 31), now);
  assert.equal(m.get('2026-12-15').done, true);
  assert.equal(m.has('2026-12-14'), false);
  assert.deepEqual(['17', '18', '21', '22', '24'].map(d => m.get('2026-12-' + d).day), [1, 2, 3, 0, 1]);
  assert.equal(m.has('2026-12-16'), false);
});
test('дни недели проверяются', () => { assert.deepEqual(cleanWeek(['x', 9]), [2, 3, 5, 6]); assert.deepEqual(cleanWeek([5, 1, 1]), [1, 5]); });
test('выключенное автоувеличение только подсказывает, боль всё равно снижает', () => {
  const r = decide(ex, it([12, 12, 12]), [], false);
  assert.equal(r.weight, 40); assert.equal(r.ready, true);
  assert.equal(decide(ex, it([12, 12, 12], 'pain'), [], false).weight, 35);
});
test('большой шаг требует закрепить результат', () => {
  const x = it([12, 12, 12], 'ok', 10);
  assert.equal(decide(ex, x).weight, 10);
  assert.equal(decide(ex, x, [x]).weight, 12.5);
});
test('прогноз: вес растёт после верха диапазона, без авто стоит', () => {
  const now = new Date(2026, 11, 16, 9), days = [{ id: 'a', name: 'А', ex: [{ ...ex, id: 'b', name: 'Ж' }] }];
  const st = { days, week: [1], next: 0, log: [], auto: true }, m = schedule(st, new Date(2027, 2, 31), now);
  const w = [...forecast(st, m, now).values()].map(x => x[0].weight);
  assert.deepEqual(w, [40, 40, 40, 40, 40, 40, 42.5, 42.5]);
  assert.ok([...forecast({ ...st, auto: false }, m, now).values()].every(x => x[0].weight === 40));
  assert.equal(days[0].ex[0].weight, 40);
});
test('кардио не попадает на силовую', () => {
  const now = new Date(2026, 11, 16), plan = schedule({ days: defaultDays(), week: [6], next: 0, log: [] }, new Date(2026, 11, 20), now);
  assert.deepEqual([...cardioPlan(cleanCardio(), plan, new Date(2026, 11, 20), now).keys()], ['2026-12-20']);
});
test('подходы в неделю по мышцам, старая программа обновляется', () => {
  const sum = ids => defaultDays().flatMap(d => d.ex).filter(e => ids.includes(e.id)).reduce((a, e) => a + e.sets, 0);
  assert.equal(sum(['bench', 'fly', 'press', 'incline']), 11); assert.equal(sum(['lateral', 'lateral2']), 8); assert.equal(sum(['rear', 'rear2']), 6); assert.equal(sum(['pushdown', 'pushdown2']), 6);
  assert.ok(sum(['pulldown', 'row', 'pulldown2', 'row2']) >= 12);
  const old = defaultDays(), set = (id, n) => { old.flatMap(d => d.ex).find(e => e.id === id).sets = n; };
  old[2].ex = old[2].ex.filter(e => e.id !== 'incline');
  Object.entries({ lateral: 3, lateral2: 2, pushdown: 2, row2: 5, rear2: 2, press: 4 }).forEach(([i, n]) => set(i, n));
  const up = cleanState({ pv: 5, days: old, log: [] }).days.flatMap(d => d.ex), want = defaultDays().flatMap(d => d.ex);
  assert.deepEqual(up.map(e => e.id), want.map(e => e.id));
  assert.equal(up.find(e => e.id === 'row2').sets, 5);
  assert.deepEqual(up.filter(e => e.id !== 'row2').map(e => e.sets), want.filter(e => e.id !== 'row2').map(e => e.sets));
  set('press', 3);
  assert.deepEqual(cleanState({ days: old, log: [] }).days[2].ex.map(e => e.sets).slice(0, 2), [3, 2]);
  assert.equal(cleanState({ pv: 6, days: old, log: [] }).days[2].ex[0].id, 'press');
});
test('цель: линия плана, прогноз и проверка данных', () => {
  const g = { from: 40, fromDate: 0, weight: 50, date: 100 };
  assert.equal(planned(g, 50), 45); assert.equal(planned(g, 999), 50);
  assert.deepEqual(cleanGoals({ a: g, b: { weight: 5 }, c: null }), { a: g });
  assert.deepEqual(cleanMarks({ a: [{ date: 2, weight: 5 }, { date: 1, weight: 4 }, { date: 1, weight: -4 }], b: 1 }), { a: [{ date: 1, weight: 4 }, { date: 2, weight: 5 }] });
  const st = { days: [{ id: 'a', ex: [{ ...ex, id: 'b' }] }], week: [1], next: 0, log: [], auto: false };
  assert.equal(expected(st, 'b', new Date(2027, 1, 1, 12).getTime(), new Date(2026, 11, 16)), 42.5);
});
test('старые тренажёры заменяются, история цела, посреди тренировки ничего не меняется', () => {
  const mk = () => ({ pv: 2, days: [{ id: 'a', name: 'А', ex: [{ id: 'triceps', name: 'Разгибание рук в тренажёре', sets: 2, weight: 20 }, { id: 'pullover', name: 'Моё', sets: 3 }] }],
    log: [{ date: 1, day: 'a', items: [{ id: 'triceps', name: 'x', weight: 20, reps: [10] }] }] });
  const r = cleanState(mk());
  assert.deepEqual(r.days[0].ex.map(e => e.id), ['pushdown', 'pullover']);
  assert.equal(r.days[0].ex[0].weight, null); assert.equal(r.log[0].items[0].id, 'triceps'); assert.equal(r.pv, 6);
  const d = cleanState({ ...mk(), draft: {} });
  assert.equal(d.days[0].ex[0].id, 'triceps'); assert.equal(d.pv, 2);
});
test('расписание обновляется, а своё остаётся', () => {
  const days = defaultDays(), up = x => cleanState({ pv: 3, days, log: [], ...x });
  const a = up({ week: [1, 2, 4, 5], cardio: { days: [6, 0], min: 25 } });
  assert.deepEqual(a.week, [2, 3, 5, 6]); assert.deepEqual(a.cardio.days, [0, 1]);
  assert.deepEqual(up({ pv: 4, week: [2, 4, 5, 6], cardio: { days: [0] } }).week, [2, 3, 5, 6]); assert.equal(a.cardio.min, 25);
  const b = up({ week: [1, 3], cardio: { days: [3] } });
  assert.deepEqual(b.week, [1, 3]); assert.deepEqual(b.cardio.days, [3]);
  assert.deepEqual(up({ pv: 5, week: [1, 2, 4, 5] }).week, [1, 2, 4, 5]);
});
test('версия в приложении и в sw.js совпадает', async () => {
  const { readFile } = await import('node:fs/promises'), read = f => readFile(new URL('../' + f, import.meta.url), 'utf8');
  assert.equal((await read('app.js')).match(/VERSION = (\d+)/)[1], (await read('sw.js')).match(/PREFIX \+ '(\d+)'/)[1]);
});
test('вводные и лёгкая неделя', () => {
  assert.deepEqual([0, 3, 4, 23, 24, 27, 28].map(phase), ['intro', 'intro', '', '', 'light', 'light', '']);
  assert.equal(setsFor({ sets: 4 }, 'intro'), 2); assert.equal(setsFor({ sets: 3 }, 'light'), 2); assert.equal(setsFor({ sets: 1 }, 'intro'), 1);
  const p = plan(ex, [{ ...it([10, 10, 10]), date: 0 }], 7 * DAY_MS, { ph: 'light' });
  assert.equal(p.weight, 35); assert.deepEqual(p.reps, [8, 8]);
  assert.equal(decide(ex, { ...it([12, 12], 'ok', 35), light: true }).weight, 40);
  assert.equal(decide(ex, { ...it([12, 12], 'pain', 35), light: true }).weight, 35);
  assert.equal(historyOf([{ date: 1, items: [{ id: 'b', light: true }] }], 'b').length, 0);
});
test('после лёгкой недели прогноз возвращается к обычному весу', () => {
  const days = defaultDays(); days.forEach(d => d.ex.forEach(e => e.weight = 40));
  const now = new Date(2026, 11, 16, 9), st = { days, week: [2, 3, 5, 6], next: 0, log: [], auto: true };
  const b = [...forecast(st, schedule(st, new Date(2027, 1, 28), now), now).values()].flat().filter(x => x.id === 'bench');
  const i = b.findIndex(x => x.ph === 'light');
  assert.ok(i > 0 && b[i].weight < b[i - 1].weight && b[i + 1].weight >= b[i - 1].weight && !b[i].up);
});
test('резкая прибавка', () => {
  assert.equal(tooBig(60, 40, 2.5), true); assert.equal(tooBig(42.5, 40, 2.5), false);
  assert.equal(tooBig(12.5, 10, 2.5), false); assert.equal(tooBig(50, undefined, 2.5), false);
});
