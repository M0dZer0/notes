import {pathToFileURL} from 'node:url';
import {deepStrictEqual} from 'node:assert';
import {isDeepStrictEqual} from 'node:util';
import bundled from '../../src/data/aix-daily.json' with {type: 'json'};
import {checkContinuity, makeFeed, readFeed, withAnnotations} from '../../src/data/aix-feed.mjs';
import {beijingDay, latestRate} from '../../src/data/aix-exchange.mjs';
import {nextSnapshot, readOptional, writeSnapshot} from './update.mjs';

// The data branch keeps the original first-seen date of every discovered model.
// A later site release may also introduce new IDs that the branch hasn't seen yet.
function initialState(previous, seed) {
  if (!previous) return seed;
  const live = withAnnotations(previous, seed);
  const baseline = live.checked >= seed.checked ? live : seed;
  const extra = baseline === live ? seed : live;
  const ids = new Set(baseline.models.map(m => m.id.toLowerCase()));
  const additions = extra.models.filter(m => !ids.has(m.id.toLowerCase()));
  return {...baseline, models: [...baseline.models, ...additions], fx: latestRate(seed.fx, live.fx)};
}

// Only writes the requested JSON draft. The caller handles any publication.
export async function updateFeed(file, {force = false, read, now = Date.now(), seed = bundled,
  log = console.log} = {}) {
  const day = beijingDay(now);
  const raw = await readOptional(file);
  const previous = raw && readFeed(raw, day);
  if (raw !== null && !previous) throw new Error('已有线上文件为空，请核对数据分支');
  const prior = initialState(previous, seed);
  const ifDue = !force && previous && prior.checked === previous.checked &&
    prior.models.length === previous.models.length;
  // An up-to-date site release can supply a newer fixing even if no request is due.
  const next = await nextSnapshot(prior, {day, ifDue, read, log}) ?? prior;
  const result = makeFeed(next, new Date(now).toISOString());
  const content = JSON.stringify(result, null, 2) + '\n';
  const decoded = readFeed(content, day);
  deepStrictEqual(decoded, result);
  checkContinuity(decoded, seed);
  if (previous) {
    checkContinuity(decoded, previous);
    if (isDeepStrictEqual({...decoded, generatedAt: previous.generatedAt}, previous)) {
      log('[AIx] 线上数据无变化');
      return previous;
    }
    if (decoded.generatedAt <= previous.generatedAt) throw new Error('线上快照时间回退，停止写入');
  }
  await writeSnapshot(file, raw, content, false, log);
  return decoded;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const output = process.argv[2];
  if (!output || output.startsWith('-')) throw new Error('请指定数据文件，例如 npm run aix:feed -- /tmp/aix.json');
  const result = await updateFeed(pathToFileURL(output), {force: process.argv.includes('--force')});
  if (result.issues.length) console.warn('[AIx] 部分来源待重试，已保留其上次有效数据');
}
