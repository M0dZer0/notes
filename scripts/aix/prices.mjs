import {load} from 'cheerio';

// Only accept a known billing schema. A missing cell is never a free token.
const clean = value => value.replace(/[\u200b\u200c]/g, '').replace(/\s+/g, ' ').trim();
const money = value => /^[$¥]?\d+(?:\.\d+)?(?:元| \/ MTok)?$/.test(value)
  ? Number(value.replace(/[$¥元]| \/ MTok/g, '')) : NaN;
const rate = (input, output, read, write, extended) => ({
  input, output, read, ...(write == null ? {} : {write, extended}),
});
const tokens = values => rate(...values.map(money));
const title = id => id.split('-').map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(' ');
const same = (row, pattern) => pattern.every((re, i) => re.test(row?.[i] ?? ''));
const key = (rows, re, column = 1) => rows.find(r => re.test(r[0]))?.[column];

function tables(html, selector = 'table') {
  const $ = load(html);
  $('br').replaceWith(' ');
  $('sup,svg,style,script').remove();
  let heading = '';
  const result = [];
  $('h2,h3,h4,h5,' + selector).each((_, node) => {
    if (node.name !== 'table') {
      heading = clean($(node).text());
      return;
    }
    const rows = $(node).find('tr').toArray().map(tr =>
      $(tr).children('td,th').toArray().map(cell => clean($(cell).text())));
    if (rows.length) result.push({heading, rows});
  });
  return result;
}

function gpt(html) {
  const limit = html.match(/up to ([\d,]+) input tokens, including cached input/i)?.[1];
  const above = Number(limit?.replaceAll(',', ''));
  const {rows} = tables(html, '#content-switcher-latest-pricing [data-value="standard"] table')
    .find(t => same(t.rows[1], [/^Model$/, /^Input$/, /^Output$/, /^Cached input$/, /^30m write$/, /^12h write$/])) ?? {};
  return (rows ?? []).slice(2).flatMap(([id, ...cells]) => {
    if (!/^gpt-\d[\w.-]*$/.test(id) || cells.length !== 5) return [];
    const name = title(id).replace(/^Gpt /, 'GPT-');
    if (cells.every(v => /^\$[\d.]+$/.test(v))) return {id, name, rate: tokens(cells)};
    const pairs = cells.map(v => v.match(/^Short (\$[\d.]+) Long (\$[\d.]+)$/));
    if (!pairs.every(Boolean) || !above) return [];
    return {id, name, above, rate: tokens(pairs.map(p => p[1])), long: tokens(pairs.map(p => p[2]))};
  });
}

function claude(html) {
  const {rows} = tables(html).find(t => same(t.rows[1], [
    /^Name$/, /^Input$/, /^Output$/, /^5m writes$/, /^1h writes$/, /^Hits and refreshes$/,
  ])) ?? {};
  const result = [];
  const price = ([input, output, short, long, read]) => tokens([input.split(' / MTok')[0], output, read, short, long]);
  for (let i = 2; i < rows?.length; i++) {
    const [label, ...cells] = rows[i];
    if (/Additional models/i.test(label)) break;
    const name = label.match(/^Claude [A-Za-z]+ \d+(?:\.\d+)?/)?.[0];
    if (!name || cells.length !== 5 || !cells[0].includes('/ MTok')) continue;
    const item = {id: name.toLowerCase().replace(/[ .]/g, '-'), name, rate: price(cells)};
    if (cells[0].includes('prompts')) {
      const threshold = cells[0].match(/up to ([\d,]+) tokens/)?.[1];
      const second = rows[i + 1];
      if (!threshold || second?.length !== 5 || !second[0].includes('over ' + threshold + ' tokens')) continue;
      item.above = Number(threshold.replaceAll(',', ''));
      item.long = price(second);
      i++;
    }
    result.push(item);
  }
  return result;
}

function gemini(md, market, day) {
  // The paid Standard tab precedes the other tiers in each Markdown section.
  const result = [];
  for (const part of md.split(/^## /m)) {
    const id = part.match(/^Gemini .*?\{#(gemini-[a-z0-9.-]+)\}/)?.[1];
    if (!id || /^gemini-[123](?:[.-]|$)/.test(id) ||
      /live|embed|omni|audio|image|transcri|robot|tts|vision|video|translation/.test(id)) continue;
    const table = part.match(/^Standard\s*(<table[\s\S]*?<\/table>)/m)?.[1];
    if (!table) continue;
    const rows = tables(table)[0]?.rows;
    if (!/Paid Tier, per 1M tokens in USD/i.test(rows?.[0]?.[2])) continue;
    const read = key(rows, /^Context caching price/i, 2)?.match(/^(\$[\d.]+) Implicit caching only/);
    if (!read) continue;
    const r = tokens([key(rows, /^Input price$/, 2), key(rows, /^Output price/, 2), read[1]]);
    const write = key(rows, /^Cache write price/i, 2);
    if (write) r.write = money(write);
    else if (day >= '2027-01-12' && id.startsWith('gemini-4-')) {
      // Announced effective date. Explicit table prices take precedence.
      if (!/cache writes on all Gemini 4 models cost 1\.25x/i.test(md)) continue;
      r.write = r.input * 1.25;
    }
    result.push({id, name: title(id), rate: r});
  }
  return result;
}

function kimi(html, market) {
  // The Markdown export omits the DocTable. Read only literal values in the
  // published table, never execute vendor-provided JavaScript.
  const cn = market === 'cny';
  const result = [];
  for (const [, columns, body] of html.matchAll(/DocTable,\{[^\n]*?columns:\[(.*?)\],rows:\[(.*?)\]\}\)/g)) {
    const fields = [...columns.matchAll(/(?:title|children):`([^`]+)`/g)].map(m => m[1]);
    if (!same(fields, cn ? [/模型/, /^输入$/, /^输出$/, /缓存命中/, /写入（5min）/, /写入（1h）/]
      : [/Model/, /^Input$/, /^Output$/, /Cached Input/, /5m writes/, /1h writes/])) continue;
    for (const [, id, list] of body.matchAll(/children:`(kimi-k[\w.-]+)`\}\),([^\]]+)\]/g)) {
      if (/highspeed|preview|latest/.test(id)) continue;
      const prices = [...list.matchAll(/`([$¥][\d.]+) \/ MTok`/g)].map(m => m[1]);
      if (prices.length !== 5 || !prices.every(p => p.startsWith(cn ? '¥' : '$'))) continue;
      const restricted = html.includes(id + '</code>暂未上线') || html.includes(id + '</code> isn’t available') ||
        html.includes(id + "</code> isn't available");
      result.push({id, name: title(id), rate: tokens(prices), ...(restricted && {
        badge: '需洽购', note: '官方已列出价格，尚未开放自助 API，采购需联系销售。',
      })});
    }
  }
  return result;
}

function glm(html, market) {
  const cn = market === 'cny';
  const {rows} = tables(html).find(t => /^(Latest Models|最新模型)$/.test(t.heading)) ?? {};
  if (!same(rows?.[0], cn ? [/模型名称/, /上下文/, /输入单价.*百万/, /输出单价.*百万/, /缓存存储/, /缓存命中/]
    : [/^Model$/, /^Input$/, /^Cached Input$/, /^Cached Input Storage$/, /^Output$/])) return [];
  if (!cn && !/per 1M tokens/i.test(html)) return [];
  return rows.slice(1).flatMap(r => {
    if (!/^GLM-\d[\d.]*(?:-[a-z]+)*$/i.test(r[0]) || !/free|免费/i.test(r[cn ? 4 : 3])) return [];
    const name = r[0].replace(/^(GLM-[\d.]+)-/, '$1 ');
    return {id: r[0].toLowerCase(), name, rate: tokens(cn ? [r[2], r[3], r[5]] : [r[1], r[4], r[2]])};
  });
}

function minimax(html, market) {
  const {rows} = tables(html).find(t => /^(Official Models|官方模型)$/.test(t.heading)) ?? {};
  if (!same(rows?.[0], market === 'cny' ? [/模型/, /输入.*百万/, /输出.*百万/, /缓存读取.*百万/]
    : [/Model/, /Input.*M tokens/, /Output.*M tokens/, /caching Read.*M tokens/])) return [];
  return rows.slice(1).flatMap(([id, ...cells]) =>
    /^MiniMax-M\d[\w.-]*$/i.test(id) && !/highspeed/i.test(id) && cells.length === 3
      ? {id, name: id.replaceAll('-', ' '), rate: tokens(cells)} : []);
}

function deepseek(html) {
  const {rows} = tables(html).find(t => /^(MODEL|模型)$/.test(t.rows[0][0])) ?? {};
  if (!rows) return [];
  const ids = rows[0].slice(1);
  const versions = rows.find(r => /^(MODEL VERSION|模型版本)$/.test(r[0]));
  const groups = [/CACHE MISS|缓存未命中/, /OUTPUT TOKENS|tokens输出/, /CACHE HIT|缓存命中/].map(re =>
    rows.findIndex(r => r.some(c => re.test(c) && /1M|百万/.test(c))));
  if (groups.some(i => i < 0 || !rows[i].includes('OFF-PEAK') && !rows[i].includes('空闲时段') ||
    !/^(PEAK|高峰时段)$/.test(rows[i + 1]?.[0]))) return [];
  return ids.flatMap((id, i) => {
    const revision = versions?.[i + 1];
    if (!/^deepseek-[\w.-]+$/.test(id) || !/^DeepSeek-V[\w.-]+$/.test(revision)) return [];
    const name = revision.replace(/-\d{4}$/, '').replaceAll('-', ' ');
    const variant = offset => tokens(groups.map(n => rows[n + offset].at(i - ids.length)));
    return {id, revision, name, rate: {...variant(1), offPeak: variant(0)}};
  });
}

// Some Tencent Cloud edges serve the full document but not its Markdown
// export. Match the tab by label, never by display order or active styling.
function singaporeHtml(html) {
  const $ = load(html);
  const groups = $('.tse-tabs').filter((_, group) => /^Language models$/i.test(clean($(group).prev().text())));
  if (groups.length !== 1) return;
  const tabs = groups.children('.tse-tabs__bar').find('.tse-tabs__item-label')
    .map((_, node) => clean($(node).text())).get();
  const panels = groups.children('.tse-tabs__cont');
  const index = tabs.indexOf('Singapore');
  if (index === -1 || index !== tabs.lastIndexOf('Singapore') || panels.length !== tabs.length) return;
  return panels.eq(index).html();
}

function hy(md, market) {
  const cn = market === 'cny';
  const segment = !cn && md.includes('tse-tabs__cont') ? singaporeHtml(md)
    : md.split(cn ? '【广州】' : '【Singapore】')[1]?.split('【')[0];
  if (!segment) return [];
  const rows = tables(segment)[0]?.rows;
  if (!same(rows?.[0], cn
    ? [/模型名称/, /调用参数/, /条件/, /峰谷/, /输入.*百万/, /输出.*百万/, /缓存命中.*百万/, /写入.*5min/, /写入.*1h/]
    : [/Model Name/, /API Parameter/, /Condition/, /Peak/, /Input.*USD.*million/, /Output.*USD.*million/, /Cache.*USD.*million/, /Write.*5min/, /Write.*1h/])) return [];
  return rows.slice(1).flatMap(([label, id, condition, tier, input, output, read, short, long]) => {
    if (!/^hy\d[\w.-]*$/.test(id) || !/^Hy\d[\w. -]*$/i.test(label) || /^hy[123](?:$|[.-])/.test(id) ||
      ![condition, tier, short, long].every(s => s === '-')) return [];
    const name = title(label.replaceAll(' ', '-'));
    return {id, name, revision: name, rate: tokens([input, output, read])};
  });
}

function qwen(html, market) {
  const cn = market === 'cny';
  const result = [];
  const all = tables(html);
  for (const {heading, rows} of all) {
    const id = heading.match(/^(Qwen[\d.]+-[\w-]+) (?:prices|单价)/i)?.[1]?.toLowerCase();
    if (!id) continue;
    if (cn && !same(rows[0], [/接入地域/, /部署范围/, /^输入$/, /^输出$/])) continue;
    if (!cn && !same(rows[0], [/Billing item/, /Singapore \(International\)/])) continue;
    const local = rows.find(r => r[0].includes('北京'));
    const cache = cn ? all.find(t => t.heading === heading && t.rows[0][1] === '北京单价')?.rows : rows;
    if (!cache) continue;
    result.push({id, name: title(id), rate: tokens([
      cn ? local?.[2] : key(rows, /^Input$/), cn ? local?.[3] : key(rows, /^Output/),
      key(cache, /缓存读取|cache read/), key(cache, /缓存创建（5m）|Cache write \(5m\)/),
      key(cache, /缓存创建（1h）|Cache write \(1h\)/),
    ])});
  }
  return result;
}

// Model-specific Qwen sheets are listed separately from the flagship price page.
export function qwenIds(index) {
  // The label is the API ID. Its URL slug replaces periods with hyphens.
  const ids = new Set();
  for (const [, id, slug] of index.matchAll(/\[(qwen[\d.]+[\w.-]*)\]\(https:\/\/docs\.qwencloud\.com\/models\/(qwen[\w-]+)\.md\)/g)) {
    if (!/^qwen(?:[4-9]|\d{2})(?:[.-]|$)/.test(id) || id.replaceAll('.', '-') !== slug ||
      /image|tts|audio|omni|live|embed|video|vision|rerank|mt-|asr/.test(id)) continue;
    ids.add(id);
  }
  return [...ids];
}

export function qwenSheet(md, market) {
  const id = md.match(/^# (qwen[\w.-]+)\s*$/m)?.[1];
  const cn = market === 'cny';
  const region = md.split(cn ? '<Tab title="华北2（北京）">' : '<Tab title="Singapore">')[1]?.split('</Tab>')[0];
  if (!region || !id || !cn && !region.includes('International')) return [];
  const rows = tables(region)[0]?.rows;
  if (!same(rows?.[0], cn ? [/计费项/, /价格（元）/] : [/Billing Item/, /Price \(USD\)/]) ||
    !rows.slice(1).every(r => /1M tokens|每百万tokens/.test(r[2]))) return [];
  const name = title(id).replace(/(\d+)b/g, '$1B');
  return [{id, name, rate: tokens([key(rows, /^(Input|输入)$/), key(rows, /^(Output|输出)$/),
    key(rows, /^Explicit cache hit|^显式缓存命中/), key(rows, /creation \(5m\)|创建（5m）/),
    key(rows, /creation \(1h\)|创建（1h）/)])}];
}

export const readers = {GPT: gpt, Claude: claude, Gemini: gemini, Kimi: kimi, GLM: glm,
  MiniMax: minimax, DeepSeek: deepseek, Qwen: qwen, HY: hy};
