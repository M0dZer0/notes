import {useEffect, useRef} from 'react';
import useBaseUrl from '@docusaurus/useBaseUrl';
import clsx from 'clsx';
import {families} from '../../data/aix.mjs';
import styles from './aix.module.css';

const paths = {
  help: 'M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20M12 11v6M12 7h.01',
  book: 'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1Zm0 0v14',
  reset: 'M3 11a9 9 0 1 1 1.6 6M3 5v6h6',
  settings: 'M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2.25 2.25 0 1 0-4.5 0 2.25 2.25 0 1 0 4.5 0M18.5 17a2.25 2.25 0 1 0-4.5 0 2.25 2.25 0 1 0 4.5 0',
  search: 'M17.5 10.5a7 7 0 1 0-14 0 7 7 0 1 0 14 0Zm-2 5 5 5',
  close: 'M6 6l12 12M6 18 18 6',
  down: 'm6 9 6 6 6-6',
  right: 'm9 5 7 7-7 7',
  sort: 'm8 9 4-4 4 4m-8 6 4 4 4-4',
  ascend: 'M12 20V4m-6 6 6-6 6 6',
  descend: 'M12 4v16m-6-6 6 6 6-6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  external: 'M6 18 18 6M8 6h10v10',
  check: 'm4 12 5 5L20 6',
  copy: 'M10 9h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2ZM4 15H3V4a1 1 0 0 1 1-1h11v2',
  calculator: 'M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM8 7h8M8 12h.1m4 0h.1m4 0h.1M8 17h.1m4 0h.1m4 0h.1',
};

export function Icon({name, size = 16}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
    aria-hidden="true"><path d={paths[name]} /></svg>;
}

export function Logo({family, size = 19}) {
  const src = useBaseUrl('/img/aix/' + families[family].logo + '.svg');
  return <img alt="" width={size} height={size} src={src}
    className={clsx(styles.logo, (family === 'GPT' || family === 'Kimi') && styles.invert)} />;
}

export function Source({href, children}) {
  return <a href={href} target="_blank" rel="noopener noreferrer" className={styles.source}>
    {children}<Icon name="external" size={13} />
  </a>;
}

export function Switch({label, choices, value, onChange}) {
  return <div className={styles.switch} role="group" aria-label={label}>
    {Object.entries(choices).map(([id, text]) =>
      <button type="button" aria-pressed={value === id} key={id} onClick={() => onChange(id)}>
        {text}
      </button>)}
  </div>;
}

export function Modal({title, onClose, children}) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      element.close();
      document.body.style.overflow = overflow;
    };
  }, []);
  return <dialog ref={dialog} className={styles.modal} aria-labelledby="aix-dialog-title"
    onCancel={onClose} onClick={e => {if (e.target === dialog.current) onClose();}}>
    <div>
      <header>
        <h2 id="aix-dialog-title">{title}</h2>
        <button className={styles.iconButton} aria-label="关闭" onClick={onClose}>
          <Icon name="close" size={21} />
        </button>
      </header>
      <div className={styles.modalBody}>{children}</div>
    </div>
  </dialog>;
}
