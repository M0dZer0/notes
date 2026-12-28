import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm, writeFile, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {families, eciFile} from '../../src/data/aix-sources.mjs';
import {beijingDay, providers, reference, rateDue, latestRate} from '../../src/data/aix-exchange.mjs';
import {centralParity, eciScores, exchange, mergePrices, refresh} from './sync.mjs';
import {validPrice} from '../../src/data/aix-feed.mjs';
import {readers, qwenIds, qwenSheet} from './prices.mjs';
import {update} from './update.mjs';

const day = '2026-12-28', yesterday = '2026-12-27';
const rate = {input: 1, output: 4, read: 0.1};
const quote = {...rate, checked: yesterday};
const glm = {id: 'glm-5.4', family: 'GLM', name: 'GLM-5.4', usd: quote, cny: quote, eci: {value: 150}};
const initial = {checked: yesterday, eciDate: yesterday, issues: [],
  fx: reference('cfets', yesterday, 6.8, day), models: [glm]};
const csv = (...rows) => ['Model,Organization,eci,eci_ci_low,eci_ci_high', ...rows].join('\n');
const xml = "<Cube time='2026-12-24'><Cube currency='CNY' rate='7.14'/><Cube currency='USD' rate='1.05'/></Cube>";
const table = rows => '<table>' + rows.map(row =>
  '<tr><td>' + row.join('</td><td>') + '</td></tr>').join('') + '</table>';
const glmPage = '<h2>Latest Models</h2>Prices per 1M tokens.' + table([
  ['Model', 'Input', 'Cached Input', 'Cached Input Storage', 'Output'],
  ['GLM-5.4', '$1.2', '$0.12', 'Free', '$4.8'], ['GLM-6', '$2', '$0.2', 'Free', '$8'],
]);
const sample = async url => {
  if (url === eciFile) return csv('GLM-5.4,Z.ai (Zhipu AI),151,149,154');
  if (url === providers.ecb.data) return xml;
  if (url === families.GLM.usd) return glmPage;
  throw new Error('source unavailable');
};

test('Beijing midnight, ECB cross-rate and invalid numbers', () => {
  assert.equal(beijingDay(Date.parse('2026-12-27T15:59:59Z')), yesterday);
  assert.equal(beijingDay(Date.parse('2026-12-27T16:00:00Z')), day);
  assert.equal(exchange(xml, day).rate, 6.8);
  assert.throws(() => exchange(xml.replace('USD', 'GBP'), day));
  assert.throws(() => exchange(xml, '2026-12-01'));
});

test('daily refresh admits an unscored release, updates scores independently and retains a failed region', async () => {
  const prior = structuredClone(initial);
  const next = await refresh(prior, {day, fetchText: sample});
  assert.deepEqual(prior, initial);
  assert.equal(next.models.length, 2);
  const [existing, added] = next.models;
  assert.deepEqual(existing.usd, {input: 1.2, output: 4.8, read: 0.12, checked: day});
  assert.deepEqual(existing.cny, quote);
  assert.deepEqual(existing.eci, {value: 151, low: 149, high: 154});
  assert.equal(added.firstSeen, day);
  assert.equal(added.id, 'glm-6');
  assert.equal(added.eci, undefined);
  assert.equal(added.cny, undefined);
  assert.ok(next.issues.some(i => i.message === 'GLM 中国站'));
  const again = await refresh(next, {day, fetchText: sample});
  assert.deepEqual(again, next);
  const later = await refresh(again, {day: '2026-12-29', fetchText: async url => url === eciFile
    ? csv('GLM-5.4,Z.ai (Zhipu AI),152,149,153', 'GLM-6,Z.ai (Zhipu AI),166,160,170') : sample(url)});
  assert.equal(later.models[1].eci.value, 166);
  assert.equal(later.models[1].firstSeen, day);
});

test('ECI matching requires an unambiguous vendor and revision, with no previous release substitution', () => {
  const models = [glm,
    {id: 'hy4-flash', family: 'HY', name: 'Hy4.1 Flash', revision: 'Hy4.1 Flash'},
    {id: 'deepseek-flash', family: 'DeepSeek', name: 'DeepSeek V4.1 Flash', revision: 'DeepSeek-V4.1-Flash-1214'},
    {id: 'hy4', family: 'HY', name: 'Hy4'},
  ];
  const scores = eciScores(csv('GLM-5.4,Alibaba,100,98,102', 'GLM-5.4,Z.ai (Zhipu AI),149,140,155',
    'Tencent Hy4 Flash,Tencent,145,142,147', 'DeepSeek V4.1 Flash 1017,DeepSeek,160,150,170',
    'DeepSeek V4.1 Flash,DeepSeek,150,140,160', 'Tencent Hy4,Tencent,163,160,166',
    'Tencent Hy4,Tencent,164,160,170'), models);
  assert.deepEqual([...scores.keys()], ['glm-5.4']);
  assert.equal(scores.get('glm-5.4').value, 149);
  assert.throws(() => eciScores('unexpected schema', models));
  assert.throws(() => eciScores(csv('GLM-5.4,Z.ai (Zhipu AI),,140,155'), models));
});

test('when the index is unusable its whole snapshot stays together; a full outage never replaces the data', async () => {
  const previous = structuredClone(initial);
  const next = await refresh(previous, {day, fetchText: async url => url === eciFile ? '<html>offline</html>' : sample(url)});
  assert.equal(next.eciDate, yesterday);
  assert.deepEqual(next.models[0].eci, glm.eci);
  assert.equal(next.models[0].usd.checked, day);
  assert.ok(next.issues.some(i => i.message === 'Epoch ECI'));
  await assert.rejects(refresh(previous, {day, fetchText: async () => {throw new Error('offline');}}), /保留原快照/);
  assert.deepEqual(previous, initial);
});

test('alias changes cannot mix old scores or regional prices into a new version', () => {
  const old = {id: 'hy4-flash', family: 'HY', name: 'Hy4 Flash', revision: 'Hy4 Flash', usd: quote,
    cny: quote, current: {value: 36}, archive: {value: 35}, eci: {value: 148}, supplement: {}, note: 'old'};
  const entry = market => ({family: 'HY', market, url: families.HY[market],
    item: {id: old.id, name: 'Hy4.1 Flash', revision: 'Hy4.1 Flash', rate}});
  const warnings = [];
  const partial = mergePrices([old], [entry('usd')], day, v => warnings.push(v));
  assert.deepEqual(partial.models, [old]);
  assert.ok(warnings.length);
  const {models: [updated]} = mergePrices([old], [entry('usd'), entry('cny')], day, assert.fail);
  assert.equal(updated.revision, 'Hy4.1 Flash');
  for (const field of ['current', 'archive', 'eci', 'note', 'supplement']) assert.equal(updated[field], undefined);
});

test('unknown, conflicting, incomplete and anomalous tariffs do not overwrite prices', () => {
  const entry = input => ({family: 'GLM', market: 'usd', url: families.GLM.usd,
    item: {id: glm.id, name: glm.name, rate: {...rate, input}}});
  for (const entries of [[entry(0)], [entry(500)], [entry(NaN)], [entry(1), entry(2)]]) {
    const result = mergePrices([glm], entries, day, () => {});
    assert.equal(result.checkedQuotes, 0);
    assert.deepEqual(result.models, [glm]);
  }
  assert.equal(validPrice('GPT', {id: 'gpt-9', name: 'GPT-9', rate}), false);
  assert.equal(validPrice('GLM', {id: '=test', name: 'GLM-6', rate}), false);
  assert.deepEqual(readers.GLM(glmPage.replace('Cached Input', 'New column'), 'usd'), []);
});

test('OpenAI and Claude retain both context tiers, TTL prices and the threshold', () => {
  const pair = (short, long) => 'Short $' + short + ' Long $' + long;
  const header = ['Model', 'Input', 'Output', 'Cached input', '30m write', '12h write'];
  const gpt = table([['', 'Prompt caching'], header, ['gpt-7-test', pair(1, 2), pair(5, 8),
    pair(.05, .1), pair(1.25, 2.5), pair(2.5, 5)]]);
  const [g] = readers.GPT('up to 300,000 input tokens, including cached input' +
    '<div id="content-switcher-latest-pricing"><div data-value="fast">' + gpt.replace('test', 'other') +
    '</div><div data-value="standard">' + gpt + '</div></div>');
  assert.equal(g.id, 'gpt-7-test');
  assert.equal(g.above, 300000);
  assert.equal(g.long.extended, 5);
  assert.equal(g.rate.read, .05);
  const standard = ['$5 / MTok', '$1.25 / MTok', '$2 / MTok', '$0.1 / MTok'];
  const [c] = readers.Claude(table([['Model'], ['Name', 'Input', 'Output', '5m writes', '1h writes', 'Hits and refreshes'],
    ['Claude Haiku 7.1', '$1 / MTokfor prompts up to 200,000 tokens', ...standard],
    ['$2 / MTokfor prompts over 200,000 tokens', ...standard]]));
  assert.equal(c.id, 'claude-haiku-7-1');
  assert.equal(c.rate.write, 1.25);
  assert.equal(c.long.input, 2);
  assert.equal(c.above, 200000);
});

test('Gemini selects the paid standard tier, excludes audio, and respects the announced write date', () => {
  const md = 'cache writes on all Gemini 4 models cost 1.25x\n## Gemini Test {#gemini-4-test}\nStandard\n' +
    table([['Feature', 'Free', 'Paid Tier, per 1M tokens in USD'], ['Input price', 'Free', '$2'],
      ['Output price', 'Free', '$10'], ['Context caching price', 'Free', '$0.1 Implicit caching only']]);
  assert.equal(readers.Gemini(md, 'usd', day)[0].rate.write, undefined);
  assert.equal(readers.Gemini(md, 'usd', '2027-01-12')[0].rate.write, 2.5);
  assert.equal(readers.Gemini(md.replace('4-test', '4-audio'), 'usd', day).length, 0);
});

test('Kimi literal DocTable and MiniMax official prices exclude accelerated variants', () => {
  const titles = ['Model', 'Input', 'Output', 'Cached Input', '5m writes', '1h writes'];
  const columns = titles.map(t => '{title:`' + t + '`}').join(',');
  const row = '[_jsx(a,{children:`kimi-k4`}),`$1 / MTok`,`$4 / MTok`,`$0.1 / MTok`,`$1 / MTok`,`$2 / MTok`]';
  const html = 'DocTable,{columns:[' + columns + '],rows:[' + row + ',' + row.replace('k4', 'k4-highspeed') + ']})';
  const result = readers.Kimi(html, 'usd');
  assert.equal(result.length, 1);
  assert.equal(result[0].rate.extended, 2);
  assert.deepEqual(readers.Kimi(html, 'cny'), []);
  const mm = '<h3>Official Models</h3>' + table([['Model', 'Input $ / M tokens', 'Output $ / M tokens', 'Prompt caching Read $ / M tokens'],
    ['MiniMax-M5', '1', '4', '0.1'], ['MiniMax-M5-Highspeed', '2', '8', '0.1']]);
  assert.deepEqual(readers.MiniMax(mm, 'usd').map(m => m.id), ['MiniMax-M5']);
});

test('DeepSeek reads the actual off-peak price and the exact API redirect version', () => {
  const doc = table([['MODEL', 'deepseek-flash'], ['MODEL VERSION', 'DeepSeek-V5-Flash-0101'],
    ['1M INPUT TOKENS (CACHE HIT)', 'OFF-PEAK', '$0.1'], ['PEAK', '$0.4'],
    ['1M INPUT TOKENS (CACHE MISS)', 'OFF-PEAK', '$1'], ['PEAK', '$2'],
    ['1M OUTPUT TOKENS', 'OFF-PEAK', '$4'], ['PEAK', '$9']]);
  const [m] = readers.DeepSeek(doc);
  assert.equal(m.revision, 'DeepSeek-V5-Flash-0101');
  assert.deepEqual(m.rate.offPeak, rate);
  assert.equal(m.rate.output, 9);
});

test('Qwen discovers model sheets and separates Singapore / Beijing from global and batch', () => {
  const link = id => '[' + id + '](https://docs.qwencloud.com/models/' + id.replaceAll('.', '-') + '.md)';
  const index = ['qwen5-70b', 'qwen5-image', 'qwen4.2-70b', 'qwen5-70b', 'qwen3.8-max'].map(link).join('\n');
  assert.deepEqual(qwenIds(index), ['qwen5-70b', 'qwen4.2-70b']);
  const doc = '# qwen5-70b\n<Tab title="Singapore">International' + table([
    ['Billing Item', 'Price (USD)', 'Unit'],
    ...[['Input', '1'], ['Output', '5'], ['Explicit cache hit', '0.1'], ['Explicit cache creation (5m)', '1.25'],
      ['Explicit cache creation (1h)', '2']].map(r => [...r, 'Per 1M tokens']),
  ]) + '</Tab>';
  assert.equal(qwenSheet(doc, 'usd')[0].rate.extended, 2);
  assert.deepEqual(qwenSheet(doc, 'cny'), []);
  const flagship = '<h2>Qwen5-Max prices</h2>' + table([['Billing item', 'Singapore (International)', 'Global'],
    ['Input', '$1', '$2'], ['Output', '$4', '$5'], ['Cache write (5m)', '$1.25'], ['Cache write (1h)', '$2'],
    ['Explicit / implicit cache read', '$0.1']]);
  assert.equal(readers.Qwen(flagship, 'usd')[0].rate.input, 1);
});

test('HY maps a renamed API alias by the official model label in the intended region only', () => {
  const doc = '【Singapore】' + table([['Model Name', 'Model (API Parameter)', 'Condition', 'Peak',
    'Input USD / million', 'Output USD / million', 'Cache USD / million', 'Write 5min', 'Write 1h'],
    ['Hy4.2 flash', 'hy4-flash', '-', '-', '1', '4', '0.1', '-', '-']]);
  const [h] = readers.HY(doc, 'usd');
  assert.equal(h.revision, 'Hy4.2 Flash');
  assert.equal(h.id, 'hy4-flash');
  assert.deepEqual(readers.HY(doc, 'cny'), []);
});

test('HY retries the official HTML on Markdown 404 and uses only the Singapore USD tab', async () => {
  const prices = value => table([['Model Name', 'Model (API Parameter)', 'Condition', 'Peak',
    'Input USD / million', 'Output USD / million', 'Cache USD / million', 'Write 5min', 'Write 1h'],
    ['Hy4', 'hy4', '-', '-', value, '2.501', '0.042', '-', '-']]);
  const html = '<h2>Language models</h2><div class="tse-tabs"><div class="tse-tabs__bar">' +
    '<div class="tse-tabs__item-label">Guangzhou</div><div class="tse-tabs__item-label">Singapore</div></div>' +
    '<div class="tse-tabs__cont is-active">' + prices('1.4') + '</div>' +
    '<div class="tse-tabs__cont">' + prices('0.834') + '</div></div>';
  assert.deepEqual(readers.HY(html.replace('Singapore', 'Tokyo'), 'usd'), []);
  assert.deepEqual(readers.HY(html.replace('Guangzhou', 'Singapore'), 'usd'), []);
  assert.deepEqual(readers.HY(html.replaceAll('USD', 'CNY'), 'usd'), []);
  const china = '【广州】' + table([['模型名称', '调用参数', '条件', '峰谷', '输入元/百万', '输出元/百万',
    '缓存命中元/百万', '写入5min', '写入1h'], ['Hy4', 'hy4', '-', '-', '6', '18', '0.3', '-', '-']]);
  const prior = {...initial, checked: day, fx: reference('cfets', day, 6.8, day),
    issues: [{source: 'HY', message: 'HY 国际站'}],
    models: [{id: 'hy4', family: 'HY', name: 'Hy4', revision: 'Hy4', usd: quote, cny: quote}]};
  const urls = [];
  const next = await refresh(prior, {day, retry: true, fetchText: async url => {
    urls.push(url);
    if (url === families.HY.usd + '.md') throw new Error('HTTP 404');
    if (url === families.HY.cny + '.md') return china;
    if (url === families.HY.usd) return html;
    throw new Error('unexpected request');
  }});
  assert.deepEqual(next.issues, []);
  assert.equal(next.models[0].usd.input, 0.834);
  assert.equal(next.models[0].usd.checked, day);
  assert.equal(next.models[0].cny.input, 6);
  assert.deepEqual(urls.sort(), [families.HY.usd + '.md', families.HY.usd, families.HY.cny + '.md'].sort());
});

test('file checks are idempotent, daily, dry-run aware, and protect concurrent edits', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'aix-test-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const file = pathToFileURL(join(dir, 'test.json'));
  const original = JSON.stringify(initial);
  await writeFile(file, original);
  const opts = {file, day, log: () => {}, read: sample};
  let requests = 0;
  await update({...opts, ifDue: true, day: yesterday, read: () => requests++});
  assert.equal(requests, 0);
  await update({...opts, dry: true});
  assert.equal(await readFile(file, 'utf8'), original);
  await assert.rejects(update({...opts, read: async url => {
    if (url === eciFile) await writeFile(file, JSON.stringify({...initial, edited: true}));
    return sample(url);
  }}), /改动/);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).edited, true);
  assert.deepEqual(await readdir(dir), ['test.json']);
  await writeFile(file, original);
  await update({...opts, ifDue: true});
  assert.equal(JSON.parse(await readFile(file, 'utf8')).checked, day);
  await assert.rejects(update({...opts, day: yesterday}), /早于/);
});

test('same-day recovery only retries affected sources and clears the warning after success', async () => {
  const partial = {...initial, checked: day, fx: reference('cfets', day, 6.8, day),
    issues: [{source: 'eci', message: 'Epoch ECI'}]};
  const urls = [];
  const next = await refresh(partial, {day, retry: true, fetchText: async url => {
    urls.push(url);
    return sample(url);
  }});
  assert.deepEqual(urls, [eciFile]);
  assert.deepEqual(next.issues, []);
  assert.equal(next.eciDate, day);
  assert.equal(next.models[0].eci.value, 151);
  assert.deepEqual(next.models[0].usd, glm.usd);
  assert.deepEqual(next.fx, partial.fx);
});

const parity = (stamp, price) => JSON.stringify({head: {rep_code: '200'}, data: {lastDate: stamp + ' 9:15'},
  records: [{vrtEName: 'EUR/CNY', price: '7.25'}, {vrtEName: 'USD/CNY', price}]});

test('a new fixing can arrive even when both model and evaluation feeds fail', async () => {
  const next = await refresh(initial, {day, fetchText: async url => {
    if (url === providers.cfets.data) return parity(day, '6.7017');
    throw new Error('offline');
  }});
  assert.equal(next.fx.date, day);
  assert.equal(next.checked, yesterday);
  assert.equal(next.eciDate, yesterday);
  assert.deepEqual(next.models, initial.models);
  assert.ok(next.issues.some(i => i.source === 'eci'));
  assert.ok(next.issues.some(i => i.source === 'GLM'));
  assert.ok(!next.issues.some(i => i.source === 'fx'));
});

test('on different market holidays retain the freshest quote and prefer same-day parity', () => {
  const backup = reference('ecb', day, 6.78, day);
  const fixing = reference('cfets', day, 6.73, day);
  assert.equal(latestRate(initial.fx, backup), backup);
  assert.equal(latestRate(backup, initial.fx), backup);
  assert.equal(rateDue(backup, day), true);
  assert.equal(latestRate(backup, fixing), fixing);
  assert.equal(latestRate(fixing, backup), fixing);
  assert.equal(rateDue(fixing, day), false);
  assert.equal(rateDue(fixing, '2026-12-29'), true);
  for (const bad of [null, Infinity, '6.9', 0.15, -7, 670]) {
    assert.throws(() => reference('cfets', day, bad, day));
  }
  assert.throws(() => reference('__proto__', day, 6.8, day));
  assert.throws(() => reference('ecb', [day], 6.8, day));
});

test('a same-day rate published after model sync updates only FX, once', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'aix-rates-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const file = pathToFileURL(join(dir, 'daily.json'));
  const before = {...initial, checked: day, eciDate: day};
  await writeFile(file, JSON.stringify(before));
  const requests = [];
  const run = () => update({day, file, ifDue: true, log: () => {}, read: async url => {
    requests.push(url);
    return parity(day, '6.7017');
  }});
  const next = await run();
  assert.deepEqual(next, {...before, fx: reference('cfets', day, 6.7017, day)});
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), next);
  await run();
  assert.deepEqual(requests, [providers.cfets.data]);
});

test('invalid or stale quotes cannot replace a newer rate, and ECB can cover missing fixings', async () => {
  assert.throws(() => centralParity(parity('2026-12-29', '6.78'), day));
  assert.throws(() => centralParity(parity('2026-11-31', '6.78'), day));
  assert.throws(() => centralParity(parity(day, 'invalid'), day));
  assert.throws(() => centralParity(parity(day, '6.8').replace('USD/CNY', 'CNY/USD'), day));
  const before = {...initial, checked: day};
  const run = (primary, backup) => refresh(before, {day, retry: true,
    fetchText: async url => url === providers.cfets.data ? primary : backup});
  assert.deepEqual((await run(parity('2026-12-23', '6.65'), xml)).fx, before.fx);
  const newest = await run('invalid', xml.replace('2026-12-24', day));
  assert.deepEqual(newest.fx, reference('ecb', day, 6.8, day));
  const unavailable = await run('offline', 'offline');
  assert.deepEqual(unavailable.fx, before.fx);
  assert.deepEqual(unavailable.issues.map(i => i.source), ['fx']);
});
