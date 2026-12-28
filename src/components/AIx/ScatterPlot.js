import {useEffect, useRef, useState} from 'react';
import clsx from 'clsx';
import {frontier, number, symbol} from './pricing.mjs';
import {Icon, Logo, Source, Switch} from './Common';
import styles from './aix.module.css';

const colors = {
  Claude: '#e7794c', GPT: '#16a187', Gemini: '#347dff', Kimi: '#44516f',
  GLM: '#1782a9', MiniMax: '#f04b88', DeepSeek: '#455cf3', Qwen: '#8b5dea', HY: '#14aec0',
};

const shortName = row => row.name.replace(/^Claude /, '').replace(/^Gemini 4 /, 'Gemini ')
  .replace('DeepSeek V4.1 Flash', 'DeepSeek Flash').replace('Qwen4 35B A3B', 'Qwen4 35B');

function layout(rows, cost, width, height, scale) {
  const compact = width < 490;
  const left = 35, top = 13, right = width - 20, bottom = height - 29;
  const values = rows.map(r => Math.log10(r[cost]));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, 0.85) * 1.12;
  const mid = (min + max) / 2;
  const x = log => (left + right) / 2 + (log - mid) / span * (right - left);
  const y = score => bottom - (score - scale.min) * (bottom - top) / (scale.max - scale.min);
  const ys = [];
  for (let i = scale.min; i <= scale.max; i += scale.step) ys.push({label: i, y: y(i)});
  const xs = [];
  for (let i = Math.floor(mid - span / 2); i <= Math.ceil(mid + span / 2); i++) {
    for (const multiple of span > 1.5 ? [1, 2, 5] : [1, 1.5, 2, 3, 4, 5, 7]) {
      const amount = multiple * 10 ** i;
      const px = x(Math.log10(amount));
      if (px < left || px > right || px - (xs.at(-1)?.x ?? -Infinity) < (compact ? 55 : 52)) continue;
      xs.push({x: px, label: amount < 0.0001 || amount >= 1e6
        ? Number(amount.toPrecision(3)).toExponential() : Number(amount.toPrecision(3)).toString()});
    }
  }

  const best = frontier(rows, cost);
  const line = best.map(row => [x(Math.log10(row[cost])), y(row.score)]);
  const points = rows.map(row => ({
    row, best: best.includes(row), x: x(Math.log10(row[cost])), y: y(row.score),
  })).sort((a, b) => Number(b.best) - Number(a.best) || b.row.score - a.row.score);

  // Separate the 24px hit areas symmetrically. Keep each dot at its true
  // coordinates within the target, with a leader only for near-coincident data.
  for (const p of points) {
    p.tx = p.x;
    p.ty = p.y;
  }
  for (let pass = 0; pass < 60; pass++) {
    let moved = false;
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      for (let j = 0; j < i; j++) {
        const b = points[j];
        const dx = a.tx - b.tx;
        const dy = a.ty - b.ty;
        if (Math.max(Math.abs(dx), Math.abs(dy)) >= 24.5) continue;
        const axis = Math.abs(dx) > Math.abs(dy) ? 'tx' : 'ty';
        const d = a[axis] - b[axis];
        const shift = (Math.sign(d || 1) * 25 - d) / 2;
        a[axis] += shift;
        b[axis] -= shift;
        moved = true;
      }
      a.tx = Math.max(left + 7, Math.min(width - 12, a.tx));
      a.ty = Math.max(8, Math.min(bottom - 5, a.ty));
    }
    if (!moved) break;
  }
  const boxes = [];
  const offset = d => Math.max(-6, Math.min(6, d));
  for (const p of points) {
    p.cx = p.tx + offset(p.x - p.tx);
    p.cy = p.ty + offset(p.y - p.ty);
    boxes.push([p.cx - 10, p.cy - 10, p.cx + 10, p.cy + 10]);
  }
  // Anchor legible names at efficient choices first, then use vacant space.
  let remaining = compact ? 6 : 12;
  for (const p of points) {
    if (!remaining) break;
    const name = shortName(p.row);
    const w = name.length * 6.35 + 2;
    for (const [dx, dy] of [[-w / 2, -19], [12, 0], [-w - 12, 0], [-w / 2, 19], [-w + 10, -19], [-w + 10, 19], [0, -19], [0, 19]]) {
      const tx = p.cx + dx;
      const ty = p.cy + dy;
      if (tx < left || tx + w > width || ty < 9 || ty > bottom - 6) continue;
      if (boxes.some(([x1, y1, x2, y2]) =>
        tx < x2 && tx + w > x1 && ty - 8 < y2 && ty + 8 > y1)) continue;
      p.label = {name, x: tx, y: ty};
      boxes.push([tx - 5, ty - 11, tx + w + 5, ty + 11]);
      remaining--;
      break;
    }
  }
  return {left, right, bottom, top, xs, ys, points, line};
}

function Plot({rows, cost, currency, onSelect, scale}) {
  const ref = useRef(null);
  const [size, setSize] = useState({width: 660, height: 236});
  const [hover, setHover] = useState(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const {width, height} = entry.contentRect;
      if (width && height) setSize({width, height});
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const {width, height} = size;
  const {left, right, top, bottom, xs, ys, points, line} = layout(rows, cost, width, height, scale);
  const active = points.find(p => p.row.id === hover);
  const path = line.map(([x, y], i) => (i ? 'L' : 'M') + x + ',' + y).join(' ');
  const money = row => symbol(currency) + number(row[cost], cost === 'total');
  return <div ref={ref} className={styles.plot}>
    <svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <defs>
        <linearGradient id="aix-area" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--home-accent)" stopOpacity=".16" />
          <stop offset="100%" stopColor="var(--home-accent)" stopOpacity=".01" />
        </linearGradient>
      </defs>
      {ys.map(t => <g key={t.label}>
        <text x={left - 11} y={t.y + 4} textAnchor="end">{t.label}</text>
        <line x1={left} x2={right} y1={t.y} y2={t.y} />
      </g>)}
      {xs.map(t => <g key={t.label}>
        <line x1={t.x} x2={t.x} y1={top} y2={bottom} />
        <text x={t.x} y={bottom + 21} textAnchor="middle">{t.label}</text>
      </g>)}
      {line.length > 1 && <>
        <path d={path + 'V' + bottom + 'H' + line[0][0] + 'Z'} fill="url(#aix-area)" />
        <path d={path} stroke="var(--home-accent)" fill="none" strokeWidth="1.7" strokeDasharray="5 4" />
      </>}
      {points.map(p => <g key={p.row.id}>
        {(p.x !== p.cx || p.y !== p.cy) && <>
          <circle cx={p.x} cy={p.y} r="1.6" fill={colors[p.row.family]} />
          <path d={`M${p.x},${p.y}L${p.cx},${p.cy}`} stroke={colors[p.row.family]} />
        </>}
        {p.label && <text x={p.label.x} y={p.label.y + 4} className={styles.pointLabel}>
          {p.label.name}
        </text>}
      </g>)}
    </svg>
    {points.map(p => <button type="button" key={p.row.id}
      className={clsx(styles.point, p.best && styles.best)}
      style={{left: p.tx, top: p.ty, '--dot': colors[p.row.family],
        '--dx': p.cx - p.tx + 'px', '--dy': p.cy - p.ty + 'px'}}
      aria-label={`${p.row.name}，${p.row.score} 分，${money(p.row)}，查看明细`}
      onMouseEnter={() => setHover(p.row.id)} onMouseLeave={() => setHover(null)}
      onFocus={() => setHover(p.row.id)} onBlur={() => setHover(null)}
      onClick={() => {setHover(null); onSelect(p.row);}} />)}
    {active && <div className={styles.tooltip} aria-hidden="true" style={{
      left: Math.max(0, Math.min(active.cx - 100, width - 204)),
      top: active.cy > 95 ? active.cy - 86 : active.cy + 14,
    }}>
      <strong><Logo family={active.row.family} size={16}/>{active.row.name} {active.row.badge}</strong>
      <span>{active.row.index} {active.row.score} 分 · {money(active.row)}{cost === 'task' && ' / 任务'}</span>
    </div>}
  </div>;
}

export default function ScatterPlot({rows, options, setVersion, cost, setCost, onSelect, onInfo}) {
  const {version, currency, catalog: {benchmarks, scales}} = options;
  const benchmark = benchmarks[version];
  const data = rows.filter(row => row.score != null && row[cost] > 0);
  return <section className={styles.chart} aria-label="能力与成本">
    <div className={styles.panelHead}>
      <h2>能力与成本</h2>
      <label className={styles.version}>
        <select aria-label="评测快照" value={version} onChange={e => setVersion(e.target.value)}>
          {Object.entries(benchmarks).map(([key, b]) =>
            <option value={key} key={key}>{b.label} · {b.date.slice(5).replace('-', '/')}</option>)}
        </select>
        <Icon name="down" size={13} />
      </label>
    </div>
    <div className={styles.axes}>
      <span>{benchmark.short} 综合分 ↑</span>
      <button onClick={onInfo}><i />成本前沿<Icon name="help" size={13}/></button>
    </div>
    {data.length > 0
      ? <Plot rows={data} cost={cost} currency={currency} onSelect={onSelect} scale={scales[version]} />
      : <div className={styles.noScores}>当前筛选下没有可比评分，可切换评测快照或调整筛选。</div>}
    <div className={styles.chartFoot}>
      <Source href={benchmark.url}>{benchmark.publisher}</Source>
      <small>{data.length} / {rows.length} 款可比</small>
      <div className={styles.xAxis}>
        {version === 'current'
          ? <Switch label="横轴计费方式" choices={{total: '预估费用', task: '实测任务成本'}}
              value={cost} onChange={setCost} />
          : '预估费用'}
        <span>（{currency.toUpperCase()}，对数轴）→</span>
      </div>
    </div>
  </section>;
}
