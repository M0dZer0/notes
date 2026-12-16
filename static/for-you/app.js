// 图鉴、摇盒和开盒共用这九条记录。数组顺序对应盒号，art 对应插画在图集中的位置。
const giftPreview = true; // 正式礼物确定后设为 false，再按浏览器记住第一次拆开的盒号。
const surprises = [
  {
    gift: '落日香水', art: 3, caption: 'Bottled sunset',
    glimpse: '把橘子色的黄昏装进小瓶子，\n留一点在你的围巾上。',
    clues: ['看不见它，却能记住一个人。', '对着手腕轻轻一按，空气就甜了。'],
    note: '想和你去看今年的第一场日落。\n你看天空，我偷偷看你。',
  },
  {
    gift: '爱心手套', art: 2, caption: 'Hold my hand',
    glimpse: '两颗小红心，一左一右。\n天冷的时候，替我牵住你的手。',
    clues: ['它们总是一起出门，却常常走丢一只。', '十根手指，挤进两个毛茸茸的小窝。'],
    note: '以前觉得等红灯很无聊，\n牵着你的手之后，偶尔也盼它久一点。',
  },
  {
    gift: '薄荷拍立得', art: 0, caption: 'You & me',
    glimpse: '第一张想拍你，第二张想拍我们，\n第三张嘛，留给你来拍。',
    clues: ['只用一瞬间，就能留下好久好久。', '咔嚓一声，慢慢吐出一张白边的小相片。'],
    note: '新年想多拍点我们的合照，\n尤其是笑到模糊的那种。',
  },
  {
    gift: '香芋耳机', art: 5, caption: 'Our playlist',
    glimpse: '歌单已经偷偷建好了，\n第一首，是你上次哼过的旋律。',
    clues: ['戴上它，晚高峰也能变安静。', '两团香芋色的软垫，刚好包住耳朵。'],
    note: '想和你听着同一首歌，\n把回去的路走成一整张专辑。',
  },
  {
    gift: '心形项链', art: 4, caption: 'Close to you',
    glimpse: '这一颗小小的心，\n想住在离你心跳最近的地方。',
    clues: ['小小一颗，碰到阳光就会眨眼睛。', '藏在毛衣领口，低头能看见一颗粉色的心。'],
    note: '如果零点只来得及说一句话，\n我想凑近一点，跟你说我爱你。',
  },
  {
    gift: '樱桃手帐', art: 7, caption: 'Little things',
    glimpse: '电影票根、小纸条，还有路边的花，\n这些小事都值得占一页。',
    clues: ['它每天都能装下一点新鲜事。', '翻开两颗樱桃，第一页等你写下日期。'],
    note: '看到好看的云，碰到好笑的事，\n第一个想分享的人，还是你。',
  },
  {
    gift: '草莓蛋糕', art: 6, caption: 'Sweet as you',
    glimpse: '最甜的那一颗留给你，\n奶油沾到鼻尖也没关系。',
    clues: ['它怕热，也怕你刚吃饱。', '雪白的云朵上，坐着好几颗红草莓。'],
    note: '今年也想和你一起，\n把“改天去吃”都变成“今天就去”。',
  },
  {
    gift: '粉色郁金香', art: 1, caption: 'Just because',
    glimpse: '路过花店，一眼就想到你。\n今天也没有什么特别的理由。',
    clues: ['它会把春天提前带到你的书桌上。', '给它一只花瓶，粉色的小酒杯会慢慢打开。'],
    note: '想把一年里最普通的周三，\n也过成可以和你约会的日子。',
  },
  {
    gift: '丝带马克杯', art: 8, caption: 'Warm hugs',
    glimpse: '热可可里多放两颗棉花糖，\n今晚的晚安也要甜一点。',
    clues: ['它有一只耳朵，却从来不听话。', '系着粉色蝴蝶结，最喜欢装满热可可。'],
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
const ready = !giftPreview && surprises.every(({ gift }) => gift.trim());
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

function setArtwork(element, art) {
  element.style.setProperty('--art-x', (art % 3) * 50 + '%');
  element.style.setProperty('--art-y', Math.floor(art / 3) * 50 + '%');
  element.dataset.art = art;
}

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
  $('#compare').hidden = n < 0;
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
  const { gift, note, art } = surprises[i];
  $('#resultNumber').textContent = number(i) + ' 号盲盒' + (ready ? '' : ' · 礼物预览');
  setArtwork($('.prize'), art);
  $('#resultTitle').textContent = gift;
  $('#resultNote').textContent = note;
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
for (const dialog of [result, letter, $('#catalog')]) {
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
