import {parse} from 'csv-parse/sync';
import {families, eciFile} from '../../src/data/aix-sources.mjs';
import {providers, reference, latestRate, rateDue, fetchReference} from '../../src/data/aix-exchange.mjs';
import {validPrice, qwenUrl} from '../../src/data/aix-feed.mjs';
import {readers, qwenIds, qwenSheet} from './prices.mjs';

const markets = ['usd', 'cny'];
const labs = {
  GPT: 'OpenAI', Claude: 'Anthropic', Gemini: 'Google DeepMind', Kimi: 'Moonshot',
  GLM: 'Z.ai (Zhipu AI)', MiniMax: 'MiniMax', DeepSeek: 'DeepSeek', Qwen: 'Alibaba', HY: 'Tencent',
};
const idKey = id => id.toLowerCase();
const label = (family, market) => family + (market === 'usd' ? ' 国际站' : ' 中国站');

export function eciScores(csv, models) {
  const rows = parse(csv, {bom: true, columns: true, skip_empty_lines: true});
  // Separator changes are harmless. Preserve decimal points and revision suffixes.
  const exact = (lab, name) => lab + '/' + name.toLowerCase().replace(/^tencent /, '').replace(/[\s_-]/g, '');
  const index = new Map();
  for (const row of rows) {
    if (!row.Model || !row.Organization || !row.eci) continue;
    const value = Number(row.eci);
    if (!Number.isFinite(value) || value <= 0 || value > 1000) continue;
    const key = exact(row.Organization, row.Model);
    const low = Number(row.eci_ci_low), high = Number(row.eci_ci_high);
    const interval = low > 0 && low <= value && high >= value && high < 1000 ? {low, high} : {};
    // An ambiguous match is also a missing score.
    index.set(key, index.has(key) ? null : {value, ...interval});
  }
  const scores = new Map();
  for (const m of models) {
    const entry = index.get(exact(labs[m.family], m.revision ?? m.name));
    if (entry) scores.set(m.id, entry);
  }
  const previous = models.filter(m => m.eci).length;
  if (!scores.size || scores.size < previous * 0.8) throw new Error('ECI 可匹配记录异常减少');
  return scores;
}

export function centralParity(text, day) {
  const {head, data, records} = JSON.parse(text);
  const matches = records?.filter(row => row.vrtEName === 'USD/CNY');
  if (head?.rep_code !== '200' || matches?.length !== 1) throw new Error('人民币中间价数据异常');
  return reference('cfets', data.lastDate.split(' ')[0], Number(matches[0].price), day);
}

export function exchange(xml, day) {
  const date = xml.match(/<Cube time=['"](\d{4}-\d\d-\d\d)['"]>/)?.[1];
  const get = currency => Number(xml.match(new RegExp('currency=[\'"]' + currency + '[\'"] rate=[\'"]([\\d.]+)'))?.[1]);
  const rate = Number((get('CNY') / get('USD')).toFixed(5));
  return reference('ecb', date, rate, day);
}

export function priceSources() {
  return Object.entries(families).flatMap(([family, config]) => markets.filter(m => config[m]).map(market => {
    const url = config[market];
    const fetchUrl = family === 'HY' || family === 'Gemini' ? url + '.md' : url;
    const alternatives = family === 'HY' && market === 'usd' ? [url, url + '?lang=en'] : [];
    return {family, market, url, fetchUrl, alternatives, read: readers[family]};
  }));
}

function qwenSources(ids) {
  return ids.flatMap(id => markets.map(market => {
    const url = qwenUrl(id, market);
    return {family: 'Qwen', market, id, url, fetchUrl: url + '.md', read: qwenSheet};
  }));
}

// Merge an entire tariff at once, keeping its original date on failures. Never
// combine prices from one revision with a different revision's evaluations.
export function mergePrices(previous, entries, day, warn, needed = () => true) {
  const grouped = new Map();
  const byId = new Map(previous.map(m => [idKey(m.id), structuredClone(m)]));
  const applied = new Set();
  for (const {family, market, url, item} of entries) {
    if (!validPrice(family, item)) {
      warn(family, label(family, market) + ' 报价格式异常');
      continue;
    }
    const key = idKey(item.id);
    const old = byId.get(key);
    if (old && old.family !== family) {
      warn(family, label(family, market) + ' 模型 ID 冲突');
      continue;
    }
    if (!grouped.has(key)) grouped.set(key, {});
    const quotes = grouped.get(key);
    if (market in quotes) {
      if (JSON.stringify(quotes[market]?.rate) !== JSON.stringify(item.rate)) {
        warn(family, label(family, market) + ' 同一 ID 报价冲突');
        quotes[market] = null;
      }
      continue;
    }
    quotes[market] = {...item, family, url};
  }
  const result = new Map(byId);
  for (const [key, quotes] of grouped) {
    const old = byId.get(key);
    const primary = quotes.usd ?? quotes.cny;
    if (!primary) continue;
    const {id, family, name, revision} = primary;
    const replaced = old && old.revision !== revision;
    const conflict = quotes.usd && quotes.cny && (quotes.usd.revision !== quotes.cny.revision ||
      quotes.usd.family !== quotes.cny.family);
    if (conflict || replaced && markets.some(m => old[m] && !quotes[m])) {
      warn(family, family + ' 两地版本不一致');
      continue;
    }
    const next = old && !replaced ? {...old} : {family, name, id, firstSeen: day};
    if (revision) next.revision = revision;
    if (family === 'Kimi') {
      delete next.badge;
      delete next.note;
      if (primary.badge) Object.assign(next, {badge: primary.badge, note: primary.note});
    }
    for (const market of markets) {
      const quote = quotes[market];
      if (!quote) continue;
      if (next[market] && ['input', 'read', 'output'].some(k => {
        const factor = quote.rate[k] / next[market][k];
        return factor > 50 || factor < 0.02;
      })) {
        warn(family, label(family, market) + ' 价格变动过大');
        continue;
      }
      next[market] = {...quote.rate, checked: day};
      applied.add(market + ':' + key);
      if (quote.url !== families[family][market]) next.sources = {...next.sources, [market]: quote.url};
      else if (next.sources) delete next.sources[market];
      if (market === 'usd') {
        if (quote.long) Object.assign(next, {long: quote.long, above: quote.above});
        else {delete next.long; delete next.above;}
      }
    }
    result.set(key, next);
  }
  const models = [...result.values()];
  for (const m of models) for (const market of markets) {
    if (needed(m.family) && families[m.family][market] && !applied.has(market + ':' + idKey(m.id))) {
      warn(m.family, label(m.family, market) + ' · ' + m.id);
    }
  }
  return {models, checkedQuotes: applied.size};
}

async function pooled(jobs, perform) {
  const remaining = jobs.entries();
  const output = [];
  await Promise.all(Array.from({length: 5}, async () => {
    for (const [i, job] of remaining) output[i] = await perform(job);
  }));
  return output;
}

export async function refresh(previous, {day, fetchText, retry = false, log = () => {}}) {
  // Regional quotes for one family must agree on the API revision, so retry
  // both of its markets together. A failing benchmark need not re-fetch prices.
  const needed = source => !retry || previous.issues.some(issue => issue.source === source)
    || (source === 'fx' && rateDue(previous.fx, day));
  const problems = new Map();
  const warn = (source, message) => problems.set(message, {source, message});
  const attempt = async (source, title, fn) => {
    try {return await fn();}
    catch (error) {
      warn(source, title);
      log(title + ' · ' + String(error.message).slice(0, 160));
      return null;
    }
  };
  const page = async ({family, market, id, url, fetchUrl, alternatives = [], read}) => {
    const source = label(family, market) + (id ? ' ' + id : '');
    return await attempt(family, source, async () => {
      const errors = [];
      for (const endpoint of [fetchUrl, ...alternatives]) {
        try {
          const items = read(await fetchText(endpoint), market, day);
          if (!items.length || items.length > 80 || id && (items.length !== 1 || items[0].id !== id)) {
            throw new Error('未找到符合计费规则的模型');
          }
          if (endpoint !== fetchUrl) log(source + ' · 已通过官方备用页面核对 ' + endpoint);
          return items.map(item => ({family, market, url, item}));
        } catch (error) {
          errors.push(error.message);
        }
      }
      throw new Error(errors.join(' / '));
    }) ?? [];
  };
  const [base, sheets, eci, fx] = await Promise.all([
    pooled(priceSources().filter(job => needed(job.family)), page),
    (async () => {
      if (!needed('Qwen')) return [];
      const discovered = await attempt('Qwen', 'Qwen 模型目录', async () => {
        const ids = qwenIds(await fetchText('https://docs.qwencloud.com/llms.txt'));
        if (!ids.length || ids.length > 40) throw new Error('模型目录异常');
        return ids;
      });
      const known = previous.models.filter(m => m.family === 'Qwen' && (m.sources?.usd || m.sources?.cny)).map(m => m.id);
      return pooled(qwenSources([...new Set([...known, ...(discovered ?? [])])].sort()), page);
    })(),
    needed('eci') ? attempt('eci', 'Epoch ECI', () => fetchText(eciFile)) : null,
    needed('fx') ? attempt('fx', '美元兑人民币汇率', () => fetchReference(async provider => {
      const raw = await fetchText(providers[provider].data);
      return provider === 'cfets' ? centralParity(raw, day) : exchange(raw, day);
    }, day)) : null,
  ]);
  const {models, checkedQuotes} = mergePrices(previous.models, [...base, ...sheets].flat(), day, warn, needed);
  log('[AIx] 本次从官方价目表核对 ' + checkedQuotes + ' 份报价');

  const newRelease = models.some((m, i) => m.id !== previous.models[i]?.id || m.revision !== previous.models[i]?.revision);
  const board = !needed('eci') && newRelease ? await attempt('eci', 'Epoch ECI', () => fetchText(eciFile)) : eci;
  const scores = board && await attempt('eci', 'Epoch ECI', () => eciScores(board, models));
  if (scores) for (const m of models) {
    if (scores.has(m.id)) m.eci = scores.get(m.id);
    else delete m.eci;
  }
  const selected = latestRate(previous.fx, fx);
  const issues = [...problems.values()].sort((a, b) => a.message.localeCompare(b.message, 'en'));
  if (!retry && !checkedQuotes && !scores) {
    // An FX-only success must not mark the model and score checks as completed.
    if (fx) return {...previous, fx: selected, issues};
    throw new Error('未取得有效价格或评测，本次保留原快照');
  }
  return {
    checked: day, fx: selected,
    eciDate: scores ? day : previous.eciDate, issues, models,
  };
}
