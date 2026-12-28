import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parse} from 'csv-parse/sync';
import {models, families, fx, benchmarks, scales, asOf} from '../src/data/aix.mjs';
import {reference} from '../src/data/aix-exchange.mjs';
import {estimate, defaults, hyDiscountAvailable, presets, changeUsage, sortRows, frontier, makeCsv, number}
  from '../src/components/AIx/pricing.mjs';
import {layout} from '../src/components/AIx/scatter.mjs';

const usage = presets['日常对话'];
// Fixed examples exercise the formulas independently of tomorrow's list prices.
const r = (input, output, read, write, extended) => ({input, output, read, write, extended});
const examples = {
  'claude-opus-5-6': {family: 'Claude', usd: r(4, 20, .2, 5, 8)},
  'claude-haiku-5-5': {family: 'Claude', usd: r(.1, .5, .01, .125, .2), above: 100000, long: r(.5, 2.5, .05, .625, 1)},
  'gpt-6.3-astra': {family: 'GPT', usd: r(8, 40, .4, 10, 20), above: 272000, long: r(16, 60, .8, 20, 40)},
  'gpt-6-luna': {family: 'GPT', usd: r(.1, .5, .01, .125, .25)},
  'gemini-4-carbon': {family: 'Gemini', usd: r(4, 20, .2)},
  'gemini-helium': {family: 'Gemini', usd: r(1.5, 7.5, .075)},
  'kimi-k3.1-pro': {family: 'Kimi', usd: r(2, 10, .2, 2, 4)},
  'qwen4-max': {family: 'Qwen', usd: r(1.5, 4.5, .075, 1.875, 3)},
  'MiniMax-M4': {family: 'MiniMax', usd: r(.8, 3.1, .05)},
  'deepseek-flash': {family: 'DeepSeek', usd: r(.3, 1.2, .006), current: {value: 40, task: 1.17},
    cny: {...r(2, 8, .04), offPeak: r(1, 4, .02)}},
  'deepseek-v4-pro': {family: 'DeepSeek', usd: r(1.32, 3.96, .044), archive: {value: 23}, eci: {value: 155.68}},
  'hy4': {family: 'HY', cny: r(6, 18, .3)},
  'hy4-flash': {family: 'HY', cny: r(.5, 2, .02)},
};
const calc = (id, quantity = {}, settings = {}) =>
  estimate({id, ...examples[id]}, {...usage, ...quantity}, {...defaults, ...settings});
const near = (actual, expected) => assert.ok(
  Math.abs(actual - expected) <= 1e-10 * Math.max(1, expected),
  'Got ' + actual + ', expected ' + expected,
);

test('each family has multiple models, price sources and comparable scores', () => {
  assert.equal(new Set(models.map(m => m.id)).size, models.length);
  for (const [name, family] of Object.entries(families)) {
    const entries = models.filter(m => m.family === name);
    assert.ok(entries.length >= 2 && entries.some(m => m.eci || m.current || m.archive));
    for (const m of entries) {
      assert.ok(m.usd || m.cny);
      for (const key of ['usd', 'cny'].filter(market => m[market])) {
        assert.ok(m[key].checked <= asOf);
        assert.equal(new URL(m.sources?.[key] ?? family[key]).protocol, 'https:');
        const r = m[key];
        assert.ok(r.read > 0 && r.input >= r.read && r.output > 0);
        assert.equal(Boolean(family.ttl), Boolean(r.extended && r.write));
      }
      for (const board of Object.keys(benchmarks)) {
        if (m[board]) assert.ok(m[board].value > scales[board].min && m[board].value < scales[board].max);
      }
      if (m.current) assert.ok(m.current.task > 0 && m.current.value > 0);
    }
  }
});

test('cached input, writes and uncached input never overlap or double bill', () => {
  const row = calc('claude-opus-5-6');
  assert.deepEqual(row.tokens, {input: 4000000, write: 1000000, read: 5000000, output: 2000000});
  near(row.effective, 2.2);
  near(row.total, 16 + 5 + 1 + 40);
  near(row.baseline, 80);
  near(calc('claude-opus-5-6', {}, {extended: true}).total, 65);
  near(calc('gpt-6.3-astra', {read: 0, write: 0}).total, 160);
  near(calc('gpt-6.3-astra', {read: 100, write: 0}).total, 84);
  near(calc('gpt-6.3-astra', {read: 0, write: 100}, {extended: true}).total, 280);
  near(calc('gemini-4-carbon', {write: 50}).total, 61);
  near(calc('kimi-k3.1-pro', {read: 0, write: 100}).total, 40);
  near(calc('qwen4-max', {}, {extended: true}).total, 18.375);
  near(calc('MiniMax-M4', {write: 50}).total, 10.45);
  assert.equal(changeUsage(usage, 'read', 96).write, 4);
  assert.equal(changeUsage(usage, 'write', 98).read, 2);
});

test('context thresholds use all prompt tokens and change the entire quote', () => {
  for (const [id, limit, short, long] of [
    ['gpt-6.3-astra', 272000, [8, 40, .4, 20], [16, 60, .8, 40]],
    ['claude-haiku-5-5', 100000, [.1, .5, .01, .2], [.5, 2.5, .05, 1]],
  ]) {
    for (const [input, expected] of [[limit, short], [limit + 1, long]]) {
      const row = calc(id, {input}, {extended: true});
      assert.deepEqual([row.input, row.output, row.read, row.write], expected);
    }
  }
  for (const [id, limit] of [['gemini-helium',4096], ['gpt-6-luna',1024], ['claude-opus-5-6',512], ['qwen4-max',1024]]) {
    const below = calc(id, {input: limit - 1});
    near(below.baseline, below.total);
    assert.equal(below.tokens.read + below.tokens.write, 0);
    assert.equal(calc(id, {input: limit}).tooShort, false);
  }
});

test('site price, currency conversion, peak and promotion are distinct', () => {
  const cn = {market: 'cny', currency: 'cny'};
  near(calc('deepseek-flash').total, 3.93);
  near(calc('deepseek-flash', {}, cn).total, 26.2);
  near(calc('deepseek-flash', {}, {...cn, offPeak: true}).total, 13.1);
  near(calc('deepseek-flash', {}, {currency: 'cny'}).total, 3.93 * fx.rate);
  near(calc('deepseek-flash', {}, {market: 'cny', exchange: 7}).total, 26.2 / 7);
  near(calc('gpt-6.3-astra', {}, {...cn, exchange: 7}).total, 124 * 7);
  near(calc('hy4', {}, {...cn, hyPromo: true}).total, (6 * 5 + .3 * 5 + 18 * 2) / (hyDiscountAvailable ? 2 : 1));
  near(calc('hy4-flash', {}, {...cn, hyPromo: true}).total, .5 * 5 + .02 * 5 + 2 * 2);
});

test('live and manual exchange rates agree across both quote directions, AA and CSV', () => {
  const date = '2026-12-29';
  const live = reference('cfets', date, 6.9, date);
  const auto = {...defaults, currency: 'cny', version: 'current', reference: live};
  const row = calc('deepseek-flash', {}, auto);
  near(row.total, 3.93 * 6.9);
  near(row.task, 1.17 * 6.9);
  near(calc('deepseek-flash', {}, {...auto, market: 'cny'}).total, 26.2);
  near(calc('deepseek-flash', {}, {...auto, market: 'cny', currency: 'usd'}).total, 26.2 / 6.9);
  const exportRow = (r, opts) => parse(makeCsv([r], usage, opts), {columns: true, bom: true})[0];
  const csv = exportRow(row, auto);
  assert.equal(csv.汇率参考日, date);
  assert.equal(csv.汇率来源, '中国外汇交易中心');
  assert.equal(csv.汇率链接, live.url);
  near(+csv.美元兑人民币, live.rate);
  near(+csv.预估总费用, row.total);
  near(+csv['AA 每任务成本'], row.task);

  // A user who explicitly kept yesterday's value stays in manual mode.
  const manual = {...auto, exchange: fx.rate};
  const fixed = calc('deepseek-flash', {}, manual);
  near(fixed.total, 3.93 * fx.rate);
  near(fixed.task, 1.17 * fx.rate);
  const custom = exportRow(fixed, manual);
  assert.equal(custom.汇率来源, '自定义');
  assert.equal(custom.汇率参考日, '');
  assert.equal(custom.汇率链接, '');
  near(+custom.美元兑人民币, fx.rate);
});

test('AA observed task costs do not depend on workload, and archives never fill current gaps', () => {
  const current = {version: 'current'};
  const archived = {version: 'archive'};
  assert.equal(calc('deepseek-v4-pro').score, 155.68);
  assert.equal(calc('deepseek-v4-pro', {}, current).score, null);
  assert.equal(calc('deepseek-v4-pro', {}, archived).score, 23);
  assert.equal(calc('hy4-flash').score, null);
  assert.equal(calc('hy4-flash', {}, archived).score, null);
  assert.equal(calc('deepseek-flash', {}, archived).task, null);
  near(calc('deepseek-flash', {count: 40000}, {...current, offPeak: true, currency: 'cny'}).task, 1.17 * fx.rate);
  for (const ascending of [true, false]) {
    const rows = [calc('deepseek-v4-pro'), calc('hy4-flash')];
    assert.equal(sortRows(rows, {key: 'score', ascending}).at(-1).score, null);
  }
});

test('frontier drops missing, equal-cost weaker, and more expensive equivalent options', () => {
  const rows = [[5, 20], [7, 20], [5, 30], [3, null], [2, 20], [9, 30], [8, 40]]
    .map(([total, score]) => ({total, score}));
  assert.deepEqual(frontier(rows, 'total'), [rows[4], rows[2], rows[6]]);
});

test('same-price GLM points retain their ECI heights even in a dense group', () => {
  // Freeze the original collision so daily price and benchmark updates cannot mask it.
  const rows = [
    ['GLM-5.3', 17.1, 156.81], ['GLM-5.4', 17.1, 157.52], ['Qwen4 Max', 17.25, 159.55],
    ['DeepSeek V4 Pro', 14.74, 155.68], ['Qwen4 35B', 1.05, 150.88], ['GPT-6.3 Astra', 124, 174.66],
  ].map(([name, total, score]) => ({id: name.toLowerCase(), name, family: name.split(/[- 0-9]/)[0], total, score}));
  const scale = {min: 150, max: 180, step: 5};
  for (const width of [266, 332, 550, 734]) {
    for (const data of [rows, rows.toReversed(), rows.slice(0, 2)]) {
      const {points, top, bottom} = layout(data, 'total', width, 216, scale);
      const [older, newer] = rows.slice(0, 2).map(row => points.find(p => p.row === row));
      assert.equal(newer.x, older.x);
      near(older.y - newer.y, .71 * (bottom - top) / (scale.max - scale.min));
      assert.ok(newer.areas.hit && older.areas.hit && newer.areas.hit !== older.areas.hit);
      assert.ok(newer.areas.nearby.includes(older.row.id) && older.areas.nearby.includes(newer.row.id));
      assert.equal(Boolean(newer.label), Boolean(older.label));
      if (width === 734) assert.ok(newer.label.y < older.label.y);
    }
  }
});

test('coincident markers stay on the same coordinates and expose all matching models', () => {
  const rows = ['One', 'Two', 'Three'].map(id => ({id, name: id, family: 'GLM', score: 156, total: 17}));
  const {points} = layout(rows, 'total', 332, 216, {min: 150, max: 180, step: 5});
  assert.ok(points.every(p => p.x === points[0].x && p.y === points[0].y));
  assert.equal(new Set(points.map(p => p.areas.hit)).size, rows.length);
  for (const p of points) assert.deepEqual(new Set(p.areas.nearby), new Set(rows.map(r => r.id)));
});

test('scatter positions follow the axes across full model lists, benchmarks and cost modes', () => {
  for (const [version, cost] of [['eci', 'total'], ['current', 'total'], ['current', 'task'], ['archive', 'total']]) {
    const scale = scales[version];
    for (const workload of Object.values(presets)) {
      const rows = models.map(m => estimate(m, workload, {...defaults, version}))
        .filter(row => row.score != null && row[cost] > 0);
      if (!rows.length) continue;
      for (const width of [332, 734]) {
        const {points, top, bottom, line} = layout(rows, cost, width, 216, scale);
        assert.equal(points.length, rows.length);
        for (const p of points) {
          near((bottom - p.y) / (bottom - top), (p.row.score - scale.min) / (scale.max - scale.min));
          if (p.best) assert.ok(line.some(([x, y]) => p.x === x && p.y === y));
        }
        const byCost = points.toSorted((a, b) => a.row[cost] - b.row[cost]);
        for (let i = 1; i < byCost.length; i++) {
          const a = byCost[i - 1], b = byCost[i];
          assert.ok(a.row[cost] === b.row[cost] ? a.x === b.x : a.x < b.x);
        }
      }
    }
  }
});

test('breakdowns reconcile at all settings and CSV has no missing numeric values', () => {
  for (const market of ['cny', 'usd']) for (const currency of ['usd', 'cny']) {
    for (const extended of [false, true]) for (const version of Object.keys(benchmarks)) {
      const opts = {...defaults, currency, market, extended, offPeak: true, hyPromo: true, version};
      for (const workload of Object.values(presets)) {
        const rows = models.map(m => estimate(m, workload, opts));
        for (const row of rows) {
          const sum = Object.entries(row.tokens).reduce((acc, [k,t]) => acc + row[k] * t / 1e6, 0);
          near(sum, row.total);
          assert.ok(row.total > 0);
        }
        const csv = makeCsv(rows, workload, opts);
        assert.ok(csv.includes(benchmarks[version].label));
        assert.equal(csv.split('\r\n').length, rows.length + 1);
        assert.doesNotMatch(csv, /NaN|undefined|Infinity/);
      }
    }
  }
  assert.ok(+number(.00000007, true) > 0);
});
