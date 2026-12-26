// A deliberate back-and-forth motion, not a tap or a one-way swipe.
function shakeDetector(x) {
  let peak = x;
  let direction = 0;
  let lastTurn = 0;
  return (next, time) => {
    if (direction && time - lastTurn > 850) {
      direction = 0;
      peak = next;
    }
    const delta = next - peak;
    if (direction && direction * delta > 0) peak = next;
    if (Math.abs(delta) < 21) return false;
    if (direction && direction * delta < 0) return true;
    direction = Math.sign(delta);
    lastTurn = time;
    peak = next;
    return false;
  };
}

function bindShelfShake(button, onShake) {
  let gesture;
  button.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || button.disabled) return;
    button.setPointerCapture(event.pointerId);
    gesture = { id: event.pointerId, detect: shakeDetector(event.clientX) };
  });
  button.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    if (gesture.detect(event.clientX, event.timeStamp)) {
      gesture = null;
      onShake();
    }
  });
  button.addEventListener('lostpointercapture', () => { gesture = null; });
}

// This dialog can only reveal clues. It has no ribbon controller or commit callback.
function handleGuess(view, index, revealHint, chime) {
  const area = view.querySelector('#shakeArea');
  const canvas = area.querySelector('canvas');
  const shakeButton = view.querySelector('#shakeAgain');
  const unwrap = view.querySelector('#toUnwrap');
  const sensor = view.querySelector('#motion');
  const message = view.querySelector('#motionInfo');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = new AbortController();
  const on = (target, name, fn) => target.addEventListener(name, fn, { signal: listeners.signal });
  const active = () => view.open && !listeners.signal.aborted;
  const scale = () => Math.min(canvas.clientWidth / 530, canvas.clientHeight / 380);
  let draw, frameId, gesture, shakeAt = null, hintGiven = false;
  let dragged = false;

  function fallback() {
    draw = null;
    area.classList.add('still');
    area.style.setProperty('--column', (index % 3) * 50 + '%');
    area.style.setProperty('--row', Math.floor(index / 3) * 50 + '%');
  }
  area.classList.remove('still');
  try {
    if (typeof createGiftPainter === 'function' && canvas.getContext('2d')) {
      draw = createGiftPainter(canvas, index, { x: 0, y: 0, width: 0 });
    } else fallback();
  } catch { fallback(); }

  function frame(now) {
    frameId = 0;
    if (!active()) return;
    let sway = reduced.matches ? 0 : gesture?.sway || 0;
    if (shakeAt !== null) {
      const age = Math.max(0, now - shakeAt) / 1000;
      if (!hintGiven && (age >= .35 || reduced.matches)) {
        hintGiven = true;
        revealHint();
        chime(14);
      }
      if (age >= .66 || reduced.matches) {
        shakeAt = null;
        shakeButton.disabled = false;
        unwrap.disabled = false;
        view.classList.remove('shaking');
      } else {
        sway = Math.sin(age * 32) * Math.sin(age / .66 * Math.PI) ** .65;
        schedule();
      }
    }
    if (draw) {
      try {
        // Freeze the painting at the tied bow, even on a full-width swipe.
        draw(.36, { sway, hints: 0 }, scale());
      } catch { fallback(); }
    } else area.style.setProperty('--sway', sway);
  }
  function schedule() {
    if (active() && !frameId) frameId = requestAnimationFrame(frame);
  }
  function shake() {
    if (!active() || shakeAt !== null || document.querySelector('#catalog[open]')) return;
    gesture = null;
    shakeAt = performance.now();
    hintGiven = false;
    view.classList.add('shaking');
    shakeButton.disabled = !shakeButton.hasAttribute('data-close');
    unwrap.disabled = true;
    chime(4);
    schedule();
  }

  on(area, 'pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    area.setPointerCapture(event.pointerId);
    dragged = false;
    gesture = { id: event.pointerId, x: event.clientX, detect: shakeDetector(event.clientX), sway: 0 };
  });
  on(area, 'pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    if (Math.abs(dx) > 8) dragged = true;
    gesture.sway = Math.max(-1, Math.min(1, dx / 46));
    if (gesture.detect(event.clientX, event.timeStamp)) shake();
    schedule();
  });
  for (const event of ['pointerup','pointercancel','lostpointercapture']) {
    on(area, event, e => {
      if (gesture?.id !== e.pointerId) return;
      gesture = null;
      schedule();
    });
  }
  on(area, 'click', event => { if (!dragged || event.detail === 0) shake(); });
  on(shakeButton, 'click', () => {
    if (!shakeButton.hasAttribute('data-close')) shake();
  });
  on(window, 'resize', schedule);
  on(reduced, 'change', schedule);

  // Phone motion is optional. Listen only with an explicit opt-in and
  // only while this unopened box is on screen. No samples are stored.
  const Motion = window.DeviceMotionEvent;
  sensor.hidden = !Motion || !navigator.maxTouchPoints || !window.isSecureContext;
  let watchdog, gravity;
  let axis = -1, last = 0, sign = 0;
  function motion(event) {
    if (!active() || document.hidden) return;
    const linear = event.acceleration?.x != null;
    const acc = linear ? event.acceleration : event.accelerationIncludingGravity;
    if (acc?.x == null || acc.y == null || acc.z == null) return;
    clearTimeout(watchdog);
    let v = [acc.x, acc.y, acc.z];
    // Remove slow changes in tilt when only gravity-inclusive data is supplied.
    if (!linear) {
      gravity ??= v.slice();
      v = v.map((sample, i) => {
        const delta = sample - gravity[i];
        gravity[i] += .12 * delta;
        return delta;
      });
    }
    if (gesture || shakeAt !== null || document.querySelector('#catalog[open]')) {
      axis = -1;
      return;
    }
    if (axis >= 0 && event.timeStamp - last < 600) {
      if (sign * v[axis] < -7) { axis = -1; shake(); }
    } else {
      axis = v.map(Math.abs).indexOf(Math.max(...v.map(Math.abs)));
      if (Math.abs(v[axis]) < 7) { axis = -1; return; }
      last = event.timeStamp;
      sign = Math.sign(v[axis]);
    }
  }
  function stopSensor() {
    clearTimeout(watchdog);
    window.removeEventListener('devicemotion', motion);
    gravity = null;
    axis = -1;
    sensor.setAttribute('aria-pressed','false');
    sensor.setAttribute('aria-label','开启手机摇盒');
    message.textContent = '';
  }
  function unavailable() {
    stopSensor();
    message.textContent = '没感应到，按住盒子左右摇也可以';
  }
  on(sensor, 'click', async () => {
    if (!active()) return;
    if (sensor.getAttribute('aria-pressed') === 'true') { stopSensor(); return; }
    sensor.disabled = true;
    try {
      if (Motion.requestPermission && await Motion.requestPermission() !== 'granted') {
        if (active()) unavailable();
        return;
      }
      if (!active()) return;
      axis = -1;
      window.addEventListener('devicemotion', motion);
      sensor.setAttribute('aria-pressed','true');
      sensor.setAttribute('aria-label','关闭手机摇盒');
      message.textContent = '轻摇手机就好，不会拆开哦';
      watchdog = setTimeout(unavailable, 3000);
    } catch { if (active()) unavailable(); }
    finally { if (active()) sensor.disabled = false; }
  });

  sensor.disabled = false;
  unwrap.disabled = false;
  view.classList.remove('shaking');
  schedule();
  return {
    shake,
    canLeave: () => active() && !gesture && shakeAt === null,
    bounds() {
      const { left, top, width, height } = area.getBoundingClientRect();
      return { left, top, width, height, artWidth: 341 * scale() };
    },
    destroy() {
      listeners.abort();
      view.classList.remove('shaking');
      stopSensor();
      cancelAnimationFrame(frameId);
      canvas.width = canvas.height = 0;
    },
  };
}
