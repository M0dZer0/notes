import data from './aix-daily.json' with {type: 'json'};
import {eciUrl} from './aix-sources.mjs';

export {families} from './aix-sources.mjs';

// These AA results refer to two fixed boards. A live index never inherits their scores.
const archives = {
  current: {
    label: 'AA v5.1.1', publisher: 'Artificial Analysis', short: 'AA', date: '2026-12-27',
    url: 'https://artificialanalysis.ai/leaderboards/models',
    method: 'https://artificialanalysis.ai/methodology/intelligence-benchmarking',
  },
  archive: {
    label: 'AA 历史榜', publisher: 'Artificial Analysis', short: 'AA', date: '2026-12-18',
    url: 'https://www.benchmarkalmanac.com/benchmarks/artificial-analysis-intelligence-index/?pool=all',
    method: 'https://artificialanalysis.ai/articles/artificial-analysis-intelligence-index-v5-1',
  },
};

// Recompute the scale on a new catalog, never on a user filter.
function scaleFor(models, key) {
  const scores = models.flatMap(m => m[key] ? [m[key].value] : []);
  const high = scores.length ? Math.max(...scores) : 100;
  const low = scores.length ? Math.min(...scores) : 0;
  const step = [1, 2, 5, 10, 20, 50, 100, 200].find(n => n * 6 >= high - low);
  const min = Math.floor((low - step * 0.15) / step) * step;
  const max = Math.ceil((high + step * 0.15) / step) * step;
  return {min, max, step};
}

export function catalogFrom(snapshot) {
  const {checked: asOf, models, eciDate} = snapshot;
  const benchmarks = {
    eci: {label: 'Epoch ECI', publisher: 'Epoch AI', short: 'ECI', date: eciDate, url: eciUrl},
    ...archives,
  };
  const scales = Object.fromEntries(Object.keys(benchmarks).map(key => [key, scaleFor(models, key)]));
  const recentlyAdded = new Set(models.filter(m => {
    const age = Date.parse(asOf) - Date.parse(m.firstSeen);
    return age >= 0 && age < 7 * 86400000;
  }).map(m => m.id));
  return {...snapshot, asOf, benchmarks, scales, recentlyAdded, hyDiscountAvailable: asOf <= '2026-12-31'};
}

export const bundled = catalogFrom(data);
export const {asOf, models, fx, benchmarks, scales} = bundled;
