import {useState} from 'react';
import {families} from '../../data/aix.mjs';
import {providers} from '../../data/aix-exchange.mjs';
import {eciFile} from '../../data/aix-sources.mjs';
import {appliedRate, defaults, integer, number, symbol} from './pricing.mjs';
import {Icon, Logo, Modal, Source, Switch} from './Common';
import styles from './aix.module.css';

function RateSource({quote}) {
  return <Source href={quote.url}>{providers[quote.provider].name} · {quote.date}</Source>;
}

function PriceSettings({draft, change, hyDiscountAvailable}) {
  return (
    <>
      <div className={styles.setting}>
        <strong>国内模型报价</strong>
        <Switch label="国内模型报价" value={draft.market} choices={{usd: '国际站', cny: '中国站'}}
          onChange={v => change('market', v)} />
      </div>
      <p>适用于 Kimi、GLM、MiniMax、DeepSeek、Qwen 和 HY。GPT、Claude、Gemini 始终使用官网美元价。</p>
      <div className={styles.setting}>
        <strong>缓存写入时长</strong>
        <Switch label="缓存写入时长" value={draft.extended ? 'long' : 'short'}
          choices={{short: '短时', long: '长时'}} onChange={v => change('extended', v === 'long')} />
      </div>
      <p>GPT 使用 30 分钟或 12 小时。Claude、Kimi、Qwen 使用 5 分钟或 1 小时。未提供分档的模型使用默认费率。</p>
      <div className={styles.setting}>
        <strong>DeepSeek 时段</strong>
        <Switch label="DeepSeek 时段" value={draft.offPeak ? 'off' : 'peak'}
          choices={{peak: '高峰', off: '空闲'}} onChange={v => change('offPeak', v === 'off')} />
      </div>
      <p>北京时间周一至周五 09:00–12:00、14:00–18:00 为高峰，中国法定节假日除外。</p>
      {hyDiscountAvailable && <><div className={styles.setting}>
        <strong>Hy4 折扣</strong>
        <Switch label="Hy4 折扣" value={draft.hyPromo ? 'on' : 'off'}
          choices={{off: '目录价', on: '限时五折'}} onChange={v => change('hyPromo', v === 'on')} />
      </div>
      <p>优惠截至北京时间 2026-12-31 23:59:59，Hy4.1 Flash 不参与。</p></>}
    </>
  );
}

export function Settings({options, exchange, hyDiscountAvailable, rateOnly, onApply, onClose}) {
  const [draft, setDraft] = useState(options);
  const change = (key, value) => setDraft({...draft, [key]: value});
  const auto = draft.exchange === null;
  const valid = auto || +draft.exchange >= 0.01 && +draft.exchange <= 100;
  const {quote, status, refresh} = exchange;
  return <Modal title={rateOnly ? '汇率设置' : '计费设置'} onClose={onClose}>
    <form onSubmit={e => {
      e.preventDefault();
      if (valid) onApply({...draft, exchange: auto ? null : +draft.exchange});
    }}>
      {!rateOnly && <PriceSettings draft={draft} change={change} hyDiscountAvailable={hyDiscountAvailable} />}
      <div className={styles.setting}>
        <strong>换算汇率</strong>
        <Switch label="汇率模式" value={auto ? 'auto' : 'manual'} choices={{auto: '自动', manual: '自定义'}}
          onChange={mode => change('exchange', mode === 'auto' ? null : draft.exchange ?? quote.rate)} />
      </div>
      <div className={styles.fxBox}>
        <div className={styles.setting}>
          <label>1 USD = <input type="number" inputMode="decimal" min="0.01" max="100" step="any" required
            aria-label="每美元兑换人民币" aria-invalid={!valid} value={draft.exchange ?? quote.rate}
            onChange={e => change('exchange', e.target.value)} /> CNY</label>
          <button type="button" className={styles.linkButton} onClick={refresh} disabled={status === 'checking'}>
            <Icon name="reset" size={14} />{status === 'checking' ? '刷新中' : '刷新汇率'}
          </button>
        </div>
        <p aria-live="polite">
          <RateSource quote={quote} />{!auto && ' · 参考价 ' + quote.rate}
          {status === 'failed' && <span>刷新失败，已保留上次参考价。</span>}
          {status === 'retained' && <span>来源返回了更早的数据，已保留较新的参考价。</span>}
          {status === 'verified' && <span>已核对最新可用参考价。</span>}
        </p>
      </div>
      <p>{!valid ? '请输入 0.01 到 100 之间的汇率。' : auto
        ? '按交易日自动更新。直接修改数值可切换为自定义汇率。'
        : '刷新仅更新参考价。选择“自动”可重新跟随参考价。'}</p>
      <div className={styles.actions}>
        {rateOnly
          ? <button type="button" className={styles.linkButton} onClick={onClose}>取消</button>
          : <button type="button" className={styles.linkButton} onClick={() => setDraft({
            ...defaults, currency: options.currency, version: options.version,
          })}>恢复默认</button>}
        <button className={styles.primary} type="submit" disabled={!valid}>应用设置</button>
      </div>
    </form>
  </Modal>;
}

export function Info({onClose, reference, feed}) {
  const {asOf, benchmarks, issues, models, generatedAt} = feed.catalog;
  const published = generatedAt && new Date(Date.parse(generatedAt) + 8 * 3600000)
    .toISOString().slice(0, 16).replace('T', ' ');
  const added = models.filter(m => m.firstSeen === asOf);
  const quotes = models.flatMap(m => [m.usd, m.cny].filter(Boolean));
  return <Modal title="数据与计算说明" onClose={onClose}>
    <h3>最近检查 · {asOf}（北京时间）</h3>
    {feed.status !== 'local' && <div className={styles.syncStatus}>
      <span role="status">
        {feed.status === 'checking' ? '正在检查线上数据…' : feed.status === 'online'
          ? '线上数据已同步' : generatedAt ? '暂时无法同步，正在使用上次数据' : '暂时无法同步，正在使用站点快照'}
        {published && <span>数据生成于 {published}（北京时间）</span>}
      </span>
      <button className={styles.linkButton} type="button" disabled={feed.status === 'checking'} onClick={feed.refresh}>
        <Icon name="reset" size={14} />检查更新
      </button>
    </div>}
    <p>每日检查官方定价和 Epoch 评分。模型先收录价格，匹配到相同版本的评测后再加入图表。数据源暂时不可用时保留上次核对的记录。</p>
    <div className={styles.snapshot}>
      <div>当日核对报价<strong>{quotes.filter(p => p.checked === asOf).length} / {quotes.length}</strong></div>
      <div>ECI 覆盖模型<strong>{models.filter(m => m.eci).length} / {models.length}</strong></div>
      <div>当日新收录<strong>{added.length} 款</strong></div>
    </div>
    {added.length > 0 && <p>本次新增 {added.map(m => m.name).join('、')}。</p>}
    {issues.length > 0 && <p className={styles.notice}>下列来源或条目尚待核对。{issues.map(i => i.message).join('、')}。</p>}
    <h3>如何读这张图</h3>
    <p>越靠左费用越低，越靠上综合分越高。横轴按对数排列，相同间距表示相同倍数。虚线连接成本前沿上的模型。在当前结果内，它们没有费用更低且分数不低、或同价但分数更高的替代项。点击圆点或表格行查看明细。</p>
    <h3>综合分从哪里来</h3>
    <p>默认使用 <Source href={benchmarks.eci.url}>Epoch AI · Epoch Capabilities Index</Source>。ECI 根据 50 多项测试的难度和模型表现估计综合能力。分数越高，综合表现越强。模型分差较小时，可在详情参考可信区间。
      <Source href={eciFile}>{benchmarks.eci.date} 核对的原始数据</Source> 由 Epoch AI 提供，采用 <Source href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Source> 许可。本页按模型版本筛选并展示。</p>
    <p><Source href={benchmarks.current.url}>Artificial Analysis Intelligence Index</Source> 保留 {benchmarks.current.date} 的固定快照。
      <Source href={benchmarks.current.method}>v5.1.1 评测方法</Source> 包含 9 项评测，知识工作、编程、科学、通用能力各占 25%。题目以英语为主，部分测试集非公开。分数并非答题正确率，也不能单独代表中文体验。</p>
    <p>切换至 <Source href={benchmarks.archive.url}>{benchmarks.archive.date} 历史榜</Source> 可查看 Benchmark Almanac 归档的 AA 榜单，每款取该快照收录的最佳配置。
      <Source href={benchmarks.archive.method}>版本变化</Source> 会影响分数。各榜单独立排序，切换榜单不改变报价。</p>
    <p>没有匹配版本的模型不计入图表和前沿。点击“其他快照”或“专项评测”可在详情查看可用成绩。表格中的短条表示该分数在当前纵轴的位置。</p>
    <h3>两种费用有什么区别</h3>
    <p>“预估费用”固定所有模型的输入、输出和请求次数。单次输入已包含读取和写入。两个滑块表示它们分别占总输入的比例，合计至多 100%。输出应包含收费的思考 tokens。同一段文字在不同模型上的 token 数可能不同。</p>
    <div className={styles.formula}>
      折算输入 = 普通占比 × 输入价 + 写入占比 × 写入价 + 读取占比 × 读取价<br/>
      预估费用 =（单次输入 × 折算输入 + 单次输出 × 输出价）× 请求次数 ÷ 1,000,000
    </div>
    <p>比例代表一批请求的平均值。若单次输入短于已核实的缓存门槛，则全部按普通输入计。实际命中还取决于前缀、缓存块和过期时间。用量预设用于试算，非实测平均值。</p>
    <p>“实测任务成本”取自 <Source href="https://artificialanalysis.ai/methodology/">AA 的 Cost per Task</Source>，根据各模型在评测任务中实际消耗的 tokens 加权计算，只随显示汇率换算，与本页用量和厂商折扣设置无关。</p>
    <h3>美元兑人民币</h3>
    <p>当前参考价为 1 USD = {reference.rate} CNY，来自 <RateSource quote={reference} />。汇率单独更新。优先采用中国外汇交易中心公布的人民币中间价。若欧洲央行的交叉汇率日期更新，则使用该值。休市时保留最近可用价。</p>
    <p>网页通过 <Source href="https://frankfurter.dev/providers/cfets/">Frankfurter</Source> 按来源复查汇率。币种切换只改变显示单位，可在计费设置中改用自定义汇率。</p>
    <h3>报价来源</h3>
    <p>标准按量文本 API，每百万 tokens 计价。未纳入套餐、税费、免费额度、批处理、工具调用和额外存储费用。默认按国际站、高峰、短时缓存和目录价估算。每款模型的核对日期见详情，账单以厂商为准。</p>
    <div className={styles.sources}>
      {Object.entries(families).map(([key, family]) => <div key={key}>
        <Logo family={key}/><b>{key}</b>
        <Source href={family.usd}>国际站</Source>
        {family.cny && <Source href={family.cny}>中国站</Source>}
        {family.cache && <Source href={family.cache}>缓存</Source>}
      </div>)}
    </div>
    <p>品牌图标来自 <Source href="https://github.com/lobehub/lobe-icons">Lobe Icons</Source>（MIT）。</p>
  </Modal>;
}

function CopyID({id}) {
  const [status, setStatus] = useState('');
  return <button className={styles.copy} aria-label={'复制 API ID ' + id}
    onClick={async () => {
      try {
        await navigator.clipboard.writeText(id);
        setStatus('已复制');
      } catch {
        setStatus('请手动复制');
      }
    }}>
    {id} <Icon name={status === '已复制' ? 'check' : 'copy'} size={14} />
    <span aria-live="polite">{status}</span>
  </button>;
}

export function Details({row, usage, options, onClose, nearby, onSelect}) {
  const {benchmarks, hyDiscountAvailable} = options.catalog;
  const conversion = appliedRate(options);
  const family = families[row.family];
  const currency = symbol(options.currency);
  const delta = row.baseline - row.total;
  const benchmark = benchmarks[options.version];
  const others = Object.entries(benchmarks).filter(([k]) => k !== options.version && row[k]);
  const amount = v => currency + number(v, true);
  const price = v => currency + number(v);
  return <Modal onClose={onClose} title={<><Logo family={row.family} size={26}/>{row.name}</>}>
    <CopyID key={row.id} id={row.id} />
    {nearby.length > 1 && <div className={styles.nearby} role="group" aria-label="图中相邻模型">
      <span>图中相邻模型 · {benchmark.short}</span>
      {nearby.map(m => <button type="button" key={m.id} aria-pressed={row.id === m.id}
        onClick={() => onSelect(m.id)}>
        <Logo family={m.family} size={16} />{m.name} <b>{m.score}</b>
      </button>)}
    </div>}
    <div className={styles.quote}>
      <div><span>{integer(usage.count)} 次预估费用</span><strong>{amount(row.total)}</strong></div>
      <div><span>单次费用</span><strong>{price(row.total / usage.count)}</strong></div>
    </div>
    <p>全部按普通输入计为 {amount(row.baseline)}，当前
      {Math.abs(delta) < 1e-10 ? '费用相同' :
        (delta > 0 ? '节省 ' : '增加 ') + amount(Math.abs(delta)) + '（' + (Math.abs(delta) * 100 / row.baseline).toFixed(1) + '%）'}。
    </p>
    <h3>费用拆分 · {options.currency.toUpperCase()}</h3>
    <div className={styles.breakdown}>
      <div><span>计费项</span><span>总 tokens</span><span>单价 / 百万</span><span>小计</span></div>
      {Object.entries({input: '普通输入', write: '写入 ' + (row.ttl || ''), read: '缓存读取', output: '输出'}).map(([key, label]) =>
        <div key={key}>
          <span>{label}</span><span>{integer(row.tokens[key])}</span>
          <span>{number(row[key])}</span><span>{number(row.tokens[key] * row[key] / 1e6, true)}</span>
        </div>)}
    </div>
    <p>折算输入为 {price(row.effective)} / 百万 tokens。总额按未舍入金额计算。</p>
    {row.tooShort && <p className={styles.notice}>单次输入不足 {integer(family.min)} tokens，本次不计缓存命中或写入。</p>}
    <h3>{benchmark.label} 综合分 · {benchmark.date}</h3>
    <p>{row.score != null ? <><b>{row.score} 分</b>{row.mode && ' · ' + row.mode}</> : '该快照暂无对应分数'}
      {row.task != null && <> · AA 实测每任务成本 {price(row.task)}</>}　<Source href={benchmark.url}>评测原榜</Source>
    </p>
    {options.version === 'eci' && row.eci?.low != null &&
      <p>Epoch AI 估计的可信区间为 {row.eci.low} 至 {row.eci.high} 分。</p>}
    {others.map(([key, board]) => <p key={key}>
      <Source href={board.url}>{board.label} · {board.date}</Source>　{row[key].value} 分{row[key].mode && ' · ' + row[key].mode}
    </p>)}
    {row.supplement && <>
      <h3>专项评测 · {row.supplement.date} · {row.supplement.mode}</h3>
      {row.supplement.results.map(item => <p key={item.url}>
        <Source href={item.url}>{item.name}</Source>　{item.value}
      </p>)}
      <p>Arena 的独立榜单采用不同的评分尺度，未计入综合分。</p>
    </>}
    <h3>{family.company} · {row.source === 'cny' ? '中国站' : '国际站'}{row.tier && ' · ' + row.tier}</h3>
    <p>报价核对于 {row.priceDate}。{row.firstSeen && '首次收录于 ' + row.firstSeen + '。'}
      {row.revision && '当前接口对应 ' + row.revision + '，仅匹配此版本的评测。'}</p>
    {row.fallback && <p className={styles.notice}>所选市场暂无有效报价，已采用另一市场的官方价格。</p>}
    {row.above && <p>总输入超过 {integer(row.above)} tokens 时，整次按长上下文价格计费。</p>}
    {row.note && (row.id !== 'hy4' || hyDiscountAvailable) && <p>{row.note}</p>}
    <p>{family.note}{family.min && ' 可缓存前缀至少 ' + integer(family.min) + ' tokens。'}</p>
    {(row.source !== options.currency || row.task != null && options.currency === 'cny') &&
      <p>跨币种费用按 1 USD = {conversion.rate} CNY 换算。{conversion.date
        ? <RateSource quote={conversion} /> : '使用自定义汇率。'}</p>}
    <div className={styles.detailLinks}>
      <Source href={row.priceUrl}>官方定价</Source>
      {family.cache && <Source href={family.cache}>缓存规则</Source>}
      {row.task != null && <Source href="https://artificialanalysis.ai/methodology/">AA 任务成本口径</Source>}
    </div>
  </Modal>;
}
