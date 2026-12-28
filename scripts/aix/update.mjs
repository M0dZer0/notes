import {readFile, writeFile, rename, rm} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {refresh} from './sync.mjs';
import {beijingDay, rateDue} from '../../src/data/aix-exchange.mjs';

const path = new URL('../../src/data/aix-daily.json', import.meta.url);

async function download(url) {
  const response = await fetch(url, {signal: AbortSignal.timeout(15000)});
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('HTTP ' + response.status);
  }
  // Cap the decoded response, including when the server streams compressed data.
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 6 * 1024 * 1024) throw new Error('响应超过 6 MiB');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function fetchText(url) {
  try {return await download(url);}
  catch (error) {
    if (/HTTP 4(?!29)|6 MiB/.test(error.message)) throw error;
    await delay(1000);
    return download(url);
  }
}

export async function nextSnapshot(previous, {day = beijingDay(), ifDue = false, read = fetchText,
  log = console.log} = {}) {
  if (day < previous.checked) throw new Error('本机日期早于现有快照，已停止写入');
  if (ifDue && day === previous.checked && !previous.issues.length && !rateDue(previous.fx, day)) return;
  const next = await refresh(previous, {day, fetchText: read, retry: ifDue && day === previous.checked, log});
  const added = next.models.filter(m => !previous.models.some(p => p.id === m.id));
  const count = next.models.filter(m => m.eci).length;
  log(`[AIx] ${day} · ${next.models.length} 款模型 · ECI 匹配 ${count} 款 · USD/CNY ${next.fx.rate}（${next.fx.date}）`);
  if (added.length) log('[AIx] 新收录 ' + added.map(m => m.name).join('、'));
  if (next.issues.length) log('[AIx] 待核对 ' + next.issues.map(i => i.message).join('、'));
  return next;
}

export async function readOptional(file) {
  try {return await readFile(file, 'utf8');}
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

export async function writeSnapshot(file, raw, content, dry, log) {
  if (!dry && raw !== content) {
    // Do not replace a simultaneous edit, or expose a half-written file to webpack.
    const tmp = new URL(file.href + '.' + process.pid + '.tmp');
    try {
      await writeFile(tmp, content, {flag: 'wx'});
      if (await readOptional(file) !== raw) throw new Error('快照已被其他进程改动');
      await rename(tmp, file);
    } finally {
      await rm(tmp, {force: true});
    }
  }
  log('[AIx] ' + (raw === content ? '数据无变化' : dry ? '仅检查，未写入' : '已更新本地快照'));
}

export async function update({file = path, dry = false, log = console.log, ...options} = {}) {
  const raw = await readFile(file, 'utf8');
  const next = await nextSnapshot(JSON.parse(raw), {...options, log});
  if (next) await writeSnapshot(file, raw, JSON.stringify(next, null, 2) + '\n', dry, log);
  return next;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ifDue = process.argv.includes('--if-due');
  const dry = process.argv.includes('--check');
  if (!ifDue || process.env.AIX_OFFLINE !== '1') {
    try {
      const result = await update({ifDue, dry});
      if (!ifDue && result?.issues.length) process.exitCode = 1;
    } catch (error) {
      console.warn('[AIx] ' + error.message);
      if (!ifDue) process.exitCode = 1;
    }
  }
}
