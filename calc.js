// Etüt — hesaplama modülü. Saf fonksiyonlar: tarayıcıda ve Node testlerinde aynı kod çalışır.
// Tüm süreler aksi belirtilmedikçe SANİYE cinsindendir.

/** "12,5", "12.5" veya 12.5 → 12.5; boş/geçersiz → fallback. Türkçe klavyede virgül kullanılır. */
export function toNum(value, fallback = 0) {
  if (value == null || String(value).trim() === '') return fallback;
  const n = Number(String(value).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
}

export function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

export function mean(values) {
  return values.length ? sum(values) / values.length : 0;
}

/** Örneklem standart sapması (n-1). */
export function stdev(values) {
  if (values.length < 2) return 0;
  const m = mean(values);
  return Math.sqrt(sum(values.map((v) => (v - m) ** 2)) / (values.length - 1));
}

/**
 * Gerekli gözlem sayısı (klasik iş etüdü formülü):
 *   n' = ( (z/k) · √(nΣx² − (Σx)²) / Σx )²
 * Varsayılan z = 2, k = 0,05 → "%95 güven, ±%5 hata" (ders kitaplarındaki 40 katsayısı).
 */
export function requiredObservations(values, { z = 2, k = 0.05 } = {}) {
  const n = values.length;
  const sx = sum(values);
  if (n < 2 || sx <= 0) return null;
  const sxx = sum(values.map((v) => v * v));
  const inner = Math.max(0, n * sxx - sx * sx);
  return Math.ceil(((z / k) * Math.sqrt(inner) / sx) ** 2);
}

/**
 * Bir iş öğesinin istatistikleri.
 * readings: [{ sec, excluded }] — hariç tutulanlar hesaba girmez.
 * rating: performans değerlendirmesi (%), allowance: tolerans payı (%), frequency: birim başına tekrar.
 */
export function elementStats(readings, { rating = 100, allowance = 0, frequency = 1 } = {}) {
  const used = readings.filter((r) => !r.excluded).map((r) => r.sec);
  const m = mean(used);
  const sd = stdev(used);
  const observed = m;
  const normal = observed * (rating / 100);
  const standard = normal * (1 + allowance / 100);
  const flagged = readings.map((r) => ({
    ...r,
    outlier: used.length >= 5 && sd > 0 && Math.abs(r.sec - m) > 2 * sd,
  }));
  return {
    n: used.length,
    total: readings.length,
    mean: m,
    sd,
    cv: m > 0 ? sd / m : 0,
    min: used.length ? Math.min(...used) : 0,
    max: used.length ? Math.max(...used) : 0,
    observed,
    normal,
    standard,
    perUnit: standard * frequency,
    required: requiredObservations(used),
    readings: flagged,
  };
}

/** Bir etüdün tamamının sonucu. */
export function studyResults(study) {
  const allowance = toNum(study.allowance, 0);
  const elements = study.elements.map((element) => {
    const readings = study.observations
      .filter((o) => o.el === element.id)
      .map((o) => ({ id: o.id, cycle: o.cycle, sec: o.ms / 1000, excluded: !!o.excluded }));
    return {
      ...element,
      ...elementStats(readings, {
        rating: toNum(element.rating, 100),
        allowance,
        frequency: toNum(element.frequency, 1),
      }),
    };
  });
  const cycleObserved = sum(elements.map((e) => e.observed * toNum(e.frequency, 1)));
  const cycleNormal = sum(elements.map((e) => e.normal * toNum(e.frequency, 1)));
  const cycleStandard = sum(elements.map((e) => e.perUnit));
  const required = elements.map((e) => e.required).filter((r) => r != null);
  const minN = elements.length ? Math.min(...elements.map((e) => e.n)) : 0;
  return {
    elements,
    cycleObserved,
    cycleNormal,
    cycleStandard,
    unitsPerHour: cycleStandard > 0 ? 3600 / cycleStandard : 0,
    cycles: minN,
    maxRequired: required.length ? Math.max(...required) : null,
    enough: required.length === elements.length && elements.every((e) => e.required <= e.n),
  };
}

/** Takt süresi (sn/adet). availableMin: vardiyadaki net çalışma süresi (dk), demand: vardiya talebi (adet). */
export function taktTime(availableMin, demand) {
  return availableMin > 0 && demand > 0 ? (availableMin * 60) / demand : 0;
}

/**
 * Görevleri sırayı koruyarak istasyonlara dağıtır (sıra = öncelik sırası kabul edilir).
 * Bir istasyonun yükü takt süresini aşacaksa yeni istasyona geçilir.
 */
export function autoAssign(tasks, takt) {
  let station = 1;
  let load = 0;
  return tasks.map((task) => {
    const sec = toNum(task.sec, 0);
    if (takt > 0 && load > 0 && load + sec > takt + 1e-9) {
      station += 1;
      load = 0;
    }
    load += sec;
    return { ...task, station };
  });
}

/** Hat dengeleme metrikleri. tasks: [{ name, sec, station }] */
export function lineBalance(tasks, { availableMin = 0, demand = 0 } = {}) {
  const takt = taktTime(availableMin, demand);
  const byStation = new Map();
  for (const task of tasks) {
    const no = Math.max(1, Math.round(toNum(task.station, 1)));
    if (!byStation.has(no)) byStation.set(no, []);
    byStation.get(no).push(task);
  }
  const stations = [...byStation.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([no, list]) => ({ no, tasks: list, load: sum(list.map((t) => toNum(t.sec, 0))) }));
  const work = sum(stations.map((s) => s.load));
  const cycle = stations.length ? Math.max(...stations.map((s) => s.load)) : 0;
  const count = stations.length;
  const efficiency = count && cycle ? work / (count * cycle) : 0;
  const bottleneck = stations.find((s) => s.load === cycle) || null;
  return {
    takt,
    stations,
    work,
    cycle,
    count,
    efficiency,
    balanceDelay: count ? 1 - efficiency : 0,
    smoothness: Math.sqrt(sum(stations.map((s) => (cycle - s.load) ** 2))),
    minStations: takt > 0 ? Math.ceil(work / takt - 1e-9) : null,
    outputPerShift: cycle > 0 ? Math.floor((availableMin * 60) / cycle) : 0,
    meetsDemand: takt > 0 ? cycle <= takt + 1e-9 : null,
    overTakt: takt > 0 ? stations.filter((s) => s.load > takt + 1e-9).map((s) => s.no) : [],
    bottleneck: bottleneck ? bottleneck.no : null,
  };
}

/** Türkçe sayı biçimi: 12,34 */
export function fmt(value, digits = 2) {
  if (value == null || !Number.isFinite(value)) return '–';
  return value.toLocaleString('tr-TR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function pct(value, digits = 1) {
  return value == null || !Number.isFinite(value) ? '–' : `%${fmt(value * 100, digits)}`;
}

/** Kronometre gösterimi: 01:04,3 */
export function clock(ms) {
  const safe = Math.max(0, ms);
  const totalTenths = Math.floor(safe / 100);
  const minutes = Math.floor(totalTenths / 600);
  const seconds = Math.floor((totalTenths % 600) / 10);
  const tenths = totalTenths % 10;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')},${tenths}`;
}

/** Excel (Türkçe) uyumlu CSV: noktalı virgül ayraç, BOM. */
export function toCsv(rows) {
  const cell = (v) => {
    const s = typeof v === 'number' ? fmt(v, 3) : String(v ?? '');
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + rows.map((row) => row.map(cell).join(';')).join('\r\n');
}
