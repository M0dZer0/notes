import {useEffect, useMemo, useRef, useState} from 'react';
import clsx from 'clsx';
import {number, symbol} from './pricing.mjs';
import {layout} from './scatter.mjs';
import {Icon, Logo, Source, Switch} from './Common';
import styles from './aix.module.css';

const colors = {
  Claude: '#e7794c', GPT: '#16a187', Gemini: '#347dff', Kimi: '#44516f',
  GLM: '#1782a9', MiniMax: '#f04b88', DeepSeek: '#455cf3', Qwen: '#8b5dea', HY: '#14aec0',
};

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
  const {left, right, top, bottom, xs, ys, points, line} = useMemo(
    () => layout(rows, cost, width, height, scale), [rows, cost, width, height, scale],
  );
  const active = points.find(p => p.row.id === hover);
  function select(point) {
    setHover(null);
    // A tap can cover several markers. Keep those models reachable in the
    // detail dialog without requiring a second precise tap on the chart.
    onSelect({id: point.row.id, nearby: point.areas.nearby});
  }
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
      {points.map(p => p.label && <g key={p.row.id}>
        {p.label.end != null && <path d={`M${p.x},${p.y}L${p.label.end},${p.label.y}`}
          stroke={colors[p.row.family]} opacity=".65" />}
        <text x={p.label.x} y={p.label.y + 4} textAnchor={p.label.end < p.x ? 'end' : 'start'}
          className={styles.pointLabel}>{p.label.name}</text>
      </g>)}
    </svg>
    {points.map(p => <button type="button" key={p.row.id}
      className={clsx(styles.point, p.best && styles.best)}
      style={{left: p.x, top: p.y, '--dot': colors[p.row.family],
        clipPath: p.areas.hit, '--dot-clip': p.areas.dot}}
      aria-label={`${p.row.name}，${p.row.score} 分，${money(p.row)}，查看明细`}
      onMouseEnter={() => setHover(p.row.id)} onMouseLeave={() => setHover(null)}
      onFocus={() => setHover(p.row.id)} onBlur={() => setHover(null)}
      onClick={() => select(p)} />)}
    {active && <div className={styles.tooltip} aria-hidden="true" style={{
      left: Math.max(0, Math.min(active.x - 100, width - 204)),
      top: active.y > 95 ? active.y - 86 : active.y + 14,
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
