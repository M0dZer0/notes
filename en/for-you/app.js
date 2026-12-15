// 每项依次对应 01–09 号。当前线索指向悄悄话，确定礼物后一起替换 clues 和 gift。
const surprises = [
  {
    gift: '', clues: ['只能赶上，不能打包带走。', '傍晚抬头看，天空会慢慢变成橘子汽水。'],
    note: '想和你去看今年的第一场日落。\n你看天空，我偷偷看你。',
  },
  {
    gift: '', clues: ['它会让人停下来，我却有点舍不得走。', '十字路口倒数的几十秒，刚好够我牵紧你的手。'],
    note: '以前觉得等红灯很无聊，\n牵着你的手之后，偶尔也盼它久一点。',
  },
  {
    gift: '', clues: ['只要一瞬间，就能留住好久。', '等我数到三，我们一起看镜头。'],
    note: '新年想多拍点我们的合照，\n尤其是笑到模糊的那种。',
  },
  {
    gift: '', clues: ['它们总是成双出现，我们一人一只。', '左边给你，右边给我，同一首歌一起听。'],
    note: '想和你戴一副耳机，\n把回去的路走成一整张专辑。',
  },
  {
    gift: '', clues: ['只占三个字，却让我练习了好多遍。', '在零点贴着你耳朵说，最后一个字是“你”。'],
    note: '如果零点只来得及说一句话，\n我想凑近一点，跟你说我爱你。',
  },
  {
    gift: '', clues: ['每次碰见好玩的事，就忍不住想做这件事。', '打开聊天框，你总是第一个收到的人。'],
    note: '看到好看的云，碰到好笑的事，\n第一个想分享的人，还是你。',
  },
  {
    gift: '', clues: ['猜它之前，最好先留一点肚子。', '收藏夹里的小店，今晚挑一家去尝尝？'],
    note: '今年也想和你一起，\n把“改天去吃”都变成“今天就去”。',
  },
  {
    gift: '', clues: ['一周才有一次，夹在两个工作日中间。', '从周一数到第三天，晚上给我留个空吧。'],
    note: '想把一年里最普通的周三，\n也过成可以和你约会的日子。',
  },
  {
    gift: '', clues: ['拿在手里暖暖的，甜度由你选。', '要加珍珠还是芋圆？记得帮我留一口。'],
    note: '新的一年，想多听你讲讲你的一天。\n小到今天的奶茶有几分甜。',
  },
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
const clueIndex = surprises.map(() => -1);

function savedChoice() {
  if (!ready) return null;
  try {
    const value = localStorage.getItem(storageKey);
    return /^[0-8]$/.test(value) ? Number(value) : null;
  } catch { return null; }
}

let opened = savedChoice();
let selected = opened;
let session = null;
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
  bindShelfShake(button, () => {
    selected = i;
    render();
    inspectBox(true);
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
    : '选中了 ' + number(selected) + ' 号，先摇一摇还是直接拆？';
  $('#actionText').textContent = revisit ? '再看一次' : '开启盲盒';
}

function showClue(i, next) {
  const { clues } = surprises[i];
  if (next) clueIndex[i] = (clueIndex[i] + 1) % clues.length;
  const n = clueIndex[i];
  $('#boxTitle').textContent = number(i) + ' 号盲盒' + (n < 0 ? '' : ' · 线索 ' + (n + 1) + '/' + clues.length);
  $('#clue').textContent = n < 0 ? '按住盒身左右晃晃，猜猜里面是什么？' : clues[n];
  $('#shakeAgain span').textContent = n < 0 ? '摇一摇' : '再摇一摇';
  if (next && !reducedMotion.matches) {
    $('.memo').animate([
      { rotate: '0deg', scale: '.97' },
      { rotate: '2.5deg', scale: '1.035' },
      { rotate: '0deg', scale: '1' }
    ], { duration: 400, easing: 'ease-out' });
  }
}

// Reading clues and partial drags are reversible. Only a released knot counts.
function commitChoice(i) {
  const stored = savedChoice();
  if (stored !== null && stored !== i) {
    result.close();
    opened = selected = stored;
    render();
    return false;
  }
  opened = selected = i;
  if (ready && stored === null) {
    try { localStorage.setItem(storageKey, String(i)); } catch { /* 当前页仍可保留选择。 */ }
  }
  render();
  const { gift, note } = surprises[i];
  $('#resultNumber').textContent = number(i) + ' 号盲盒';
  $('#resultTitle').textContent = gift || '给你的一句悄悄话';
  $('#resultNote').textContent = note;
  $('#postscript').hidden = Boolean(gift);
  result.setAttribute('aria-labelledby', 'resultNumber');
  return true;
}

function endSession() {
  session?.destroy();
  session = null;
  unboxing.hidden = true;
  result.classList.remove('unwrap');
}

function inspectBox(shakeFirst) {
  if (result.open) return;
  if (session) endSession();
  if (selected === null) {
    hint.textContent = '先点一下你喜欢的礼盒吧';
    if (!reducedMotion.matches) {
      buttons.forEach((button, i) => button.animate(
        [{ transform: 'translateY(0)' }, { transform: 'translateY(-6%)' }, { transform: 'translateY(0)' }],
        { duration: 360, delay: (i % 3 + Math.floor(i / 3)) * 65 }
      ));
    }
    if (document.activeElement?.matches(':focus-visible')) buttons[0].focus({preventScroll: true});
    return;
  }
  const i = selected;
  const origin = buttons[i].querySelector('.parcel').getBoundingClientRect();
  showClue(i, false);
  $('#back span').textContent = ready && opened !== null ? '返回' : '换一只';
  card.hidden = true;
  $('.ritual').inert = false;
  unboxing.hidden = false;
  result.classList.add('unwrap');
  result.setAttribute('aria-labelledby','boxTitle');
  result.setAttribute('aria-describedby','guide');
  result.showModal();
  session = handlePresent(unboxing, i, {
    x: origin.left + origin.width/2,
    y: origin.top + origin.height/2,
    width: origin.width,
  }, {
    back: () => result.close(),
    clue: () => showClue(i, true),
    chime,
    commit: () => commitChoice(i),
    reveal: () => { card.hidden = false; },
    finish() {
      endSession();
      card.hidden = false;
      result.setAttribute('aria-labelledby', 'resultTitle');
      result.setAttribute('aria-describedby', 'resultNote');
      $('#resultTitle').focus({preventScroll: true});
    },
  });
  if (shakeFirst) session.shake();
}

action.addEventListener('click', () => inspectBox(false));
$('#shake').addEventListener('click', () => inspectBox(true));
result.addEventListener('close', () => { if (!result.open) endSession(); });
$('#read').addEventListener('click', () => letter.showModal());
for (const dialog of [result, letter]) {
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-close]') || (event.target === dialog && !dialog.classList.contains('unwrap'))) {
      dialog.close();
    }
  });
}
window.addEventListener('storage', (event) => {
  if (event.key !== storageKey) return;
  const saved = savedChoice();
  if (saved !== null) {
    if (result.open && saved !== selected) result.close();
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
