import {useEffect, useRef, useState} from 'react';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import {bundled, catalogFrom} from '../../data/aix.mjs';
import {readFeed, checkContinuity, withAnnotations, maxFeedSize} from '../../data/aix-feed.mjs';

const interval = 60 * 60 * 1000;
const cacheKey = 'aix:catalog:v1';

// Local development already has the Node updater. Only the published site
// needs to read the data branch, shared by both locales.
export default function useCatalog() {
  const {siteConfig: {url, organizationName, projectName}} = useDocusaurusContext();
  const [catalog, setCatalog] = useState(bundled);
  const [status, setStatus] = useState('local');
  const refresh = useRef(null);
  useEffect(() => {
    if (window.location.origin !== new URL(url).origin) return;
    const repo = organizationName + '/' + projectName;
    const endpoints = [
      ['https://raw.githubusercontent.com/' + repo + '/aix-data/aix.json', 'text/plain'],
      ['https://api.github.com/repos/' + repo + '/contents/aix.json?ref=aix-data', 'application/vnd.github.raw+json'],
    ];
    let active = bundled;
    let lastCheck = 0;
    let disposed = false;
    let request = null;

    function apply(raw) {
      const feed = readFeed(raw);
      if (active.generatedAt && feed.generatedAt < active.generatedAt) throw new Error('旧快照');
      if (active.generatedAt === feed.generatedAt) return;
      checkContinuity(feed, active);
      active = catalogFrom(withAnnotations(feed, bundled));
      setCatalog(active);
      try {localStorage.setItem(cacheKey, raw);} catch { /* A read-only browser can still use the response. */ }
    }
    try {
      const saved = localStorage.getItem(cacheKey);
      if (saved) apply(saved);
    } catch { /* Ignore invalid or inaccessible cache entries. */ }

    async function check(force = false) {
      if (disposed || request || document.hidden || !force && Date.now() - lastCheck < interval) return;
      lastCheck = Date.now();
      setStatus('checking');
      for (const [path, accept] of endpoints) {
        request = new AbortController();
        const timeout = setTimeout(() => request.abort(), 6500);
        try {
          const response = await fetch(path, {headers: {Accept: accept}, cache: 'no-store', credentials: 'omit',
            referrerPolicy: 'no-referrer', signal: request.signal});
          if (!response.ok || Number(response.headers.get('content-length')) > maxFeedSize) continue;
          const raw = await response.text();
          if (disposed) return;
          apply(raw);
          setStatus('online');
          return;
        } catch {
          if (disposed) return;
        } finally {
          clearTimeout(timeout);
          request = null;
        }
      }
      if (!disposed) setStatus('unavailable');
    }
    const wake = () => check();
    const retry = () => check(true);
    refresh.current = retry;
    wake();
    const timer = setInterval(wake, interval);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', retry);
    return () => {
      disposed = true;
      refresh.current = null;
      request?.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', retry);
    };
  }, [url, organizationName, projectName]);
  return {catalog, status, refresh: () => refresh.current?.()};
}
