import {useState} from 'react';
import {Icon, Switch} from './Common';
import {presets, changeUsage, integer} from './pricing.mjs';
import styles from './aix.module.css';

function Amount({label, min, max, value, onChange}) {
  const [draft, setDraft] = useState(null);
  const invalid = draft != null && (!draft || +draft < min || +draft > max);
  return <label className={styles.amount}>
    <span>{label}</span>
    <input inputMode="numeric" type="text" autoComplete="off" aria-label={label} aria-invalid={invalid}
      value={draft ?? integer(value)}
      onFocus={e => e.target.select()}
      onChange={e => {
        const text = e.target.value.replace(/[,，\s]/g, '');
        if (!/^\d*$/.test(text)) return;
        setDraft(text);
        if (text && +text >= min && +text <= max) onChange(+text);
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={e => {if (e.key === 'Enter') e.target.blur();}} />
    {invalid && <small role="alert">范围 {min}–{integer(max)}，暂用上次的值</small>}
  </label>;
}

function Slider({title, value, onChange}) {
  return <label className={styles.slider}>
    <span>{title}</span>
    <input type="range" min="0" max="100" step="1" value={value} aria-label={title}
      aria-valuetext={value + '%'} style={{'--fill': value + '%'}}
      onChange={e => onChange(+e.target.value)} />
    <output>{value}%</output>
  </label>;
}

export default function Calculator({usage, setUsage, openSettings}) {
  const active = Object.keys(presets).find(key =>
    Object.keys(usage).every(field => usage[field] === presets[key][field]));
  const change = key => value => setUsage(changeUsage(usage, key, value));
  return <section className={styles.calculator} aria-label="用量估算">
    <div className={styles.panelHead}>
      <h2><Icon name="calculator" size={21} />用量估算<small>tokens</small></h2>
      <button className={styles.linkButton} onClick={() => setUsage(presets['日常对话'])}>
        <Icon name="reset" size={14} />重置
      </button>
    </div>
    <Switch label="用量场景" choices={Object.fromEntries(Object.keys(presets).map(k => [k, k]))}
      value={active} onChange={key => setUsage(presets[key])} />
    <div className={styles.amounts}>
      <Amount label="单次输入" min={1} max={900000} value={usage.input} onChange={change('input')} />
      <Amount label="单次输出" min={0} max={64000} value={usage.output} onChange={change('output')} />
      <Amount label="请求次数" min={1} max={100000000} value={usage.count} onChange={change('count')} />
    </div>
    <div className={styles.sliders}>
      <Slider title="缓存读取占比" value={usage.read} onChange={change('read')} />
      <Slider title="缓存写入占比" value={usage.write} onChange={change('write')} />
    </div>
    <div className={styles.calcFooter}>
      <span>普通输入占 {100 - usage.read - usage.write}%</span>
      <button className={styles.linkButton} onClick={openSettings}>
        <Icon name="settings" size={16} />计费设置
      </button>
    </div>
  </section>;
}
