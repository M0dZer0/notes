import {useState} from 'react';
import Layout from '@theme/Layout';
import {families} from '../data/aix.mjs';
import {providers} from '../data/aix-exchange.mjs';
import {appliedRate, defaults, estimate, number, presets, sortRows} from '../components/AIx/pricing.mjs';
import useExchange from '../components/AIx/useExchange';
import useCatalog from '../components/AIx/useCatalog';
import {Icon, Switch} from '../components/AIx/Common';
import ScatterPlot from '../components/AIx/ScatterPlot';
import Calculator from '../components/AIx/Calculator';
import ModelTable from '../components/AIx/ModelTable';
import {Details, Info, Settings} from '../components/AIx/Panels';
import styles from '../components/AIx/aix.module.css';

const normalize = value => value.toLowerCase().replace(/[\s._-]+/g, '');
const byScore = {key: 'score', ascending: false};

export default function AIx() {
  const [settings, setSettings] = useState(defaults);
  const feed = useCatalog();
  const {asOf, fx, models, issues, recentlyAdded, hyDiscountAvailable} = feed.catalog;
  const exchange = useExchange(fx);
  const options = {...settings, reference: exchange.quote, catalog: feed.catalog};
  const conversion = appliedRate(options);
  const [usage, setUsage] = useState(presets['日常对话']);
  const [cost, setCost] = useState('total');
  const [selected, setSelected] = useState([]);
  const [query, setQuery] = useState('');
  const [onlyRated, setOnlyRated] = useState(false);
  const [onlyRecent, setOnlyRecent] = useState(false);
  const [sort, setSort] = useState(byScore);
  const [panel, setPanel] = useState(null);
  const close = () => setPanel(null);
  const info = () => setPanel('info');
  const reset = () => {setSelected([]); setQuery(''); setOnlyRated(false); setOnlyRecent(false);};
  const chooseCost = key => {
    if (key !== 'task' && sort.key === 'task') setSort(byScore);
    setCost(key);
  };
  const rows = models
    .filter(m => !selected.length || selected.includes(m.family))
    .filter(m => !onlyRated || m[options.version])
    .filter(m => !onlyRecent || recentlyAdded.has(m.id))
    .filter(m => normalize([m.name, m.id, m.revision, m.family, families[m.family].company, m.note].join(' ')).includes(normalize(query)))
    .map(m => estimate(m, usage, options));
  const detail = panel?.id && rows.find(row => row.id === panel.id);
  const adjustments = [
    options.extended && '长时写入', options.offPeak && 'DeepSeek 空闲价',
    options.hyPromo && hyDiscountAvailable && 'Hy4 五折',
  ].filter(Boolean);

  return <Layout title="AIx" description="按调用量和缓存读写比较大模型 API 费用，查看 Epoch ECI 和 Artificial Analysis 综合能力评分。">
    <main className={styles.page}>
      <div className={styles.wrap}>
        <header className={styles.intro}>
          <h1 aria-label="AIx">AI<span>x</span></h1>
          <div className={styles.subtitle}>
            <strong>大模型 API 价格与能力</strong>
            <span>{Object.keys(families).length} 个系列 · {models.length} 款模型 · {issues.length ? '部分更新' : '更新于'} {asOf.replaceAll('-', '.')}</span>
          </div>
          <div className={styles.controls}>
            <button className={styles.linkButton} onClick={info} aria-label="数据说明">
              <Icon name="book" size={17}/><span>数据说明</span>
            </button>
            <button className={styles.fxSummary} onClick={() => setPanel('exchange')} title="汇率设置" aria-haspopup="dialog">
              <strong>1 USD = {number(conversion.rate)} CNY <Icon name="down" size={12} /></strong>
              <span>{conversion.date
                ? providers[conversion.provider].label + ' · ' + conversion.date.slice(5).replace('-', '/')
                : '自定义汇率'}</span>
            </button>
            <Switch value={options.currency} label="显示币种" choices={{usd: '$ USD', cny: '¥ CNY'}}
              onChange={currency => setSettings({...settings, currency})}/>
          </div>
        </header>
        <div className={styles.panels}>
          <ScatterPlot rows={rows} options={options} cost={cost} setCost={chooseCost}
            setVersion={version => {
              setSettings({...settings, version});
              if (version !== 'current') chooseCost('total');
            }} onSelect={setPanel} onInfo={info} />
          <Calculator usage={usage} setUsage={setUsage} openSettings={() => setPanel('settings')} />
        </div>
        {!!adjustments.length && <button className={styles.changed} onClick={() => setPanel('settings')}>
          <Icon name="settings" />{adjustments.join(' · ')}<Icon name="right" size={13} />
        </button>}
        <ModelTable rows={sortRows(rows, sort)} sort={sort} setSort={setSort} options={options}
          usage={usage} query={query} setQuery={setQuery} selected={selected} setSelected={setSelected}
          onlyRated={onlyRated} setOnlyRated={setOnlyRated} onlyRecent={onlyRecent} setOnlyRecent={setOnlyRecent}
          reset={reset} onSelect={setPanel}
          showTask={cost === 'task'} onInfo={info} />
        {panel === 'info' && <Info onClose={close} reference={exchange.quote} feed={feed} />}
        {(panel === 'settings' || panel === 'exchange') && <Settings options={settings}
          exchange={exchange} hyDiscountAvailable={hyDiscountAvailable} rateOnly={panel === 'exchange'} onClose={close}
          onApply={value => {setSettings(value); close();}} />}
        {detail && <Details row={detail} options={options} usage={usage} onClose={close}
          nearby={rows.filter(r => panel.nearby?.includes(r.id) && r.score != null).sort((a, b) => b.score - a.score)}
          onSelect={id => setPanel({...panel, id})} />}
      </div>
    </main>
  </Layout>;
}
