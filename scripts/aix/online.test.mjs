import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import snapshot from '../../src/data/aix-daily.json' with {type: 'json'};
import {catalogFrom} from '../../src/data/aix.mjs';
import {checkContinuity, makeFeed, readFeed, withAnnotations} from '../../src/data/aix-feed.mjs';
import {providers, reference} from '../../src/data/aix-exchange.mjs';
import {eciFile, families} from '../../src/data/aix-sources.mjs';
import {defaults, estimate, makeCsv, presets} from '../../src/components/AIx/pricing.mjs';
import {updateFeed} from './online.mjs';

const day = '2099-01-05';
const tomorrow = '2099-01-06';
const stamp = d => d + 'T02:00:00.000Z';
const now = Date.parse(stamp(day));
const seed = {...snapshot, checked: day, issues: [], fx: reference('cfets', day, 6.9, day)};
const log = () => {};
const feed = () => makeFeed(structuredClone(seed), stamp(day));
const decode = input => readFeed(JSON.stringify(input), day);

async function tempFile(t) {
  const dir = await mkdtemp(join(tmpdir(), 'aix-online-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  return pathToFileURL(join(dir, 'aix.json'));
}

test('daily files round-trip live fields and exclude AA, supplements and editorial notes', () => {
  const next = decode(feed());
  checkContinuity(next, seed);
  for (const m of next.models) {
    for (const k of ['current', 'archive', 'supplement', 'note', 'badge']) assert.ok(!(k in m));
  }
  assert.deepEqual(withAnnotations(next, seed).models, seed.models);
  const changed = next.models.find(m => seed.models.some(row => row.id === m.id && row.current));
  changed.revision = 'Another revision';
  const after = withAnnotations(next, seed).models.find(m => m.id === changed.id);
  assert.equal(after.current, undefined);
  assert.equal(after.archive, undefined);
});

test('bad sources, unexpected data, impossible prices and future dates are rejected', () => {
  for (const damage of [
    f => f.schema++,
    f => {f.generatedAt = stamp(tomorrow);},
    f => {f.checked = '2098-02-30';},
    f => {f.fx.rate = 0.14;},
    f => {f.models[0].current = {value: 88};},
    f => {f.models[0].id = '=SUM(A1)';},
    f => {f.models[0].usd.read = -4;},
    f => {f.models[0].usd.offPeak = {};},
    f => {f.models[0].eci = {value: 60, low: 65, high: 67};},
    f => {f.models.find(m => m.family === 'Qwen').sources = {usd: 'https://example.com/bad'};},
    f => {f.models.push(f.models[0]);},
    f => {f.models = f.models.filter(m => m.family !== 'HY');},
  ]) {
    const broken = feed();
    damage(broken);
    assert.throws(() => decode(broken), /线上数据|汇率/);
  }
});

test('an apparently newer download cannot silently remove a model, region or most ECI scores', () => {
  for (const damage of [
    f => f.models.pop(),
    f => {delete f.models.find(m => m.cny && m.usd).cny;},
    f => f.models.forEach(m => {delete m.eci;}),
    f => {f.eciDate = '2000-01-01';},
    f => {f.models[0].usd.checked = '2000-01-01';},
  ]) {
    const candidate = feed();
    damage(candidate);
    assert.throws(() => checkContinuity(candidate, seed), /线上数据/);
  }
});

test('same-day local parity replaces a published fallback, then a repeat is byte-stable', async t => {
  const file = await tempFile(t);
  const old = feed();
  old.generatedAt = new Date(now - 1000).toISOString();
  old.fx = reference('ecb', day, 6.74, day);
  await writeFile(file, JSON.stringify(old));
  const requests = [];
  const run = time => updateFeed(file, {seed, log, now: time, read: async url => requests.push(url)});
  const fresh = await run(now);
  assert.deepEqual(fresh.fx, seed.fx);
  const raw = await readFile(file, 'utf8');
  assert.equal(JSON.parse(raw).fx.rate, 6.9);
  assert.deepEqual(await run(now + 3600000), fresh);
  assert.equal(await readFile(file, 'utf8'), raw);
  assert.deepEqual(requests, []);
});

test('a release can publish without scores, keep its first date and gain a score on the next run', async t => {
  const file = await tempFile(t);
  const slim = structuredClone(seed);
  const known = slim.models.find(m => m.family === 'GLM');
  for (const m of slim.models) delete m.eci;
  known.eci = {value: 149};
  const id = 'glm-98.1-fixture';
  const run = target => updateFeed(file, {seed: slim, log, now: Date.parse(stamp(target)), read: async url => {
    if (url === families.GLM.usd) return '<h2>Latest Models</h2>per 1M tokens<table>' +
      '<tr><th>Model</th><th>Input</th><th>Cached Input</th><th>Cached Input Storage</th><th>Output</th></tr>' +
      '<tr><td>GLM-98.1-Fixture</td><td>$1</td><td>$0.1</td><td>Free</td><td>$4</td></tr></table>';
    if (url === providers.cfets.data) return JSON.stringify({head: {rep_code: '200'}, data: {lastDate: target},
      records: [{vrtEName: 'USD/CNY', price: '6.91'}]});
    if (url === eciFile) return 'Model,Organization,eci\n' + known.name + ',Z.ai (Zhipu AI),151\n' +
      (target === tomorrow ? 'GLM-98.1-Fixture,Z.ai (Zhipu AI),191.2' : '');
    throw new Error('offline');
  }});
  const first = await run(day);
  assert.equal(first.models.find(m => m.id === id).eci, undefined);
  assert.equal(first.models.find(m => m.id === id).firstSeen, day);
  assert.ok(first.issues.length);
  assert.deepEqual(first.models[0].usd, seed.models[0].usd);
  const second = await run(tomorrow);
  const catalog = catalogFrom(withAnnotations(second, slim));
  const added = catalog.models.find(m => m.id === id);
  assert.equal(added.firstSeen, day);
  assert.ok(catalog.recentlyAdded.has(id));
  assert.equal(added.eci.value, 191.2);
  assert.equal(added.current, undefined);
  assert.ok(catalog.scales.eci.max > added.eci.value);
  assert.equal(catalog.benchmarks.eci.date, tomorrow);
  assert.equal(catalog.hyDiscountAvailable, false);
  const options = {...defaults, currency: 'cny', catalog};
  const usage = presets['日常对话'];
  const row = estimate(added, usage, options);
  assert.equal(row.input, 6.91);
  assert.equal(row.score, 191.2);
  const exported = makeCsv([row], usage, options);
  assert.ok(exported.includes(tomorrow) && exported.includes(id) && exported.includes('191.2'));
});

test('a complete outage or a corrupt prior file cannot overwrite the last published data', async t => {
  const file = await tempFile(t);
  const original = JSON.stringify(feed());
  await writeFile(file, original);
  const offline = () => updateFeed(file, {seed, log, now: Date.parse(stamp(tomorrow)),
    read: async () => {throw new Error('offline');}});
  await assert.rejects(offline(), /保留原快照/);
  assert.equal(await readFile(file, 'utf8'), original);
  await writeFile(file, '{');
  await assert.rejects(offline());
  assert.equal(await readFile(file, 'utf8'), '{');
});
