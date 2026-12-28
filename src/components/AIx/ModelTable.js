import clsx from 'clsx';
import {families} from '../../data/aix.mjs';
import {makeCsv, integer, number, symbol} from './pricing.mjs';
import {Icon, Logo} from './Common';
import styles from './aix.module.css';

const columns = {
  name: '模型', input: '输入', output: '输出',
  write: '缓存写入', read: '缓存读取', effective: '折算输入', total: '预估费用',
};
const hints = {
  input: '未命中且未写入缓存的输入单价',
  write: '每百万写入 tokens 的完整价格，含输入费。未另列时按输入价估算',
  read: '从缓存读取的输入单价',
  effective: '按未缓存、写入和读取占比加权的每百万输入 tokens 成本',
  total: '当前用量下所有请求的总费用',
};

function exportRows(rows, usage, options) {
  const file = new Blob([makeCsv(rows, usage, options)], {type: 'text/csv;charset=utf-8'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = 'AIx-' + options.catalog.asOf + '-' + options.currency + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function Score({row, showTask, scale}) {
  if (row.score == null) return <span className={styles.missing}>
    {row.supplement ? '专项评测' : row.archive || row.current || row.eci ? '其他快照' : '待评测'}
  </span>;
  return <span className={styles.score}>
    <b>{row.score}</b>
    {!showTask && <span><i style={{width: (row.score - scale.min) / (scale.max - scale.min) * 100 + '%'}} /></span>}
  </span>;
}

function Row({row, options, showTask, select}) {
  const {currency, version, catalog: {asOf, recentlyAdded, scales}} = options;
  const recent = recentlyAdded.has(row.id);
  const tag = row.priceDate < asOf ? '沿用旧价' : row.fallback ? row.source.toUpperCase() + ' 报价'
    : row.tooShort ? '未达缓存门槛' : row.badge || row.tier || (recent ? '新收录' : '');
  return <tr onClick={select}>
    <td className={styles.modelCell}>
      <button onClick={e => {e.stopPropagation(); select();}}
        aria-label={'查看 ' + row.name + (tag ? ' ' + tag : '') + ' 明细'}>
        <Logo family={row.family} size={25} />
        <span>{row.name}{tag && <> <small>{tag}</small></>}</span>
      </button>
    </td>
    <td className={styles.scoreCell} data-label={row.index + ' 综合分'}>
      <Score row={row} showTask={showTask} scale={scales[version]} />
    </td>
    {showTask && <td data-label="单任务成本" className={styles.taskCell}>
      {row.task == null ? '—' : symbol(currency) + number(row.task)}
    </td>}
    {['input', 'output', 'write', 'read', 'effective'].map(key =>
      <td key={key} data-label={columns[key]} className={styles[key]}>
        {key === 'write' && !row.explicitWrite
          ? <span className={styles.same}>同输入</span>
          : number(row[key])}
        {key === 'write' && row.ttl && <small> {row.ttl}</small>}
      </td>)}
    <td className={styles.total} data-label="预估费用">
      <strong>{symbol(currency)}{number(row.total, true)}</strong>
      <Icon name="right" size={14} />
    </td>
  </tr>;
}

export default function ModelTable({rows, usage, options, sort, setSort, query, setQuery,
  selected, setSelected, onlyRated, setOnlyRated, onlyRecent, setOnlyRecent, reset, onSelect, showTask, onInfo}) {
  const {currency, market, version, catalog: {benchmarks}} = options;
  const headers = {name: columns.name, score: benchmarks[version].short + ' 综合分',
    ...(showTask && {task: '任务成本'}), ...columns};
  function changeSort(key) {
    setSort({key, ascending: key === sort.key ? !sort.ascending : key !== 'score'});
  }
  const toggle = key => setSelected(selected.includes(key)
    ? selected.filter(k => k !== key) : [...selected, key]);
  return <section className={styles.compare} aria-label="模型对比">
    <div className={styles.tools}>
      <h2>模型对比<span aria-live="polite">{rows.length}</span></h2>
      <div className={styles.search}>
        <Icon name="search" size={18}/>
        <input type="text" value={query} aria-label="搜索模型、厂商或 API ID"
          placeholder="搜索模型或 API ID" onChange={e => setQuery(e.target.value)} />
        {query && <button aria-label="清空搜索" onClick={() => setQuery('')}><Icon name="close" /></button>}
      </div>
      <button className={styles.outline} disabled={!rows.length} onClick={() => exportRows(rows, usage, options)}
        aria-label="导出 CSV"><Icon name="download"/><span>导出 CSV</span></button>
    </div>
    <div className={styles.filters}>
      <div role="group" aria-label="筛选模型系列，可多选" className={styles.brands}>
        <button aria-pressed={!selected.length} onClick={() => setSelected([])}>全部</button>
        {Object.keys(families).map(key => <button key={key}
          aria-pressed={selected.includes(key)} onClick={() => toggle(key)}>
          <Logo family={key} size={17} />{key}
        </button>)}
      </div>
      <div className={styles.conditions}>
        <label className={styles.checkbox} title="以最近一次检查日期为准，包含首次收录的模型及接口换版">
          <input type="checkbox" checked={onlyRecent} onChange={e => setOnlyRecent(e.target.checked)} />
          近 7 天收录
        </label>
        <label className={styles.checkbox}>
          <input type="checkbox" checked={onlyRated} onChange={e => setOnlyRated(e.target.checked)} />
          仅看有评分
        </label>
      </div>
    </div>
    <div className={styles.tableInfo}>
      <span>{market === 'usd' ? '国际站' : '中国站优先'} · {currency.toUpperCase()} / 百万 tokens</span>
      <span>预估费用按 {integer(usage.count)} 次请求计算</span>
      <button onClick={onInfo} aria-label="查看计价与评分说明"><Icon name="help" size={15} /></button>
      <div className={styles.mobileSort}>
        <select value={sort.key} aria-label="排序指标" onChange={e => changeSort(e.target.value)}>
          {Object.entries(headers).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select>
        <button aria-label={sort.ascending ? '改为降序' : '改为升序'} onClick={() => changeSort(sort.key)}>
          <Icon name={sort.ascending ? 'ascend' : 'descend'}/>
        </button>
      </div>
    </div>
    <table className={clsx(styles.table, showTask && styles.showTask)} aria-label="API 价格与模型能力">
      <thead><tr>
        {Object.entries(headers).map(([key, title]) =>
          <th key={key} scope="col" aria-sort={sort.key !== key ? 'none' : sort.ascending ? 'ascending' : 'descending'}>
            <button onClick={() => changeSort(key)} title={hints[key] ?? '按' + title + '排序'}>
              {title}<Icon size={15} name={sort.key !== key ? 'sort' : sort.ascending ? 'ascend' : 'descend'} />
            </button>
          </th>)}
      </tr></thead>
      <tbody>
        {rows.map(row => <Row key={row.id} row={row} options={options} showTask={showTask}
          select={() => onSelect(row)} />)}
      </tbody>
    </table>
    {!rows.length && <div className={styles.empty}>
      没有符合条件的模型
      <button className={styles.linkButton} onClick={reset}>清除筛选</button>
    </div>}
    {!!rows.length && <div className={styles.tableFoot}>
      <span>{benchmarks[version].label} · {rows.filter(r => r.score != null).length} 款有评分</span>
      <span>“同输入”按普通输入价计费。点开模型可查费用拆分和来源。</span>
    </div>}
  </section>;
}
