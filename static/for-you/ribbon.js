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

// Entrance ends at 0.36 s. The finger, not the clock, controls the next
// phase. Only a completed pull starts the spring, lid and letter sequence.
function handlePresent(view, index, origin, callbacks) {
  const canvas = view.querySelector('canvas');
  const handle = view.querySelector('#ribbon');
  const guide = view.querySelector('#guide');
  const shakeButton = view.querySelector('#shakeAgain');
  const sensor = view.querySelector('#motion');
  const message = view.querySelector('#motionInfo');
  const back = view.querySelector('#back');
  const listeners = new AbortController();
  const on = (target, name, fn) => target.addEventListener(name, fn, { signal: listeners.signal });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
  const enterEnd = .36, release = 1.3, distance = 118;
  const idleText = '捏住任一侧丝带，向外拉开';
  const start = performance.now();
  let progress = 0, grip = null, gesture = null, rebound = null;
  let releasedAt = null, shakeAt = null, hintGiven = false, revealed = false;
  let draw, frameId, scale, disposed = false;
  let cue = 0;
  const bells = [[1.33,9],[2.03,7],[2.25,12],[2.43,16],[2.69,19],[3.1,24]];
  const active = () => !disposed && releasedAt === null;
  const schedule = () => {
    if (!disposed && !frameId) frameId = requestAnimationFrame(frame);
  };

  // Older embedded browsers can still operate the handles using a static gift.
  function useStill() {
    draw = null;
    view.classList.add('still');
    handle.style.setProperty('--column', (index % 3) * 50 + '%');
    handle.style.setProperty('--row', Math.floor(index / 3) * 50 + '%');
  }
  view.classList.remove('released', 'shaking', 'still');
  try {
    if (typeof createGiftPainter === 'function' && canvas.getContext('2d')) {
      draw = createGiftPainter(canvas, index, origin);
    } else useStill();
  } catch { useStill(); }

  function resize() {
    if (gesture) releaseGrip({ pointerId: gesture.id });
    const { clientWidth: w, clientHeight: h } = canvas;
    const headroom = w <= h ? Math.max(.36, (h / 2 - 144) / 150) : Infinity;
    scale = Math.min(w / 580, h / 685, 1.17, headroom);
    view.style.setProperty('--radius', (150 * scale) + 'px');
    schedule();
  }

  function giveHint() {
    if (hintGiven) return;
    hintGiven = true;
    callbacks.clue();
    callbacks.chime(14);
  }

  function settleBox() {
    giveHint();
    shakeAt = null;
    view.classList.remove('shaking');
    shakeButton.disabled = false;
  }

  function frame(now) {
    frameId = 0;
    const elapsed = Math.max(0, (now - start) / 1000);
    let sway = 0;
    if (shakeAt !== null) {
      const age = Math.max(0, now - shakeAt) / 1000;
      if (age > .38) giveHint();
      if (age >= .64 || reduced.matches) {
        settleBox();
      } else {
        sway = Math.sin(age * 32) * Math.sin(age / .64 * Math.PI) ** .65;
      }
    }
    if (gesture?.type === 'shake' && !reduced.matches) sway = gesture.sway;
    if (rebound) {
      const fraction = clamp((now - rebound.start) / 310);
      const rest = (1 - fraction) ** 2;
      progress = rebound.progress * rest;
      grip = { side: rebound.side, x: rebound.x * rest, y: rebound.y * rest };
      if (fraction === 1) resetPull();
    }
    const opening = releasedAt !== null;
    const time = opening ? release + Math.max(0, now - releasedAt) / 1000
      : (reduced.matches || gesture ? enterEnd : Math.min(enterEnd, elapsed)) + progress * (release-enterEnd);
    if (opening) {
      if (reduced.matches || !draw || time >= 3.57) {
        callbacks.finish();
        return;
      }
      if (time >= 3.24 && !revealed) {
        revealed = true;
        callbacks.reveal();
      }
      while (cue < bells.length && time >= bells[cue][0]) {
        const [at, pitch] = bells[cue++];
        if (time - at < .14) callbacks.chime(pitch);
      }
    }
    if (draw) {
      const hints = opening || shakeAt !== null || gesture?.type === 'shake' ? 0
        : clamp(1 - progress*2.8) * (reduced.matches ? 1 : clamp((elapsed-.27)*6));
      const pulse = reduced.matches || elapsed > 4 ? 0 : Math.sin(elapsed*2*Math.PI);
      try { draw(time, { grip, sway, hints, pulse }, scale); }
      catch (error) {
        console.warn('插画暂时无法绘制，保留手动拉丝带操作。', error);
        useStill();
      }
    }
    if (opening || shakeAt !== null || rebound || (!reduced.matches && elapsed < 4.05)) schedule();
  }

  function resetPull() {
    grip = rebound = null;
    progress = 0;
    view.classList.remove('pulling');
    handle.setAttribute('aria-valuenow', '0');
    guide.textContent = idleText;
  }

  function pull(side, x, y) {
    const previous = progress;
    const reach = Math.hypot(x, Math.min(Math.abs(y) * .66, x * .95));
    progress = clamp(reach / distance);
    grip = { side, x: clamp(x,0,143), y: clamp(y,-147,115) };
    handle.setAttribute('aria-valuenow', Math.round(progress * 100));
    view.classList.toggle('pulling', progress > .03);
    const text = progress > .66 ? '再拉一点点，就要解开啦' : idleText;
    if (guide.textContent !== text) guide.textContent = text;
    if (previous < .52 && progress >= .52) callbacks.chime(7);
    if (progress >= 1) {
      if (!callbacks.commit()) return;
      releasedAt = performance.now();
      gesture = rebound = null;
      view.classList.add('released');
      view.querySelector('.ritual').inert = true;
      stopSensor();
    }
    schedule();
  }

  function shake() {
    if (!active() || shakeAt !== null || gesture?.type === 'pull') return;
    resetPull();
    gesture = null;
    shakeAt = performance.now();
    hintGiven = false;
    view.classList.add('shaking');
    shakeButton.disabled = true;
    callbacks.chime(4);
    schedule();
  }

  function grab(event) {
    if (!active() || gesture || !event.isPrimary || event.button !== 0) return;
    const box = canvas.getBoundingClientRect();
    const x = (event.clientX - box.left - box.width/2) / scale;
    const y = (event.clientY - box.top - box.height/2) / scale;
    const ax = Math.abs(x);
    if (ax > 164 || y < -150 || y > 155) return;
    if (shakeAt !== null) settleBox();
    const bow = y < -29 && ax <= 145;
    const ribbon = y >= -29 && y < 108 && ax > 42 && Math.abs(ax - 54 - y*.68) < 45;
    const type = bow || ribbon ? 'pull' : 'shake';
    resetPull();
    handle.setPointerCapture(event.pointerId);
    gesture = {
      type, id: event.pointerId, x: event.clientX, y: event.clientY,
      side: ax < 21 ? 0 : Math.sign(x), detect: shakeDetector(event.clientX), sway: 0,
    };
    schedule();
  }
  function move(event) {
    if (!active() || gesture?.id !== event.pointerId) return;
    const dx = (event.clientX - gesture.x) / scale;
    const dy = (event.clientY - gesture.y) / scale;
    if (gesture.type === 'pull') {
      if (!gesture.side && Math.abs(dx) >= 3) gesture.side = Math.sign(dx);
      if (gesture.side) pull(gesture.side, Math.max(0, gesture.side * dx), dy);
    } else {
      gesture.sway = clamp(dx/55,-1,1);
      if (gesture.detect(event.clientX, event.timeStamp)) shake();
    }
    schedule();
  }
  function releaseGrip(event) {
    if (gesture?.id !== event.pointerId) return;
    if (event.type === 'pointerup') move(event);
    if (!gesture) return;
    gesture = null;
    if (progress > 0 && !reduced.matches) {
      rebound = { ...grip, progress, start: performance.now() };
    } else resetPull();
    schedule();
  }
  on(handle, 'pointerdown', grab);
  on(handle, 'pointermove', move);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) on(handle, event, releaseGrip);
  on(handle, 'keydown', event => {
    if (!active() || gesture || shakeAt !== null) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(event.key)) return;
    event.preventDefault();
    rebound = null;
    if (['Home','ArrowDown'].includes(event.key)) {
      resetPull();
      schedule();
    } else {
      const side = event.key === 'ArrowLeft' ? -1 : 1;
      pull(side, distance * Math.min(1, progress + .25), 0);
    }
  });
  on(handle, 'focus', () => {
    if (handle.matches(':focus-visible')) guide.textContent = '按方向键，慢慢拉开丝带';
  });
  on(handle, 'blur', () => { if (active()) guide.textContent = idleText; });
  on(shakeButton, 'click', shake);
  on(back, 'click', callbacks.back);
  on(window, 'resize', resize);
  on(reduced, 'change', schedule);
  on(document, 'visibilitychange', () => {
    if (document.hidden && gesture) releaseGrip({ pointerId: gesture.id });
  });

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
    if (gesture || shakeAt !== null || rebound || progress > 0 || document.querySelector('#catalog[open]')) {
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
    message.textContent = '手机暂时感应不到，按住盒身左右摇也可以';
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
      message.textContent = '已开启，可以轻摇手机啦';
      watchdog = setTimeout(unavailable, 3000);
    } catch { if (active()) unavailable(); }
    finally { if (!disposed) sensor.disabled = false; }
  });

  sensor.disabled = false;
  shakeButton.disabled = false;
  resetPull();
  resize();
  return {
    shake,
    destroy() {
      disposed = true;
      listeners.abort();
      stopSensor();
      cancelAnimationFrame(frameId);
      canvas.width = canvas.height = 0;
    },
  };
}
