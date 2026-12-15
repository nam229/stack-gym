import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, plan, warmup, lower, cleanState, DAY_MS } from '../logic.js';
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
