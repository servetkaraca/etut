import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mean, stdev, requiredObservations, elementStats, studyResults,
  taktTime, autoAssign, lineBalance, clock, fmt, toCsv, toNum,
} from '../calc.js';

const near = (actual, expected, eps = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < eps, `${actual} ≈ ${expected}`);

test('ortalama ve örneklem standart sapması', () => {
  near(mean([2, 4, 6]), 4);
  near(stdev([2, 4, 4, 4, 5, 5, 7, 9]), 2.138089935);
  assert.equal(stdev([5]), 0);
});

test('gerekli gözlem sayısı: 40 katsayılı formül', () => {
  // x = 10,11,9,10,10 → n=5, Σx=50, Σx²=502 → n' = (40·√(2510−2500)/50)² = 6,4 → 7
  assert.equal(requiredObservations([10, 11, 9, 10, 10]), 7);
  assert.equal(requiredObservations([10, 10, 10]), 0);
  assert.equal(requiredObservations([10]), null);
});

test('öğe istatistiği: performans ve tolerans payı, hariç tutulan okuma', () => {
  const readings = [{ sec: 10 }, { sec: 12 }, { sec: 11 }, { sec: 50, excluded: true }];
  const s = elementStats(readings, { rating: 110, allowance: 15, frequency: 2 });
  assert.equal(s.n, 3);
  near(s.observed, 11);
  near(s.normal, 12.1);
  near(s.standard, 13.915);
  near(s.perUnit, 27.83);
});

test('aykırı okuma işaretlenir ama otomatik hariç tutulmaz', () => {
  const readings = [10, 10.2, 9.9, 10.1, 10, 9.8, 10.1, 10, 25].map((sec) => ({ sec }));
  const s = elementStats(readings);
  assert.equal(s.readings.filter((r) => r.outlier).length, 1);
  assert.equal(s.readings.at(-1).outlier, true);
  assert.equal(s.n, 9);
});

test('etüt sonucu: döngü standart süresi ve saatlik adet', () => {
  const study = {
    allowance: 10,
    elements: [
      { id: 'a', name: 'Al', rating: 100, frequency: 1 },
      { id: 'b', name: 'Tak', rating: 120, frequency: 1 },
    ],
    observations: [
      { id: 1, el: 'a', cycle: 1, ms: 5000 }, { id: 2, el: 'b', cycle: 1, ms: 10000 },
      { id: 3, el: 'a', cycle: 2, ms: 5000 }, { id: 4, el: 'b', cycle: 2, ms: 10000 },
    ],
  };
  const r = studyResults(study);
  near(r.cycleStandard, 5 * 1.1 + 12 * 1.1);
  near(r.unitsPerHour, 3600 / 18.7);
  assert.equal(r.cycles, 2);
  assert.equal(r.enough, true);
});

test('takt süresi', () => {
  near(taktTime(450, 900), 30);
  assert.equal(taktTime(450, 0), 0);
});

test('otomatik dağıtım sırayı korur ve taktı aşmaz', () => {
  const tasks = [10, 15, 8, 20, 5, 12].map((sec, i) => ({ name: `G${i}`, sec }));
  const assigned = autoAssign(tasks, 30);
  assert.deepEqual(assigned.map((t) => t.station), [1, 1, 2, 2, 3, 3]);
});

test('hat dengeleme metrikleri', () => {
  const tasks = [
    { sec: 20, station: 1 }, { sec: 10, station: 1 },
    { sec: 25, station: 2 },
    { sec: 15, station: 3 },
  ];
  const r = lineBalance(tasks, { availableMin: 450, demand: 900 }); // takt 30
  assert.equal(r.count, 3);
  assert.equal(r.cycle, 30);
  assert.equal(r.bottleneck, 1);
  near(r.efficiency, 70 / 90);
  assert.equal(r.minStations, 3);
  assert.equal(r.outputPerShift, 900);
  assert.equal(r.meetsDemand, true);
  near(r.smoothness, Math.sqrt(0 + 25 + 225));
});

test('taktı aşan istasyon raporlanır', () => {
  const r = lineBalance([{ sec: 40, station: 1 }, { sec: 10, station: 2 }], { availableMin: 450, demand: 900 });
  assert.deepEqual(r.overTakt, [1]);
  assert.equal(r.meetsDemand, false);
});

test('biçimlendirme ve CSV', () => {
  assert.equal(clock(64300), '01:04,3');
  assert.equal(fmt(12.345, 2), '12,35');
  const csv = toCsv([['Öğe', 'Süre'], ['Vida; tak', 1.5]]);
  assert.ok(csv.startsWith('﻿'));
  assert.ok(csv.includes('"Vida; tak";1,500'));
});

test('virgüllü sayılar (Türkçe klavye) doğru okunur', () => {
  assert.equal(toNum('12,5'), 12.5);
  assert.equal(toNum('7.25'), 7.25);
  assert.equal(toNum('', 100), 100);
  assert.equal(toNum('abc', 1), 1);
  const study = {
    allowance: '10,5',
    elements: [{ id: 'a', name: 'Al', rating: '105,5', frequency: '0,5' }],
    observations: [{ id: 1, el: 'a', cycle: 1, ms: 10000 }, { id: 2, el: 'a', cycle: 2, ms: 10000 }],
  };
  const r = studyResults(study);
  near(r.elements[0].normal, 10.55);
  near(r.cycleStandard, 10.55 * 1.105 * 0.5);
  const line = lineBalance([{ sec: '12,5', station: '1' }, { sec: '7,5', station: '2' }], { availableMin: 450, demand: 900 });
  near(line.work, 20);
});
