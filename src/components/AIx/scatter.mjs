import {frontier} from './pricing.mjs';

// Split overlapping targets at the perpendicular bisectors of their centers.
// Coordinates are relative to each button. Never move a data point to make room.
function clip(vertices, dx, dy, limit) {
  const result = [];
  for (const [i, [x, y]] of vertices.entries()) {
    const [u, v] = vertices.at(i - 1);
    const a = u * dx + v * dy - limit;
    const b = x * dx + y * dy - limit;
    if ((a > 0) !== (b > 0)) {
      const t = a / (a - b);
      result.push([u + (x - u) * t, v + (y - v) * t]);
    }
    if (b <= 0) result.push([x, y]);
  }
  return result;
}

function polygon(vertices, radius) {
  const coords = vertices.map(([x, y]) => `${(x + radius).toFixed(3)}px ${(y + radius).toFixed(3)}px`);
  return 'polygon(' + coords.join(',') + ')';
}

function markerAreas(p, points) {
  const radius = p.best ? 7 : 6;
  const square = [[-12, -12], [12, -12], [12, 12], [-12, 12]];
  const nearby = [p.row.id];
  let hit = square, dot = square;
  let coincident;
  for (const q of points) {
    if (q === p) continue;
    let dx = q.x - p.x, dy = q.y - p.y;
    const distance = Math.hypot(dx, dy);
    if (distance >= 24) continue;
    nearby.push(q.row.id);
    if (!distance) {
      // Identical price and score: share the circle in equal sectors.
      if (!coincident) {
        const group = points.filter(r => r.x === p.x && r.y === p.y);
        coincident = new Map(group.map((r, i) => [r, i * 2 * Math.PI / group.length]));
      }
      dx = Math.cos(coincident.get(q)) - Math.cos(coincident.get(p));
      dy = Math.sin(coincident.get(q)) - Math.sin(coincident.get(p));
    }
    const length = distance || Math.hypot(dx, dy);
    hit = clip(hit, dx, dy, length * distance / 2);
    // Leave a subtle separator between colors, never a gap between hit areas.
    if (distance < 2 * radius + 1.5) {
      const gap = distance ? Math.min(.7, distance / 3) : .7;
      dot = clip(dot, dx, dy, length * (distance / 2 - gap));
    }
  }
  return {
    nearby,
    hit: hit === square ? undefined : polygon(hit, 12),
    dot: dot === square ? undefined : polygon(dot, radius),
  };
}

const shortName = row => row.name.replace(/^Claude /, '').replace(/^Gemini 4 /, 'Gemini ')
  .replace('DeepSeek V4.1 Flash', 'DeepSeek Flash').replace('Qwen4 35B A3B', 'Qwen4 35B');

export function layout(rows, cost, width, height, scale) {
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

  for (const p of points) p.areas = markerAreas(p, points);
  placeLabels(points, compact, left, width, bottom);
  return {left, right, bottom, top, xs, ys, points, line};
}

function placeLabels(points, compact, left, width, bottom) {
  const boxes = points.map(p => [p.x - 10, p.y - 10, p.x + 10, p.y + 10]);
  const fits = (x, y, w, h) => x >= left && x + w <= width && y - h >= 1 && y + h <= bottom + 2 &&
    !boxes.some(([x1, y1, x2, y2]) => x < x2 && x + w > x1 && y - h < y2 && y + h > y1);
  const textWidth = name => name.length * 6.35 + 2;
  let remaining = compact ? 6 : 12;

  // A single name beside two overlapping dots of the same color is ambiguous.
  // Put both names in score order, with short leaders, when there is room.
  const paired = new Set();
  for (const p of points) {
    if (paired.has(p)) continue;
    const q = points.find(q => !paired.has(q) && p.row.family === q.row.family &&
      p.x === q.x && p.y < q.y && q.y - p.y < 12);
    if (!q) continue;
    paired.add(p);
    paired.add(q);
    if (remaining < 2) continue;
    const upper = shortName(p.row), lower = shortName(q.row);
    const w = Math.max(textWidth(upper), textWidth(lower));
    const middle = (p.y + q.y) / 2;
    for (const cy of [middle, middle + 8, middle - 8]) {
      const side = [1, -1].find(s => fits(p.x + (s === 1 ? 16 : -16 - w), cy, w, 17));
      if (!side) continue;
      const tx = p.x + side * 16;
      const end = p.x + side * 14;
      p.label = {name: upper, x: tx, y: cy - 9, end};
      q.label = {name: lower, x: tx, y: cy + 9, end};
      const start = side === 1 ? tx : tx - w;
      boxes.push([start - 5, cy - 20, start + w + 5, cy + 20]);
      remaining -= 2;
      break;
    }
  }
  // Anchor legible names at efficient choices first, then use vacant space.
  for (const p of points) {
    if (!remaining) break;
    if (paired.has(p)) continue;
    const name = shortName(p.row);
    const w = textWidth(name);
    for (const [dx, dy] of [[-w / 2, -19], [12, 0], [-w - 12, 0], [-w / 2, 19], [-w + 10, -19], [-w + 10, 19], [0, -19], [0, 19]]) {
      const tx = p.x + dx;
      const ty = p.y + dy;
      if (!fits(tx, ty, w, 8)) continue;
      p.label = {name, x: tx, y: ty};
      boxes.push([tx - 5, ty - 11, tx + w + 5, ty + 11]);
      remaining--;
      break;
    }
  }
}
