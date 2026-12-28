import {families} from './aix-sources.mjs';
import {beijingDay, reference} from './aix-exchange.mjs';

export function validPrice(family, item) {
  if (!Object.hasOwn(families, family) || typeof item.id !== 'string' || typeof item.name !== 'string' ||
    !/^[A-Za-z][\w.-]{1,79}$/.test(item.id) ||
    !/^[A-Za-z][\w. -]{1,89}$/.test(item.name)) return false;
  const valid = r => {
    if (!r || Object.keys(r).some(k => !['input', 'output', 'read', 'write', 'extended', 'checked', 'offPeak'].includes(k))) return false;
    const {input, output, read, write, extended} = r;
    const fields = [input, output, read];
    if (families[family].ttl || write != null) fields.push(write);
    if (families[family].ttl || extended != null) fields.push(extended);
    return fields.every(v => Number.isFinite(v) && v > 0 && v <= 10000) && read <= input &&
      (write == null || write >= input) && (extended == null || extended >= write);
  };
  return valid(item.rate) && (family === 'DeepSeek' ? valid(item.rate.offPeak) : item.rate.offPeak === undefined) &&
    (item.long === undefined && item.above === undefined ||
      Number.isSafeInteger(item.above) && item.above > 0 && valid(item.long));
}

export function qwenUrl(id, market) {
  const root = market === 'usd' ? 'https://docs.qwencloud.com' : 'https://platform.qianwenai.com/docs';
  return root + '/models/' + id.replaceAll('.', '-');
}

// Only variable, publicly sourced fields travel in the data branch. The site
// owns its explanatory text, links, supplementary evaluations and AA archives.
const fields = ['id', 'name', 'family', 'revision', 'firstSeen', 'usd', 'cny', 'long', 'above', 'eci', 'sources'];
const markets = ['usd', 'cny'];
export const maxFeedSize = 512 * 1024;

export function makeFeed({checked, eciDate, fx, models, issues}, generatedAt = new Date().toISOString()) {
  return {schema: 1, generatedAt, checked, eciDate, fx, issues,
    models: models.map(m => {
      const model = Object.fromEntries(fields.filter(k => m[k] !== undefined).map(k => [k, m[k]]));
      if (m.family === 'Kimi' && m.badge === '需洽购') model.restricted = true;
      return model;
    }),
  };
}

function requireValue(condition, message) {
  if (!condition) throw new Error('AIx 线上数据异常 · ' + message);
}

function calendarDay(value, last) {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && value <= last &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

// Validate at both ends. A broken download or a newer schema must never
// replace the last usable catalog. No external URL comes from vendor HTML.
export function readFeed(raw, day = beijingDay()) {
  requireValue(typeof raw === 'string' && new TextEncoder().encode(raw).length <= maxFeedSize, '文件大小');
  const {schema, generatedAt, checked, eciDate, fx, issues, models} = JSON.parse(raw);
  requireValue(schema === 1 && typeof generatedAt === 'string' && Number.isFinite(Date.parse(generatedAt)) &&
    new Date(generatedAt).toISOString() === generatedAt, '版本或时间');
  const generated = beijingDay(Date.parse(generatedAt));
  requireValue(generated <= day && calendarDay(checked, generated) && calendarDay(eciDate, checked), '参考日');
  const quote = reference(fx.provider, fx.date, fx.rate, generated);
  requireValue(Array.isArray(issues) && issues.every(i => (Object.hasOwn(families, i.source) ||
    ['eci', 'fx'].includes(i.source)) && typeof i.message === 'string' && i.message.length <= 200), '检查记录');
  requireValue(Array.isArray(models) && models.length <= 600, '模型数');
  const ids = new Set();
  const covered = new Set();
  for (const m of models) {
    requireValue(Object.keys(m).every(k => fields.includes(k) || k === 'restricted') &&
      typeof m.family === 'string' && Object.hasOwn(families, m.family) && (m.usd || m.cny), '模型字段');
    requireValue(m.revision === undefined || typeof m.revision === 'string' &&
      /^[A-Za-z][\w. -]{1,89}$/.test(m.revision), '模型版本');
    requireValue(m.firstSeen === undefined || calendarDay(m.firstSeen, checked), '收录日期');
    requireValue(m.restricted === undefined || (m.family === 'Kimi' && m.restricted === true), '供应说明');
    if (m.sources) {
      requireValue(m.family === 'Qwen' && Object.entries(m.sources).every(([key, url]) =>
        markets.includes(key) && url === qwenUrl(m.id, key)), '报价链接');
    }
    for (const market of markets) {
      const rate = m[market];
      if (rate === undefined) continue;
      requireValue(families[m.family][market] && calendarDay(rate.checked, checked) &&
        validPrice(m.family, {...m, rate}), '报价');
    }
    requireValue(!ids.has(m.id.toLowerCase()), '重复 API ID');
    ids.add(m.id.toLowerCase());
    covered.add(m.family);
    if (m.eci !== undefined) {
      const {value, low, high} = m.eci;
      requireValue(Number.isFinite(value) && value > 0 && value <= 1000 &&
        (low === undefined && high === undefined || Number.isFinite(low) && Number.isFinite(high) &&
          low > 0 && low <= value && high >= value && high <= 1000), 'ECI 评分');
    }
  }
  requireValue(covered.size === Object.keys(families).length && models.some(m => m.eci), '覆盖范围');
  return {schema, generatedAt, checked, eciDate, fx: quote, issues, models};
}

export function checkContinuity(next, previous) {
  requireValue(next.checked >= previous.checked && next.eciDate >= previous.eciDate, '日期回退');
  const rows = new Map(next.models.map(m => [m.id, m]));
  for (const older of previous.models) {
    const newer = rows.get(older.id);
    requireValue(newer?.family === older.family && markets.every(k => !older[k] ||
      newer[k]?.checked >= older[k].checked), '缺少已有模型或报价');
  }
  const comparable = previous.models.filter(m => m.eci && rows.get(m.id).revision === m.revision);
  requireValue(next.models.filter(m => m.eci).length >= comparable.length * 0.8, 'ECI 覆盖异常下降');
}

// Never attach a historical score to a new revision behind the same API ID.
export function withAnnotations(feed, bundled) {
  const originals = new Map(bundled.models.map(m => [m.id, m]));
  const models = feed.models.map(({restricted, ...m}) => {
    const old = originals.get(m.id);
    if (old?.family === m.family && old.revision === m.revision) {
      for (const key of ['current', 'archive', 'supplement']) if (old[key]) m[key] = old[key];
      if (m.id === 'hy4' && old.note) m.note = old.note;
    }
    if (restricted) {
      m.badge = '需洽购';
      m.note = '官方已列出价格，尚未开放自助 API，采购需联系销售。';
    }
    return m;
  });
  return {...feed, models};
}
