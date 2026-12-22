// Album positions refer to artwork IDs, independently of the numbered boxes.
(() => {
  const album = $('#catalog');
  const single = matchMedia('(orientation: portrait), (max-width: 539px)');
  const albumOrder = [
    2, 5, 0,
    6, 1, 8,
    7, 4, 3,
  ];
  const gifts = albumOrder.map(art => surprises.find(gift => gift.art === art));
  const spotlight = $('.spotlight');
  const overview = $('#overview');
  const list = $('.items');
  const hint = $('.catalog-hint');
  const introduction = hint.textContent;
  let current = 0;

  const entries = gifts.map(({ gift, shortName, art }, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'item';
    button.innerHTML = '<span class="gift-art" aria-hidden="true"></span><span class="item-name"></span>';
    button.lastElementChild.textContent = shortName || gift;
    if (shortName) button.setAttribute('aria-label', gift);
    setArtwork(button, art);
    button.addEventListener('click', () => {
      album.classList.add('reading');
      display(i);
      if (single.matches) overview.focus({ preventScroll: true });
    });
    list.append(button);
    return button;
  });

  function display(index, direction = 0) {
    current = (index + gifts.length) % gifts.length;
    const { gift, art, glimpse, caption } = gifts[current];
    entries.forEach((entry, i) => entry.setAttribute('aria-pressed', String(i === current)));
    setArtwork(spotlight, art);
    $('#giftName').textContent = gift;
    $('#glimpse').textContent = glimpse;
    $('.snapshot figcaption').textContent = caption;
    if (album.open) {
      chime([7,9,12,16,14,19,16,12,9][current]);
      if (reducedMotion.matches) return;
      spotlight.getAnimations().forEach(animation => animation.cancel());
      spotlight.animate([
        { opacity: .35, transform: 'translate(' + direction * 6 + '%, 1.5%) scale(.96)' },
        { opacity: 1, transform: 'none' }
      ], { duration: 330, easing: 'cubic-bezier(.2,.75,.3,1)' });
    }
  }

  function openAlbum() {
    if (album.open) return;
    album.classList.remove('reading');
    const clue = guess.open && $('#clues .latest p');
    hint.textContent = clue ? '「' + clue.textContent + '」' : introduction;
    hint.classList.toggle('quoted', Boolean(clue));
    $('#chooseBox span').textContent = guess.open ? '继续猜猜' : '去挑盲盒';
    display(current);
    album.showModal();
    album.scrollTop = 0;
  }

  function showAll() {
    album.classList.remove('reading');
    entries[current].focus({ preventScroll: true });
  }

  const turn = direction => display(current + direction, direction);
  $('#previousGift').addEventListener('click', () => turn(-1));
  $('#nextGift').addEventListener('click', () => turn(1));
  $('#browse').addEventListener('click', openAlbum);
  $('#compare').addEventListener('click', openAlbum);
  overview.addEventListener('click', showAll);
  album.addEventListener('cancel', event => {
    if (single.matches && album.classList.contains('reading')) {
      event.preventDefault();
      showAll();
    }
  });
  album.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[event.key];
    if (!step) return;
    const entry = entries.indexOf(event.target);
    if (Math.abs(step) === 3 && entry === -1) return;
    event.preventDefault();
    if (single.matches && !album.classList.contains('reading')) {
      const start = entry < 0 ? current : entry;
      entries[(start + step + gifts.length) % gifts.length].focus();
    } else {
      turn(step);
      if (entry !== -1) entries[current].focus();
    }
  });

  let drag;
  spotlight.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    spotlight.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  spotlight.addEventListener('pointerup', event => {
    if (event.pointerId !== drag?.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag = null;
    if (Math.abs(dx) > Math.max(34, Math.abs(dy) * 1.25)) turn(-Math.sign(dx));
  });
  spotlight.addEventListener('lostpointercapture', () => { drag = null; });

  // The shared link can open directly on the two-page spread.
  if (location.hash === '#gifts') openAlbum();
  window.addEventListener('hashchange', () => {
    if (location.hash === '#gifts') openAlbum();
  });
  album.addEventListener('close', () => {
    if (location.hash === '#gifts') history.replaceState(null, '', location.href.split('#')[0]);
  });
})();
