// Entrance ends at 0.36 s. The finger, not the clock, controls the next
// phase. Only a completed pull starts the spring, lid and letter sequence.
function handlePresent(view, index, origin, callbacks) {
  const canvas = view.querySelector('canvas');
  const handle = view.querySelector('#ribbon');
  const guide = view.querySelector('#guide');
  const beforeShake = view.querySelector('#beforeShake');
  const back = view.querySelector('#back');
  const listeners = new AbortController();
  const on = (target, name, fn) => target.addEventListener(name, fn, { signal: listeners.signal });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
  const enterEnd = .36, release = 1.3, distance = 118;
  const idleText = '按住圈里的丝带，向外拉开';
  const keyboardText = '连按四次向左键或向右键';
  const start = performance.now();
  let progress = 0, grip = null, gesture = null, rebound = null;
  let releasedAt = null, revealed = false;
  let draw, frameId, scale, disposed = false;
  let cue = 0;
  const bells = [[1.33,9],[2.03,7],[2.25,12],[2.43,16],[2.69,19],[3.1,24]];
  const active = () => !disposed && view.closest('dialog').open && releasedAt === null;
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
  view.classList.remove('released', 'still');
  try {
    if (typeof createGiftPainter === 'function' && canvas.getContext('2d')) {
      draw = createGiftPainter(canvas, index, origin);
    } else useStill();
  } catch { useStill(); }

  function resize() {
    if (gesture) cancelGrip();
    const { clientWidth: w, clientHeight: h } = canvas;
    const headroom = w <= h ? Math.max(.36, (h / 2 - 144) / 150) : Infinity;
    scale = Math.min(w / 580, h / 685, 1.17, headroom);
    view.style.setProperty('--radius', (150 * scale) + 'px');
    schedule();
  }

  function frame(now) {
    frameId = 0;
    const elapsed = Math.max(0, (now - start) / 1000);
    if (rebound) {
      const fraction = clamp((now - rebound.start) / 310);
      const rest = (1 - fraction) ** 2;
      progress = rebound.progress * rest;
      view.style.setProperty('--progress', progress);
      handle.setAttribute('aria-valuenow', Math.floor(progress * 100));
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
      const hints = opening ? 0
        : clamp(1 - progress*2.8) * (reduced.matches ? 1 : clamp((elapsed-.27)*6));
      const pulse = reduced.matches || elapsed > 4 ? 0 : Math.sin(elapsed*2*Math.PI);
      try { draw(time, { grip, sway: 0, hints, pulse }, scale); }
      catch (error) {
        console.warn('插画暂时无法绘制，保留手动拉丝带操作。', error);
        useStill();
      }
    }
    if (opening || rebound || (!reduced.matches && elapsed < 4.05)) schedule();
  }

  function resetPull() {
    grip = rebound = null;
    progress = 0;
    view.classList.remove('pulling', 'at-end');
    beforeShake.disabled = false;
    view.style.setProperty('--progress', 0);
    handle.setAttribute('aria-valuenow', '0');
    guide.textContent = idleText;
  }

  function pull(side, x, y) {
    const previous = progress;
    const reach = Math.hypot(x, Math.min(Math.abs(y) * .66, x * .95));
    progress = clamp(reach / distance);
    grip = { side, x: clamp(x,0,143), y: clamp(y,-147,115) };
    const complete = progress === 1;
    const text = !gesture ? keyboardText : complete ? '松手拆开，往回收可以取消'
      : progress > .03 ? '继续向外拉，拉到底再松手' : idleText;
    handle.setAttribute('aria-valuenow', Math.floor(progress * 100));
    view.style.setProperty('--progress', progress);
    view.classList.toggle('pulling', progress > .03);
    view.classList.toggle('at-end', complete);
    beforeShake.disabled = progress > .03;
    if (guide.textContent !== text) guide.textContent = text;
    if (previous < 1 && complete) callbacks.chime(7);
    schedule();
  }

  // Reaching the end is reversible. Only a deliberate release counts.
  function untie() {
    if (!active() || progress < 1) return;
    callbacks.prepare();
    releasedAt = performance.now();
    gesture = rebound = null;
    view.classList.add('released');
    view.querySelector('.ritual').inert = true;
    schedule();
  }

  function grab(event) {
    if (!active() || gesture || !event.isPrimary || event.button !== 0) return;
    const box = canvas.getBoundingClientRect();
    const x = (event.clientX - box.left - box.width/2) / scale;
    const y = (event.clientY - box.top - box.height/2) / scale;
    // Match the two dashed rings, with a minimum touch diameter of 46 px.
    const radius = Math.max(33, 23 / scale);
    if (Math.hypot(Math.abs(x) - 94, y - 57) > radius) return;
    resetPull();
    handle.setPointerCapture(event.pointerId);
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, side: Math.sign(x), peak: 0 };
    schedule();
  }
  function move(event) {
    if (!active() || gesture?.id !== event.pointerId) return;
    const outward = gesture.side * (event.clientX - gesture.x) / scale;
    const dy = (event.clientY - gesture.y) / scale;
    // A distinct reversal ends this attempt, even if the finger swings out again.
    gesture.peak = Math.max(gesture.peak, outward);
    if (gesture.peak - outward > distance * .4) { cancelGrip(); return; }
    pull(gesture.side, Math.max(0, outward), dy);
  }
  function cancelGrip() {
    gesture = null;
    if (progress > 0 && !reduced.matches) {
      rebound = { ...grip, progress, start: performance.now() };
      view.classList.remove('at-end');
      guide.textContent = idleText;
    } else resetPull();
    schedule();
  }
  function releaseGrip(event) {
    if (gesture?.id !== event.pointerId) return;
    if (event.type === 'pointerup') {
      move(event);
      if (!gesture) return;
      if (progress === 1) { untie(); return; }
    }
    cancelGrip();
  }
  on(handle, 'pointerdown', grab);
  on(handle, 'pointermove', move);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) on(handle, event, releaseGrip);
  on(handle, 'keydown', event => {
    if (!active() || gesture || event.repeat) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(event.key)) return;
    event.preventDefault();
    rebound = null;
    if (['Home','ArrowDown'].includes(event.key)) {
      resetPull();
      schedule();
    } else {
      const side = event.key === 'ArrowLeft' ? -1 : 1;
      const previous = grip?.side === side ? progress : 0;
      pull(side, distance * Math.min(1, previous + .25), 0);
      if (progress === 1) untie();
    }
  });
  on(handle, 'focus', () => {
    if (handle.matches(':focus-visible')) guide.textContent = keyboardText;
  });
  on(handle, 'blur', () => { if (active() && !gesture) { resetPull(); schedule(); } });
  on(back, 'click', callbacks.back);
  on(window, 'resize', resize);
  on(reduced, 'change', schedule);
  const interrupt = () => { if (active() && (gesture || progress) && !rebound) cancelGrip(); };
  on(window, 'blur', interrupt);
  on(document, 'visibilitychange', () => { if (document.hidden) interrupt(); });

  resetPull();
  resize();
  return {
    canLeave: () => active() && !gesture && !progress,
    destroy() {
      disposed = true;
      listeners.abort();
      cancelAnimationFrame(frameId);
      canvas.width = canvas.height = 0;
    },
  };
}
