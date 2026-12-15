// 每项依次对应 01–09 号。填好全部 gift 后才会在当前浏览器记住最终选择。
const surprises = [
  { gift: '', note: '想和你去看今年的第一场日落。\n你看天空，我偷偷看你。' },
  { gift: '', note: '以前觉得等红灯很无聊，\n牵着你的手之后，偶尔也盼它久一点。' },
  { gift: '', note: '新年想多拍点我们的合照，\n尤其是笑到模糊的那种。' },
  { gift: '', note: '想和你戴一副耳机，\n把回去的路走成一整张专辑。' },
  { gift: '', note: '如果零点只来得及说一句话，\n我想凑近一点，跟你说我爱你。' },
  { gift: '', note: '看到好看的云，碰到好笑的事，\n第一个想分享的人，还是你。' },
  { gift: '', note: '今年也想和你一起，\n把“改天去吃”都变成“今天就去”。' },
  { gift: '', note: '想把一年里最普通的周三，\n也过成可以和你约会的日子。' },
  { gift: '', note: '新的一年，想多听你讲讲你的一天。\n小到今天的奶茶有几分甜。' },
];

const $ = (selector) => document.querySelector(selector);
const grid = $('#boxes');
const action = $('#open');
const hint = $('#hint');
const result = $('#result');
const unboxing = $('.unboxing');
const card = $('.gift-card');
const letter = $('#letter');
const number = (i) => String(i + 1).padStart(2, '0');
const ready = surprises.every(({ gift }) => gift.trim());
const storageKey = 'for-you-2027-opened';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function savedChoice() {
  if (!ready) return null;
  try {
    const value = localStorage.getItem(storageKey);
    return /^[0-8]$/.test(value) ? Number(value) : null;
  } catch { return null; }
}

let opened = savedChoice();
let selected = opened;
const buttons = surprises.map((_, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'box';
  button.setAttribute('aria-label', number(i) + ' 号盲盒');
  button.style.setProperty('--column', (i % 3) * 50 + '%');
  button.style.setProperty('--row', Math.floor(i / 3) * 50 + '%');
  button.innerHTML = '<span class="parcel" aria-hidden="true"></span><span class="tag">' + number(i) + '</span>';
  button.addEventListener('click', () => {
    selected = i;
    render();
    chime([0, 2, 4, 7, 9, 12, 14, 16, 19][i]);
  });
  grid.append(button);
  return button;
});

function render() {
  buttons.forEach((button, i) => {
    button.setAttribute('aria-pressed', String(i === selected));
    button.disabled = ready && opened !== null && i !== opened;
  });
  const revisit = selected !== null && selected === opened;
  hint.textContent = selected === null ? '挑一个喜欢的盲盒，拆开我的新年心意'
    : revisit ? number(selected) + ' 号盲盒，专属于你'
    : '选中了 ' + number(selected) + ' 号盲盒，准备好了吗？';
  $('#actionText').textContent = revisit ? '再看一次' : '开启盲盒';
}

action.addEventListener('click', () => {
  if (selected === null) {
    hint.textContent = '先点一下你喜欢的礼盒吧';
    if (!reducedMotion.matches) {
      buttons.forEach((button, i) => button.animate(
        [{ transform: 'translateY(0)' }, { transform: 'translateY(-6%)' }, { transform: 'translateY(0)' }],
        { duration: 360, delay: (i % 3 + Math.floor(i / 3)) * 65 }
      ));
    }
    if (action.matches(':focus-visible')) buttons[0].focus({preventScroll: true});
    return;
  }
  const stored = savedChoice();
  if (stored !== null) selected = stored;
  const origin = buttons[selected].querySelector('.parcel').getBoundingClientRect();
  opened = selected;
  if (ready && stored === null) {
    try { localStorage.setItem(storageKey, String(opened)); } catch { /* 当前页仍可保留选择。 */ }
  }
  render();
  const { gift, note } = surprises[opened];
  $('#resultNumber').textContent = number(opened) + ' 号盲盒';
  $('#resultTitle').textContent = gift || '给你的一句悄悄话';
  $('#resultNote').textContent = note;
  $('#postscript').hidden = Boolean(gift);
  const canvas = unboxing.querySelector('canvas');
  const animate = !reducedMotion.matches && typeof playUnboxing === 'function' && Boolean(canvas.getContext('2d'));
  card.hidden = animate;
  unboxing.hidden = !animate;
  result.classList.toggle('unwrap', animate);
  if (animate) {
    result.setAttribute('aria-labelledby', 'resultNumber');
    result.removeAttribute('aria-describedby');
  }
  result.showModal();
  if (!animate) return;
  stopAnimation = playUnboxing(canvas, opened, {
    x: origin.left + origin.width / 2,
    y: origin.top + origin.height / 2,
    width: origin.width,
  }, chime, () => { card.hidden = false; }, showCard);
});

let stopAnimation;
function showCard() {
  if (!stopAnimation) return;
  stopAnimation();
  stopAnimation = undefined;
  result.classList.remove('unwrap');
  result.setAttribute('aria-labelledby', 'resultTitle');
  result.setAttribute('aria-describedby', 'resultNote');
  unboxing.hidden = true;
  card.hidden = false;
  if (result.open) $('#resultTitle').focus({ preventScroll: true });
}
unboxing.addEventListener('click', showCard);
result.addEventListener('close', () => {
  if (!result.open) showCard();
});
reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) showCard();
});

$('#read').addEventListener('click', () => letter.showModal());
for (const dialog of [result, letter]) {
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-close]')) dialog.close();
  });
}
window.addEventListener('storage', (event) => {
  if (event.key !== storageKey) return;
  const saved = savedChoice();
  if (saved !== null) {
    opened = selected = saved;
    render();
  }
});
render();

// 轻声的八小节循环，只在用户主动点按音乐键之后播放。
const music = $('#music');
let audio;
let timer;
let beat = 0;
const melody = [
  7, 9, 12, null, 16, null, 14, 12, 11, null, 7, null, 4, 7, null, null,
  5, 7, 9, null, 12, null, 11, 9, 7, null, null, 4, 2, null, 4, null,
  7, 9, 12, null, 16, null, 19, null, 16, null, 14, 12, 11, null, 7, null,
  9, null, 12, 14, 9, null, 7, 2, 4, null, 7, null, 0, null, null, null,
];
const bass = [-12, -17, -19, -12, -15, -20, -19, -12];

function chime(semitones, delay = 0, volume = 0.055) {
  if (!audio || audio.state !== 'running') return;
  const time = audio.currentTime + delay;
  const key = audio.createOscillator();
  const gain = audio.createGain();
  key.frequency.value = 392 * 2 ** (semitones / 12);
  gain.gain.setValueAtTime(0, time);
  gain.gain.linearRampToValueAtTime(volume, time + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 2.2);
  key.connect(gain).connect(audio.destination);
  key.start(time);
  key.stop(time + 2.3);
}

function playBeat() {
  if (beat % 8 === 0) chime(bass[beat / 8], 0, 0.08);
  if (melody[beat] !== null) chime(melody[beat]);
  beat = (beat + 1) % melody.length;
}

function setMusic(playing) {
  clearInterval(timer);
  if (playing) {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
    timer = setInterval(playBeat, 385);
    playBeat();
  } else {
    audio?.suspend();
  }
  music.setAttribute('aria-pressed', String(playing));
  music.setAttribute('aria-label', playing ? '暂停音乐' : '播放音乐');
}

music.hidden = !(window.AudioContext || window.webkitAudioContext);
music.addEventListener('click', () => setMusic(music.getAttribute('aria-pressed') !== 'true'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && audio) setMusic(false);
});
