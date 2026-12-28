import {bundled, families} from '../../data/aix.mjs';
import {providers} from '../../data/aix-exchange.mjs';

export const presets = {
  '日常对话': {input: 10000, output: 2000, count: 1000, read: 50, write: 10},
  '代码助手': {input: 32000, output: 4000, count: 1000, read: 75, write: 15},
  '长文分析': {input: 150000, output: 5000, count: 100, read: 30, write: 20},
};

export const defaults = {
  currency: 'usd', market: 'usd', exchange: null, extended: false,
  offPeak: false, hyPromo: false, version: 'eci',
};
export const {hyDiscountAvailable} = bundled;

// A null override follows incoming rates, even if the settings dialog is open.
export function appliedRate({exchange, catalog = bundled, reference = catalog.fx}) {
  return exchange == null ? reference : {rate: exchange, provider: 'manual'};
}

export function changeUsage(usage, key, value) {
  const next = {...usage, [key]: value};
  if (next.read + next.write > 100) {
    next[key === 'read' ? 'write' : 'read'] = 100 - value;
  }
  return next;
}

// Each input token belongs to exactly one bucket. Compare unrounded costs.
export function estimate(model, usage, options) {
  const {currency, market, extended, offPeak, hyPromo, version, catalog = bundled} = options;
  const exchange = appliedRate(options).rate;
  const {input, output, count} = usage;
  const family = families[model.family];
  const source = model[market] ? market : model.usd ? 'usd' : 'cny';
  const quote = model[source];
  const long = source === 'usd' && input > model.above;
  const peakDiscount = offPeak && Boolean(quote.offPeak);
  const native = long ? model.long : peakDiscount ? quote.offPeak : quote;
  const promotion = model.id === 'hy4' && hyPromo && catalog.hyDiscountAvailable;
  const scale = (source === currency ? 1 : currency === 'cny' ? exchange : 1 / exchange)
    * (promotion ? 0.5 : 1);
  const rate = {
    input: native.input * scale,
    output: native.output * scale,
    write: ((extended ? native.extended : null) ?? native.write ?? native.input) * scale,
    read: native.read * scale,
  };

  // Percentages are average shares across calls. A request below a known
  // minimum can never have a cacheable prefix, even if repeated in full.
  const tooShort = input < family.min && usage.read + usage.write > 0;
  const read = tooShort ? 0 : usage.read;
  const write = tooShort ? 0 : usage.write;
  const regular = 100 - write - read;
  const effective = (regular * rate.input + read * rate.read + write * rate.write) / 100;
  const tokens = {
    input: input * count * regular / 100,
    write: input * count * write / 100,
    read: input * count * read / 100,
    output: output * count,
  };
  const total = (input * effective + output * rate.output) * count / 1e6;
  const baseline = (input * rate.input + output * rate.output) * count / 1e6;
  const evaluation = model[version];
  const task = evaluation?.task != null
    ? evaluation.task * (currency === 'usd' ? 1 : exchange) : null;
  return {
    ...model, ...rate, tokens, effective, total, baseline, source, task, long, tooShort,
    priceUrl: model.sources?.[source] ?? family[source], priceDate: quote.checked,
    fallback: source !== market && Boolean(family[market]), explicitWrite: native.write != null,
    score: evaluation?.value ?? null, index: catalog.benchmarks[version].short,
    mode: evaluation?.mode, ttl: family.ttl?.[extended ? 1 : 0],
    tier: long ? '长上下文' : peakDiscount ? '空闲' : promotion ? '限时五折'
      : model.family === 'DeepSeek' ? '高峰' : '',
  };
}

export function sortRows(rows, {key, ascending}) {
  return [...rows].sort((a, b) => {
    if (a[key] == null || b[key] == null) return Number(a[key] == null) - Number(b[key] == null);
    const delta = key === 'name' ? a.name.localeCompare(b.name, 'en') : a[key] - b[key];
    return (ascending ? delta : -delta) || a.total - b.total;
  });
}

export function frontier(rows, cost) {
  const candidates = rows.filter(row => row.score != null && row[cost] != null);
  return candidates.filter(row => !candidates.some(other =>
    other[cost] <= row[cost] && other.score >= row.score &&
    (other[cost] < row[cost] || other.score > row.score),
  )).sort((a, b) => a[cost] - b[cost]);
}

export const symbol = currency => currency === 'usd' ? '$' : '¥';
export const integer = value => value.toLocaleString('en-US');

// Keep small rates visible (including fractions of a cent).
export function number(value, isTotal = false) {
  const digits = value > 0 && value < 0.0001 ? Math.min(16, 3 - Math.floor(Math.log10(value)))
    : isTotal ? (value < 0.01 ? 8 : value < 1 ? 4 : 2) : 6;
  return value.toLocaleString('en-US', {
    minimumFractionDigits: isTotal ? 2 : 0, maximumFractionDigits: digits,
  });
}

export function makeCsv(rows, usage, options) {
  const benchmark = (options.catalog ?? bundled).benchmarks[options.version];
  const conversion = appliedRate(options);
  const header = ['模型', 'API ID', '系列', '价格快照', '供应说明', '报价币种', '显示币种', '美元兑人民币', '计费档',
    '输入/百万', '输出/百万', '写入/百万', '写入时长', '读取/百万', '折算输入/百万',
    '单次输入', '单次输出', '请求次数', '实际写入占比%', '实际读取占比%', '预估总费用',
    '评测快照', benchmark.short + ' 综合分', '推理档位', 'AA 每任务成本', '价格来源', '评测来源',
    '评测榜单', '模型版本', '首次收录', '汇率参考日', '汇率来源', '汇率链接'];
  const data = rows.map(row => [
    row.name, row.id, row.family, row.priceDate, row.badge, row.source.toUpperCase(), options.currency.toUpperCase(),
    conversion.rate, row.tier || '标准', row.input, row.output, row.write, row.ttl || (row.explicitWrite ? '默认' : '同输入'),
    row.read, row.effective, usage.input, usage.output, usage.count, row.tooShort ? 0 : usage.write,
    row.tooShort ? 0 : usage.read, row.total, benchmark.date, row.score, row.mode,
    row.task, row.priceUrl, benchmark.url, benchmark.label, row.revision || row.name,
    row.firstSeen, conversion.date, providers[conversion.provider]?.name ?? '自定义', conversion.url,
  ]);
  const quote = v => typeof v === 'number' ? String(Number(v.toPrecision(12)))
    : '"' + String(v ?? '').replaceAll('"', '""') + '"';
  return '\uFEFF' + [header, ...data].map(line => line.map(quote).join(',')).join('\r\n');
}
