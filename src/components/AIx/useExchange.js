import {useEffect, useRef, useState} from 'react';
import {beijingDay, fetchReference, latestRate, rateDue, reference} from '../../data/aix-exchange.mjs';

const cacheKey = 'aix:usd-cny:v1';
const interval = 15 * 60 * 1000;

function readCached() {
  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey));
    return saved && reference(saved.provider, saved.date, saved.rate, beijingDay());
  } catch {
    return null;
  }
}

// The official feeds do not permit cross-origin browser requests. Pin each
// Frankfurter query to one publishing institution, never its blended rate.
async function readPublished(provider, day, signal) {
  const url = 'https://api.frankfurter.dev/v2/rate/USD/CNY?providers=' + provider;
  const response = await fetch(url, {signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer'});
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const data = await response.json();
  if (data.base !== 'USD' || data.quote !== 'CNY') throw new Error('货币对不匹配');
  return reference(provider, data.date, data.rate, day);
}

export default function useExchange(snapshot) {
  const [live, setLive] = useState(null);
  const [status, setStatus] = useState('idle');
  const refresh = useRef(null);
  const lastValid = useRef(null);

  useEffect(() => {
    // A new catalog can arrive while a browser rate request is in flight.
    // Keep the best rate even when the browser has disabled local storage.
    let known = latestRate(latestRate(readCached(), lastValid.current), snapshot);
    lastValid.current = known;
    setLive(known);
    setStatus('idle');
    let disposed = false;
    let inFlight = null;
    let lastCheck = 0;

    async function check(force = false) {
      const day = beijingDay();
      if (inFlight || (!force && (document.hidden || !rateDue(known, day)))) return;
      if (!force && beijingDay(lastCheck) === day && Date.now() - lastCheck < interval - 1000) return;
      lastCheck = Date.now();
      setStatus('checking');
      try {
        const received = await fetchReference(async provider => {
          const controller = new AbortController();
          inFlight = controller;
          const timeout = setTimeout(() => controller.abort(), 6000);
          try {
            if (disposed) throw new Error('页面已关闭');
            return await readPublished(provider, day, controller.signal);
          } finally {
            clearTimeout(timeout);
          }
        }, day);
        if (disposed) return;
        known = latestRate(known, received);
        lastValid.current = known;
        setLive(known);
        setStatus(received.date < known.date ? 'retained' : 'verified');
        try {localStorage.setItem(cacheKey, JSON.stringify(known));} catch { /* Private browsing. */ }
      } catch {
        if (!disposed) setStatus('failed');
      } finally {
        inFlight = null;
      }
    }

    const wake = () => check();
    const reconnect = () => {lastCheck = 0; wake();};
    refresh.current = () => check(true);
    wake();
    const timer = setInterval(wake, interval);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', reconnect);
    return () => {
      disposed = true;
      refresh.current = null;
      inFlight?.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', reconnect);
    };
  }, [snapshot]);

  return {quote: latestRate(snapshot, live), status, refresh: () => refresh.current?.()};
}
