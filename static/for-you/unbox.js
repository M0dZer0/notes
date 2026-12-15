// Each row describes the paper, its printing, the satin and the reverse of the ribbon.
const giftWraps = [
  ['#ffb6ba', 'dots',    '#f86a8e', '#c13d67'],
  ['#bbd3ef', 'stripes', '#fff2db', '#dca98d'],
  ['#ffe49e', 'tag',     '#ff9d59', '#d56746'],
  ['#dac0ed', 'stars',   '#bb8bdd', '#8558b1'],
  ['#fff2d9', 'hearts',  '#f5465c', '#be2545'],
  ['#c0dfc7', 'plain',   '#fff0d7', '#d29f84'],
  ['#ffbc8d', 'check',   '#ff8675', '#d45361'],
  ['#ffedcb', 'flowers', '#99b8e8', '#5b78ae'],
  ['#ffbed2', 'gingham', '#ee6995', '#b3396a'],
];

function createGiftPainter(canvas, index, origin) {
  const ctx = canvas.getContext('2d');
  const [paper, print, silk, fold] = giftWraps[index];
  const ink = '#733d40';
  const { sin, cos, PI } = Math;
  const clamp = x => Math.min(1, Math.max(0, x));
  const mix = (a, b, p) => a + (b - a) * p;
  const smooth = x => x * x * (3 - 2 * x);
  let t = 0;
  let pose;
  const ease = (a, b) => smooth(clamp((t - a) / (b - a)));
  const fade = (a, b) => 1 - ease(a, b);
  function layer(draw) {
    ctx.save();
    draw();
    ctx.restore();
  }
  function paint(path, fill, line = ink, width = 2.2) {
    if (typeof path === 'string') path = new Path2D(path);
    if (fill) { ctx.fillStyle = fill; ctx.fill(path); }
    if (line) { ctx.strokeStyle = line; ctx.lineWidth = width; ctx.stroke(path); }
    return path;
  }
  function oval(x, y, rx, ry, fill) {
    const p = new Path2D();
    p.ellipse(x, y, rx, ry, 0, 0, PI * 2);
    paint(p, fill, null);
  }
  function gradient(x1, y1, x2, y2, ...colors) {
    const ramp = ctx.createLinearGradient(x1, y1, x2, y2);
    colors.forEach((color, i) => ramp.addColorStop(i / (colors.length - 1), color));
    return ramp;
  }
  function light(x, y, radius, center, edge) {
    const halo = ctx.createRadialGradient(x, y, 0, x, y, radius);
    halo.addColorStop(0, center);
    halo.addColorStop(1, edge);
    oval(x, y, radius, radius, halo);
  }
  const heart = new Path2D('M0 11C-2 9 -13 2 -11 -5C-9 -12 -2 -11 0 -4C4 -13 13 -10 11 -3C10 2 5 7 0 11Z');
  const spark = new Path2D('M0 -14Q2 -2 11 0Q2 2 0 14Q-2 2 -11 0Q-2 -2 0 -14Z');
  const star = new Path2D('M0 -12L4 -4 12 -3 6 3 7 11 0 7 -8 11 -6 2 -12 -4 -4 -4Z');

  // The paper grain is stationary on the moving box. Make the tile only once.
  const tile = document.createElement('canvas');
  tile.width = tile.height = 128;
  const grain = tile.getContext('2d');
  const pixels = grain.createImageData(128, 128);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const n = Math.random();
    pixels.data.fill(n < .46 ? 30 : 255, i, i + 3);
    pixels.data[i+3] = Math.abs(n - .46) * 47;
  }
  grain.putImageData(pixels, 0, 0);
  const texture = ctx.createPattern(tile, 'repeat');

  function decorate(path) {
    layer(() => {
      ctx.clip(path);
      if (print === 'stripes' || print === 'check') {
        ctx.fillStyle = '#fffdf293';
        for (let i = -160; i < 170; i += 40) {
          ctx.fillRect(i - 7, -45, 14, 200);
          if (print === 'check') ctx.fillRect(-150, i - 8, 300, 16);
        }
      }
      if (['hearts','stars','dots','flowers'].includes(print)) {
        for (let i = 0; i < 5; i++) {
          for (let j = -2; j <= 2; j++) {
            layer(() => {
              ctx.translate(j * 80 + (i % 2 ? 37 : 0), -17 + i * 45);
              ctx.rotate(sin(i + j * 2) * .32);
              if (print === 'hearts') paint(heart, '#f05a64', null);
              if (print === 'stars') paint(star, '#fff2b9', null);
              if (print === 'dots') oval(0, 0, 12, 12, '#fffae6');
              if (print === 'flowers') {
                paint('M0 0 Q5 13 -2 22', null, '#8aa980', 2);
                paint('M1 15Q6 5 14 10Q12 16 1 15Z', '#8aa980', null);
                for (let k = 0; k < 5; k++) {
                  ctx.rotate(PI * .4);
                  oval(0, -7, 5, 6, '#93addb');
                }
                oval(0, 0, 4, 4, '#fff6b8');
              }
            });
          }
        }
      }
      paint(path, gradient(-142, 0, 142, 0, '#af544119', '#fff8e520', '#fff9e945', '#fff1e205', '#a8384317'), null);
    });
    paint(path, null);
  }

  const rim = new Path2D('M-141 4 Q-141 -2 -136 -8L-109 -41Q-105 -45 -97 -45H99Q107 -45 112 -39L139 -5L142 4Z');
  const body = new Path2D('M-141 3Q-1 0 142 3L141 130Q141 145 127 145Q0 148 -128 145Q-141 144 -141 131Z');
  const crown = new Path2D('M-149 -34Q-149 -41 -142 -47L-112 -77Q-108 -81 -100 -81H100Q110 -81 116 -75L145 -45Q150 -40 150 -34Z');
  const cover = new Path2D('M-150 -33Q-150 -41 -142 -41Q7 -43 143 -41Q150 -41 150 -33V-2Q150 6 143 6Q0 8 -144 6Q-151 5 -150 -3Z');
  function drawLid() {
    const up = clamp((t - 2.03) / .71);
    layer(() => {
      ctx.globalAlpha *= fade(2.36, 2.74);
      ctx.translate(-237 * up ** 1.65, -487 * up + 257 * up ** 2);
      ctx.rotate(-.75 * up * up + .012 * pose.sway);
      paint(crown, paper);
      paint(crown, gradient(0,-81,0,-39,'#fff9e982','#fffdf52c'), null);
      paint(cover, paper);
      decorate(cover);
      paint('M-140 -26Q-139 -35 -132 -35L-95 -35M-87 -35L-82 -35',null,'#fffef3df',3.7);
      paint('M-144 1Q0 4 144 1',null,'#a051431c',6);
    });
  }

  function drawBody() {
    paint(body, paper);
    decorate(body);
    layer(() => {
      ctx.clip(body);
      ctx.globalAlpha *= fade(2.02, 2.18);
      paint('M-145 2H145L144 17Q23 12 -144 18Z','#96445543',null);
    });
    paint('M-134 22L-134 58M-134 68L-134 74', null, '#fffdf7bf', 3);
    paint('M-132 138Q-8 141 126 139Q135 139 135 132', null,'#9e494321', 6);
  }

  // The two folded faces of a loop slide through the knot at different speeds.
  function bowLoop(side, pull) {
    if (pull >= 1) return;
    const length = 1 - pull;
    layer(() => {
      ctx.translate(0, -61);
      ctx.scale(side, 1);
      ctx.rotate(-.04 * side + .24 * pull + .07 * sin(t * 11 + side) + pose.sway * .08);
      ctx.scale(length ** .77, length ** .48);
      ctx.globalAlpha *= clamp(length * 6);
      const back = 'M6 -4C37 -34 102 -58 122 -17C120 7 83 25 13 8Z';
      const front = 'M4 -7C32 -36 80 -110 111 -56Q129 -27 119 -10C105 -43 65 -6 12 8Z';
      paint(back, gradient(30,7,95,-33,fold,silk,fold));
      paint('M29 5Q76 0 110 -20Q81 -17 29 5Z',fold,null);
      paint(front, gradient(0,0,109,-52,fold,silk,silk,'#fff9ec',silk));
      if (print === 'gingham') checks(new Path2D(front), -33);
      paint('M18 -8Q33 -20 49 -34M19 -2L42 -12',null,fold,2);
      paint('M61 -47Q70 -55 77 -57M84 -59L88 -59',null,'#fffaf3dd',3.8);
    });
  }

  function checks(path, angle) {
    layer(() => {
      ctx.clip(path);
      ctx.rotate(angle * PI / 180);
      ctx.fillStyle = '#fff7e83f';
      for (let n = -320; n < 320; n += 22) {
        ctx.fillRect(n, -320, 10, 640);
        ctx.fillRect(-320, n, 640, 10);
      }
    });
  }

  // Trace a strip along a curved spine. A twist narrows it to its edge, then
  // exposes the darker underside. Highlights and stitching follow the weave.
  function strip(spine, widthAt, twistAt, fishtail) {
    const spinePoints = [];
    const steps = 72;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const [x, y] = spine(u);
      const [x0,y0] = spine(u - .001);
      const [x1,y1] = spine(u + .001);
      const theta = Math.atan2(y1-y0, x1-x0);
      const width = widthAt(u);
      const twist = twistAt(u);
      const dx = -sin(theta) * width * (.14 + .86 * Math.abs(cos(twist)));
      const dy = cos(theta) * width * (.14 + .86 * Math.abs(cos(twist)));
      spinePoints.push([x,y,dx,dy,theta,twist]);
    }
    const edge = (path, side, start, end, move) => {
      const step = end > start ? 1 : -1;
      for (let i = start; i !== end + step; i += step) {
        const [x,y,dx,dy] = spinePoints[i];
        path[move && i === start ? 'moveTo' : 'lineTo'](x + dx * side, y + dy * side);
      }
    };
    const cloth = new Path2D();
    edge(cloth, 1, 0, steps, true);
    const [endX,endY,,,angle] = spinePoints[steps];
    if (fishtail) cloth.lineTo(endX - cos(angle)*15, endY - sin(angle)*15);
    edge(cloth, -1, steps, 0, false);
    if (t < 1.7) cloth.closePath();
    const [x,y] = spinePoints[0];
    const sheen = gradient(x,y,endX,endY,fold,silk,silk,fold);
    if (t < 1.9) layer(() => {
      const silhouette = new Path2D(body);
      silhouette.addPath(cover);
      silhouette.addPath(crown);
      ctx.clip(silhouette);
      ctx.translate(3, 4);
      paint(cloth, '#833c502b', null);
    });
    paint(cloth, sheen, null);
    layer(() => {
      ctx.clip(cloth);
      const opacity = ctx.globalAlpha;
      for (let i = 0; i < steps; i++) {
        const band = new Path2D();
        edge(band, 1.1, i, Math.min(i+2, steps), true);
        edge(band, -1.1, Math.min(i+2, steps), i, false);
        const twist = spinePoints[i][5];
        const luster = cos(twist) * (.68 + .32 * cos(i * .31 + t * 6));
        ctx.globalAlpha = opacity * Math.abs(luster) * .72;
        paint(band, luster > 0 ? silk : fold, null);
      }
    });
    if (print === 'gingham') checks(cloth, 0);
    layer(() => {
      ctx.clip(cloth);
      for (const side of [-1,1]) {
        const seam = new Path2D();
        edge(seam, side * .78, 2, steps, true);
        ctx.setLineDash([2.3,4.1]);
        paint(seam, null, '#fffde698', 1.15);
      }
      ctx.setLineDash([]);
      const line = new Path2D();
      edge(line, -.43, 4, steps-1, true);
      paint(line, null, gradient(x,y,endX,endY,'#fffae200','#fff6dd80','#fffae200','#fff5ec95','#fffae200'), 3.5);
    });
    paint(cloth, null, ink, 1.95);
  }

  function cubic(p0, p1, p2, p3, u) {
    const v = 1 - u;
    return [0,1].map(i => p0[i] * v**3 + 3*p1[i] * u*v**2 + 3*p2[i] * u**2*v + p3[i] * u**3);
  }

  // The loops feed length into the free ends. When the knot releases, the
  // front band and its tail share a tangent and form one unbroken strip.
  function tail(side, behind) {
    const lag = behind ? .105 : 0;
    const reach = ease(.36 + lag, .83 + lag);
    const pull = ease(.65 + lag, 1.30 + lag);
    const loose = ease(1.24 + lag, 1.62 + lag);
    const falling = clamp((t - 1.30 - lag) / 1.03);
    const slip = ease(1.33 + lag, 2.17 + lag);
    const sink = 402 * ease(1.93, 2.49);
    const wave = sin(PI * pull);
    const x = 33 * loose + 91 * slip;
    const y = -61 - (behind ? 25 * ease(1.30,1.50) : 0) + 227 * falling**2 + .46 * sink;
    const tip = [
      97 + reach * 53 + pull * 77 + loose * (5 + 15 * sin(falling * 8)),
      65 - reach * 41 - pull * 114 - wave * 32 + 89 * loose + 302 * falling**2 + .32 * sink,
    ];
    // Anchor the grabbed end to the finger. Keep the other end free to
    // slip through the knot. After release blend into the falling strip.
    const grip = pose.grip;
    const held = grip?.side === side ? fade(1.30, 1.77) : 0;
    if (held) {
      tip[0] = mix(tip[0], 97 + grip.x, held);
      tip[1] = mix(tip[1], 65 + grip.y, held);
    }
    tip[0] += side * pose.sway * 13;
    const start = [x,y];
    const a = [x + 43 + reach * 18 - loose * 12, y + 17 + reach * 22 - pull * 79 + 28 * slip];
    const b = [tip[0] - 38 + 50 * loose + 29 * sin(PI * 3 * falling),
      tip[1] - 46 + wave * 72 - loose * 52 - 32 * sin(PI * falling)];
    if (held) {
      a[1] = mix(a[1], y + (tip[1]-y)*.17 - pull*15, held);
      b[0] = mix(b[0], tip[0] - 38 - pull * 25, held);
      b[1] = mix(b[1], mix(tip[1], y, .36), held);
    }
    // At the underside the two halves meet with a horizontal tangent as
    // gravity takes over. They fall as one U-shaped length of ribbon.
    const slack = ease(1.54, 1.86);
    const anchor = [0, 146 + 48*slack + sink];
    const join = behind && t < 1.38 ? 0 : .44;
    const bandA = [slack * (72 + 58 * slip), anchor[1] - 73 * (1-slack)];
    const bandB = [x - (a[0]-x) * loose, y + mix(46, y - a[1], loose)];
    const spine = u => {
      if (join && u < join) return cubic(anchor, bandA, bandB, start, u / join);
      const v = (u - join) / (1 - join);
      const point = cubic(start, a, b, tip, v);
      // A wave propagates towards the tip, strongest after tension is lost.
      point[0] += loose * 10 * sin(v * 6 - 8 * falling) * sin(v * PI)**2;
      return point;
    };
    layer(() => {
      ctx.scale(side, 1);
      ctx.globalAlpha *= fade(2.08, 2.44);
      const twist = u => {
        if (u < join) return loose * (.77*sin(PI * u / join) + .45*slip);
        const v = (u - join) / (1 - join);
        return (wave * .82 + (.3 + .26 * loose) * sin(v * PI * 2)
          + pull * PI * v + loose * sin(v * 4 - falling * 8) * v * (1 - v) * 3.8) * (1 - held * .77 * pull);
      };
      const width = u => {
        if (u < join) return 18 - 4 * loose - 6 * slack * (1-clamp(u*12));
        const v = (u - join) / (1 - join);
        return mix(12 + 2*loose, 19 - 4*loose, smooth(clamp(v * 3))) + 3 * v;
      };
      if (behind && !join) {
        // Roll over the far edge before moving behind the lid.
        if (t > 1.295) {
          const edge = -42 - 39 * ease(1.295, 1.38);
          ctx.clip(new Path2D(`M-60 -300H350V260H110L62 ${edge}H-60Z`));
        }
        paint('M-15 -81H15L13 -54H-13Z', fold);
      }
      strip(spine, width, twist, true);
    });
  }

  function knot() {
    if (t > 1.56) return;
    const release = ease(1.22, 1.56);
    layer(() => {
      ctx.translate(-8*release,-61 + 13 * release);
      ctx.rotate(-.12 - release * 1.8);
      ctx.scale(1 - release * .5, 1 + .22 * sin(PI*release) - .9 * release);
      ctx.globalAlpha *= fade(1.35, 1.56);
      const p = paint('M-19 -8Q-18 -19 0 -18Q20 -19 20 -4L18 11Q16 21 -5 18Q-21 17 -19 -8Z',
        gradient(-18,0,19,0,fold,silk,silk,fold));
      if (print === 'gingham') checks(p, -8);
      paint('M-11 -5Q-9 -11 -3 -11',null,'#fffcec',4);
      oval(5, -12, 2, 2, '#fffaf3');
    });
  }
  function tag() {
    const free = ease(.46,1.11);
    layer(() => {
      ctx.globalAlpha *= fade(.92,1.22);
      ctx.translate(10 + 96 * free, -56 - 6 * free);
      ctx.rotate(-.74 + .23 * sin(t * 8) + .3 * free + pose.sway * .42);
      paint('M0 0Q18 15 5 69',null,ink,1.8);
      paint('M-12 69L-3 61H13L22 70V111Q22 115 18 115H-10Q-14 115 -14 110Z','#fff8dd',ink,1.7);
      oval(5,69,3,3,ink);
      ctx.translate(4,93);
      ctx.scale(.68,.68);
      paint(heart,silk,null);
    });
  }

  function drawEnvelope() {
    const rise = 1 - (1 - clamp((t-2.21)/.79)) ** 3;
    const open = ease(2.78,3.10);
    const unfold = ease(2.98,3.49);
    const float = ease(2.80,3.43);
    ctx.translate(sin(rise * PI) * 23, 93 - 208 * rise + 104 * float);
    ctx.rotate(.17 * sin(rise * PI * 1.5) * (1-float));
    ctx.scale(1 + float * .48, 1 + float * .48);
    const flap = 'M-84 -47Q-78 -51 -73 -50L75 -50Q82 -50 84 -47L6 9Q0 14 -8 9Z';
    const envelope = 'M-84 -43Q-84 -50 -76 -50H76Q84 -50 84 -42V43Q84 50 77 50H-77Q-84 50 -84 43Z';
    layer(() => {
      ctx.globalAlpha *= 1 - unfold;
      paint(envelope, '#ffc2c1');
      if (open > .5) {
        ctx.translate(0,-49);
        ctx.scale(1,cos(PI*open));
        ctx.translate(0,49);
        paint(flap,'#ffd1ce');
      }
    });
    const card = () => layer(() => {
      ctx.translate(0, -75 * unfold + 73 * unfold ** 4);
      ctx.scale(1 + .58 * unfold ** 4, 1 + 1.44 * unfold ** 4);
      paint('M-72 -40Q-72 -44 -68 -44H68Q72 -44 72 -40V42H-72Z', '#fffdf6', ink, 1.55);
      ctx.fillStyle = '#df597a';
      ctx.font = '26px Caveat, cursive';
      ctx.textAlign = 'center';
      ctx.fillText('For you', 0, -8);
      paint('M-28 -1Q11 -4 33 -1',null,'#e57688',1.5);
    });
    card();
    layer(() => {
      ctx.globalAlpha *= 1 - unfold;
      paint('M-84 -46L0 8 84 -46V42Q84 50 76 50H-78Q-84 50 -84 44Z','#fff0db');
      paint('M-82 47L-7 -7Q0 -12 7 -7L82 47Q82 50 76 50H-76Q-82 50 -82 47Z','#fff7ea',ink,1.8);
      if (open <= .5) {
        ctx.translate(0,-49);
        ctx.scale(1,cos(PI*open));
        ctx.translate(0,49);
        paint(flap, '#fff6eb');
        ctx.translate(0,7);
        ctx.scale(1.42,1.42);
        paint(heart, '#fc7692', ink, 1.45);
        paint('M-8 -4Q-7 -8 -5 -7',null,'#fff',1.5);
      }
    });
  }

  function scatter() {
    for (let i = 0; i < 22; i++) {
      const age = (t - 2.10 - .058 * (i % 6)) / (1.05 + (i%3) * .12);
      if (age <= 0 || age >= 1) continue;
      const arc = (1 - (1-age)**2);
      const angle = PI * (.08 + .84 * ((i * .618) % 1));
      const distance = (164 + 43 * (i%4)) * arc;
      const x = distance * cos(angle);
      const y = -36 - distance * sin(angle) + age*age*126;
      layer(() => {
        ctx.globalAlpha *= sin(age * PI);
        ctx.translate(x, y);
        ctx.rotate(cos(i*37) * (.12 + age*.9));
        const size = (.48 + .22 * (i%4)) * sin(PI * age) ** .4;
        ctx.scale(size, size);
        if (i % 4 === 1) paint(heart, '#ff7f9b', '#fff6ea', 1.8);
        else if (i % 4 === 2) paint(star, '#ffdf84', '#fff8da', 1.8);
        else paint(spark, '#fffcdb', '#ffd488', 1.3);
      });
    }
  }

  function frame(width, height, size) {
    const enter = 1 - (1-clamp(t/.36))**3;
    const scale = mix(origin.width / 341, size, enter) + size * .045 * sin(PI * ease(.13,.36));
    const x = mix(origin.x, width / 2, enter);
    const y = mix(origin.y, height / 2, enter) - 56 * sin(PI * enter);
    const leave = ease(3.31, 3.58);
    ctx.clearRect(0,0,width,height);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = (1-leave) * ease(0,.12);
    const descent = ease(2.65,3.39);
    layer(() => {
      ctx.globalAlpha *= fade(2.7,3.3);
      oval(2,168 + descent*140,133,13, '#6b26331e');
      oval(0,165 + descent*140,104,8, '#75233528');
    });
    if (t > 1.85) layer(() => {
      ctx.globalAlpha *= ease(1.85,2.52) * fade(3.1,3.5);
      light(0,-68,336,'#fff6b7ee','#ffe69900');
    });
    const retreat = 206 * descent;
    const rotation = -.09 * (1-enter) + .06 * sin(enter * 2 * PI) +
      .026 * sin(11*t) * ease(1.30,1.55) * fade(1.55,1.85);
    ctx.translate(pose.sway * 25, -Math.abs(pose.sway) * 12);
    ctx.rotate(rotation + pose.sway * .15);
    // The pulled tail stays in front. The free end slips over the far edge.
    const front = pose.grip?.side || -1;
    layer(() => {
      ctx.translate(0, retreat);
      ctx.globalAlpha *= 1 - descent;
      if (t >= 1.38 && t < 2.5) tail(-front, true);
      paint(rim,paper);
      paint('M-131 -3L-104 -37H105L132 -3Z', gradient(0,-37,0,-3,'#9b4a4a','#ed9a80','#ffda9c'),ink,1.5);
      if (t > 1.92) {
        ctx.globalAlpha *= ease(1.92,2.12);
        light(0,-8,146,'#fffde5','#ffe29600');
      }
    });
    if (t > 2.21) layer(drawEnvelope);
    layer(() => {
      ctx.translate(0, retreat);
      ctx.globalAlpha *= 1 - descent;
      drawBody();
      if (t < 2.75) drawLid();
      if (t < 2.38) {
        if (t < 1.38) tail(-front, true);
        tail(front, false);
      }
      if (index === 2 && t < 1.22) tag();
      for (const side of [-1,1]) {
        const leading = pose.grip?.side === side;
        bowLoop(side, ease(leading ? .36 : .47, leading ? 1.24 : 1.39));
      }
      knot();
      if (pose.hints) drawHandles();
    });
    if (t > 2.10) scatter();
    if (Math.abs(pose.sway) > .22) shakeMarks();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = texture;
    ctx.fillRect(-400,-400,800,800);
    if (t > .33 && t < 1.05) {
      const shineX = mix(-260,260,ease(.33,1.05));
      ctx.fillStyle = gradient(shineX-49,-17,shineX+42,19,'#fff8df00','#fffde75e','#fff8df00');
      ctx.fillRect(-190,-160,380,330);
    }
    ctx.restore();
  }

  function drawHandles() {
    for (const side of [-1, 1]) layer(() => {
      if (pose.grip && pose.grip.side !== side) return;
      const pulse = pose.pulse;
      ctx.scale(side, 1);
      ctx.globalAlpha *= pose.hints;
      ctx.translate(94, 57);
      if (pose.grip) ctx.translate(pose.grip.x, pose.grip.y);
      const ring = new Path2D();
      ring.arc(0, 0, 29 + pulse * 3, 0, 2*PI);
      paint(ring, '#fff7f336', '#fffdfa', 5);
      ctx.setLineDash([5, 6]);
      paint(ring, null, '#df4771', 2.5);
      ctx.setLineDash([]);
      ctx.translate(7*pulse, 0);
      const arrow = 'M44 2Q73 15 109 -4M92 -13L112 -5 101 15';
      paint(arrow, null, '#fffaf4', 11);
      paint(arrow, null, '#e54a74', 5.5);
    });
  }

  function shakeMarks() {
    for (const side of [-1, 1]) layer(() => {
      ctx.scale(side, 1);
      ctx.globalAlpha *= Math.abs(pose.sway);
      paint('M170 -59 Q199 -29 174 3M188 -73 Q217 -46 207 -16', null, '#fff8ea', 7);
      ctx.translate(193, 54);
      ctx.rotate(.25);
      paint(spark, '#ffdf89', '#fff6e4');
    });
  }

  return (time, state, scale) => {
    t = time;
    pose = state;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio, 3, 1920 / Math.max(width, height));
    const w = Math.round(width*dpr), h = Math.round(height*dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    frame(width, height, scale);
  };
}
