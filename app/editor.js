'use strict';
/* Video editor. All times are seconds in the original video; cuts are simply skipped during playback and export. */

/* ---------- pure helpers ---------- */
/* Stretches of speech in the sound track: [[start, end], …]. */
function findSpeech(samples, rate, minPause = 0.7) {
  const size = Math.floor(rate * 0.02);
  const levels = [];
  for (let i = 0; i + size <= samples.length; i += size) {
    let sum = 0;
    for (let j = i; j < i + size; j++) sum += samples[j] * samples[j];
    levels.push(Math.sqrt(sum / size));
  }
  if (!levels.length) return [];
  const sorted = [...levels].sort((a, b) => a - b);
  const quiet = sorted[Math.floor(sorted.length * 0.1)], loud = sorted[Math.floor(sorted.length * 0.95)];
  const threshold = Math.max(0.006, quiet + (loud - quiet) * 0.12);
  const found = [];
  levels.forEach((level, i) => {
    if (level < threshold) return;
    const t = i * 0.02;
    const prev = found[found.length - 1];
    if (prev && t - prev[1] < minPause) prev[1] = t + 0.02;
    else found.push([t, t + 0.02]);
  });
  return found.filter(([a, b]) => b - a > 0.15);
}

/* Parts of [from, to] that remain after removing the cuts. */
function keptParts(from, to, cuts) {
  let parts = [[from, to]];
  for (const [a, b] of cuts) {
    parts = parts.flatMap(([s, e]) => (b <= s || a >= e) ? [[s, e]] : [[s, a], [b, e]].filter(([x, y]) => y - x > 0.05));
  }
  return parts;
}

/* Splits a script into short caption lines. */
function splitLines(script, maxWords = 6) {
  const lines = [];
  for (const sentence of script.split(/(?<=[।.!?…])\s+|\n+/)) {
    const words = sentence.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    const count = Math.ceil(words.length / maxWords);
    const each = Math.ceil(words.length / count);
    for (let i = 0; i < words.length; i += each) lines.push(words.slice(i, i + each).join(' '));
  }
  return lines;
}

/* Cuts the spoken stretches into pieces the recogniser can take, breaking at pauses where possible. */
function listenWindows(speech, duration, max = 28) {
  const windows = [];
  for (const [a, b] of speech.length ? speech : [[0, duration]]) {
    for (let from = Math.max(0, a - 0.2); from < b; from += max) {
      const to = Math.min(duration, from + max, b + 0.2);
      const last = windows[windows.length - 1];
      if (last && to - last[0] <= max) last[1] = to;
      else windows.push([from, to]);
    }
  }
  return windows;
}

/* Groups recognised words into caption lines that start and end with the voice. */
function wordsToCaptions(words, maxWords = 6) {
  const captions = [];
  let line = [];
  const close = () => {
    if (line.length) captions.push({ start: line[0].start, end: line[line.length - 1].end + 0.3, text: line.map((w) => w.text).join(' ') });
    line = [];
  };
  for (const word of words) {
    if (line.length && word.start - line[line.length - 1].end > 0.6) close();
    line.push(word);
    if (line.length >= maxWords || /[।.!?…]$/.test(word.text)) close();
  }
  close();
  // Do not leave a lone word on its own line when it was said right after the one before.
  for (let i = captions.length - 1; i > 0; i--) {
    const c = captions[i], before = captions[i - 1];
    if (!c.text.includes(' ') && c.start - (before.end - 0.3) < 0.4 && !/[।.!?]$/.test(before.text)) {
      before.text += ` ${c.text}`;
      before.end = c.end;
      captions.splice(i, 1);
    }
  }
  captions.forEach((c, i) => {
    const next = captions[i + 1];
    if (next) c.end = Math.min(c.end, next.start);
  });
  return captions;
}

/* ---------- state ---------- */
const FORMATS = { original: 0, portrait: 9 / 16, landscape: 16 / 9, square: 1 };
let ed = null;          // the open project
let audio = null;       // AudioContext, shared between projects
const canvas = $('edCanvas');
const g = canvas.getContext('2d');

const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = src;
});
const stamp = (t) => `${clock(t)}.${Math.floor((t % 1) * 10)}`;
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const small = (text, onclick) => el('button', { type: 'button', className: 'chip', textContent: text, onclick });

/* ---------- open / close ---------- */
async function openEditor(file) {
  audio ||= new AudioContext();
  audio.resume();
  const video = el('video', { playsInline: true, preload: 'auto' });
  video.src = URL.createObjectURL(file);
  try {
    await new Promise((resolve, reject) => { video.onloadedmetadata = resolve; video.onerror = reject; });
    // Recordings made in the browser often have no length until we seek to the end.
    if (!Number.isFinite(video.duration)) {
      await new Promise((resolve) => { video.ondurationchange = () => Number.isFinite(video.duration) && resolve(); video.currentTime = 1e7; });
      video.ondurationchange = null;
    }
    video.currentTime = 0;
  } catch {
    URL.revokeObjectURL(video.src);
    return toast('This video could not be opened.');
  }

  const master = audio.createGain();
  master.connect(audio.destination);
  const voice = audio.createMediaElementSource(video);
  voice.connect(master);
  const musicGain = audio.createGain();
  musicGain.connect(master);

  ed = {
    file, video, master, voice, musicGain,
    duration: video.duration, trim: [0, video.duration], cuts: [], removePauses: false, markIn: null,
    speech: [], sound: null, heard: false, captions: [], tapping: null, captionStyle: 'yellow',
    format: 'original', quality: 720, title: '', logo: null, items: [],
    music: '', musicBuffer: null, volume: 25, playing: false, exporting: null, sources: [], lastT: -1,
  };
  const project = ed;

  const saved = load('tp.logo', null);
  if (saved) loadImage(saved).then((img) => { project.logo = img; draw(); }).catch(() => {});

  $('home').hidden = true;
  $('editor').hidden = false;
  history.pushState({ editor: true }, '');
  $('edSeek').max = ed.duration;
  $('edStart').max = $('edEnd').max = ed.duration;
  $('edScript').replaceChildren(...scripts.map((s) => new Option(s.title || 'Untitled', s.id, false, s.id === currentId)));
  syncControls();
  showTab('cut');
  video.onseeked = () => { if (!ed?.playing) draw(); };
  video.onloadeddata = () => draw();
  draw();

  try {
    const sound = await audio.decodeAudioData(await file.arrayBuffer());
    if (ed !== project) return;
    ed.sound = sound;
    ed.speech = findSpeech(sound.getChannelData(0), sound.sampleRate);
    ed.heard = true;
  } catch {
    if (ed === project) toast('Could not read the sound, so pauses cannot be detected.');
  }
  if (ed === project) renderPanels();
}

function closeEditor() {
  if (!ed) return;
  stopListening();
  stopTapping();
  stopExport(true);
  pause();
  ed.voice.disconnect();
  ed.master.disconnect();
  URL.revokeObjectURL(ed.video.src);
  ed.video.removeAttribute('src');
  ed.video.load();
  ed = null;
  $('editor').hidden = true;
  $('home').hidden = false;
}
function leaveEditor() {
  if (ed && !confirm('Leave the editor? Your edits will be lost.')) return false;
  closeEditor();
  return true;
}

/* ---------- timeline ---------- */
function removed() {
  const pauses = [];
  if (ed.removePauses && ed.speech.length) {
    let last = 0;
    for (const [a, b] of [...ed.speech, [ed.duration, ed.duration]]) {
      // Keep a little air around speech so words are not clipped.
      if (a - last > 0.5) pauses.push([last ? last + 0.15 : 0, a - 0.15]);
      last = b;
    }
  }
  return [...ed.cuts, ...pauses];
}
const parts = () => keptParts(ed.trim[0], ed.trim[1], removed());
const finalLength = () => parts().reduce((n, [a, b]) => n + b - a, 0);

/* ---------- drawing ---------- */
function frameSize() {
  const vw = ed.video.videoWidth || 720, vh = ed.video.videoHeight || 1280;
  const ratio = FORMATS[ed.format] || vw / vh;
  const long = ed.quality === 1080 ? 1920 : 1280;
  const even = (n) => Math.round(n / 2) * 2;
  return ratio >= 1 ? [long, even(long / ratio)] : [even(long * ratio), long];
}
function cover(img, iw, ih, x, y, w, h) {
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale, sh = h / scale;
  g.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}
function wrap(text, width) {
  const lines = [''];
  for (const word of text.split(/\s+/)) {
    const next = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
    if (g.measureText(next).width > width && lines[lines.length - 1]) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  return lines;
}
function writeText(text, centerY, size, style) {
  const [W] = [canvas.width];
  g.font = `800 ${size}px system-ui, "Noto Sans Devanagari", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lines = wrap(text, W * 0.88);
  const step = size * 1.35;
  lines.forEach((line, i) => {
    const y = centerY + (i - (lines.length - 1) / 2) * step;
    if (style === 'box') {
      const w = g.measureText(line).width + size * 0.7;
      g.fillStyle = 'rgb(0 0 0 / .72)';
      g.fillRect((W - w) / 2, y - step / 2, w, step);
    } else {
      g.lineWidth = size * 0.18;
      g.lineJoin = 'round';
      g.strokeStyle = '#000';
      g.strokeText(line, W / 2, y);
    }
    g.fillStyle = style === 'yellow' ? '#ffd633' : '#fff';
    g.fillText(line, W / 2, y);
  });
}
function draw() {
  if (!ed) return;
  const [W, H] = frameSize();
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const v = ed.video, t = v.currentTime, unit = Math.min(W, H);
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  if (v.videoWidth && v.readyState >= 2) cover(v, v.videoWidth, v.videoHeight, 0, 0, W, H);

  for (const item of ed.items) {
    if (!item.img || t < item.at || t >= item.at + item.length) continue;
    const { img } = item;
    g.globalAlpha = Math.min(1, (t - item.at) * 5 + 0.2, (item.at + item.length - t) * 5);
    if (item.place === 'full') cover(img, img.width, img.height, 0, 0, W, H);
    else {
      const box = unit * (item.place === 'corner' ? 0.3 : 0.62);
      const scale = box / Math.max(img.width, img.height);
      const w = img.width * scale, h = img.height * scale;
      const x = item.place === 'corner' ? W - w - unit * 0.04 : (W - w) / 2;
      g.drawImage(img, x, item.place === 'corner' ? H * 0.12 : H * 0.14, w, h);
    }
    g.globalAlpha = 1;
  }
  if (ed.logo) {
    const h = unit * 0.11, w = h * ed.logo.width / ed.logo.height;
    g.drawImage(ed.logo, unit * 0.035, unit * 0.035, w, h);
  }
  if (ed.title.trim()) writeText(ed.title, H * 0.09, unit * 0.06, 'box');
  const caption = ed.captions.find((c) => t >= c.start && t < c.end);
  if (caption) writeText(caption.text, H * (H > W ? 0.76 : 0.85), unit * 0.062, ed.captionStyle);
}

/* ---------- playback ---------- */
function playSound(buffer, when = 0, loopIt = false, out = ed.master) {
  const source = audio.createBufferSource();
  source.buffer = buffer;
  source.loop = loopIt;
  source.connect(out);
  source.start(when);
  ed.sources.push(source);
  return source;
}
function stopSounds() {
  for (const s of ed.sources) { try { s.stop(); } catch { /* already stopped */ } }
  ed.sources = [];
}
function seekTo(t) {
  return new Promise((resolve) => {
    if (Math.abs(ed.video.currentTime - t) < 0.01) return resolve();
    ed.video.addEventListener('seeked', resolve, { once: true });
    ed.video.currentTime = t;
  });
}
async function play() {
  if (!ed || ed.playing) return;
  await audio.resume();
  const list = parts();
  if (!list.length) return toast('Everything is cut. Widen the trim or remove a cut.');
  let t = ed.video.currentTime;
  if (t >= list[list.length - 1][1] - 0.1 || t < list[0][0]) t = list[0][0];
  const project = ed;
  ed.playing = true;
  $('edPlay').textContent = '❚❚';
  await seekTo(t);
  if (ed !== project || !ed.playing) return;
  ed.lastT = t - 0.001;
  if (ed.musicBuffer) {
    ed.musicGain.gain.value = ed.volume / 100;
    playSound(ed.musicBuffer, 0, true, ed.musicGain);
  }
  await ed.video.play().catch(() => pause());
  requestAnimationFrame(tick);
}
function pause() {
  if (!ed) return;
  ed.playing = false;
  ed.video.pause();
  stopSounds();
  $('edPlay').textContent = '▶';
}
async function tick() {
  if (!ed?.playing) return;
  const project = ed, v = ed.video;
  const list = parts();
  let t = v.currentTime;
  const inside = list.find(([a, b]) => t >= a - 0.05 && t < b);
  if (!inside || v.ended) {
    const next = !v.ended && list.find(([a]) => a > t);
    if (!next) {
      if (ed.exporting) return stopExport(false);
      stopTapping();
      return pause();
    }
    // Jump over the cut. While exporting, hold the recorder so the jump is not recorded.
    const rec = ed.exporting?.recorder;
    if (rec?.state === 'recording') rec.pause();
    v.pause();
    await seekTo(next[0]);
    if (ed !== project || !ed.playing) return;
    await v.play().catch(() => {});
    if (rec?.state === 'paused') rec.resume();
    t = v.currentTime;
    ed.lastT = next[0] - 0.001;
  }
  for (const item of ed.items) {
    if (item.buffer && item.at > ed.lastT && item.at <= t) playSound(item.buffer);
  }
  ed.lastT = t;
  draw();
  $('edSeek').value = t;
  $('edTime').textContent = stamp(t);
  if (ed.exporting) $('edProgress').textContent = `Making video… ${Math.min(99, Math.round(100 * doneLength(t) / finalLength()))}%  (keep this screen open)`;
  requestAnimationFrame(tick);
}
const doneLength = (t) => parts().reduce((n, [a, b]) => n + Math.max(0, Math.min(t, b) - a), 0);

/* ---------- export ---------- */
async function startExport() {
  if (!ed || ed.exporting) return;
  if (!window.MediaRecorder || !canvas.captureStream) return toast('This phone cannot export video.');
  pause();
  const type = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']
    .find((x) => MediaRecorder.isTypeSupported(x));
  const project = ed;
  await seekTo(parts()[0]?.[0] ?? 0);
  draw();
  const out = audio.createMediaStreamDestination();
  ed.master.connect(out);
  const picture = canvas.captureStream(30);
  const chunks = [];
  const recorder = new MediaRecorder(new MediaStream([...picture.getVideoTracks(), ...out.stream.getAudioTracks()]),
    { mimeType: type, videoBitsPerSecond: ed.quality === 1080 ? 10_000_000 : 6_000_000 });
  ed.exporting = { recorder, out, picture, cancelled: false };
  const job = ed.exporting;
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  recorder.onstop = () => {
    if (job.cancelled || ed !== project) return;
    const mime = (recorder.mimeType || type).split(';')[0];
    const name = `edited-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${mime.includes('mp4') ? 'mp4' : 'webm'}`;
    showReview(new File(chunks, name, { type: mime }), true);
  };
  recorder.start(1000);
  $('editor').classList.add('busy');
  await play();
}
function stopExport(cancelled) {
  const job = ed?.exporting;
  if (!job) return;
  job.cancelled = cancelled;
  ed.exporting = null;
  if (job.recorder.state !== 'inactive') job.recorder.stop();
  job.picture.getTracks().forEach((track) => track.stop());
  ed.master.disconnect(job.out);
  pause();
  $('editor').classList.remove('busy');
  $('edProgress').textContent = '';
}

/* ---------- panels ---------- */
function showTab(name) {
  for (const b of $('edTabs').children) b.setAttribute('aria-selected', b.dataset.tab === name);
  for (const p of document.querySelectorAll('[data-panel]')) p.hidden = p.dataset.panel !== name;
}
function syncControls() {
  $('edStart').value = ed.trim[0];
  $('edEnd').value = ed.trim[1];
  $('edPauses').checked = ed.removePauses;
  $('edFormat').value = ed.format;
  $('edQuality').value = ed.quality;
  $('edTitle').value = ed.title;
  $('edStyle').value = ed.captionStyle;
  $('edMusic').value = ed.music;
  $('edVolume').value = ed.volume;
  $('edSeek').value = 0;
  $('edTime').textContent = stamp(0);
  renderPanels();
}
function renderPanels() {
  if (!ed) return;
  $('edStartOut').textContent = stamp(ed.trim[0]);
  $('edEndOut').textContent = stamp(ed.trim[1]);
  $('edLength').textContent = `Final video: ${clock(finalLength())} of ${clock(ed.duration)}`;
  $('edMark').textContent = ed.markIn === null ? 'Cut: mark start here' : `Cut from ${stamp(ed.markIn)} to here`;
  $('edCuts').replaceChildren(...ed.cuts.map((c, i) => el('div', { className: 'row' },
    el('span', { textContent: `Removed ${stamp(c[0])} – ${stamp(c[1])}` }),
    small('Undo', () => { ed.cuts.splice(i, 1); renderPanels(); }))));

  $('edCaptions').replaceChildren(...ed.captions.map((c, i) => {
    const text = el('input', { type: 'text', value: c.text, oninput: () => { c.text = text.value; draw(); } });
    return el('div', { className: 'caption' },
      el('div', { className: 'row' },
        small(`▶ ${stamp(c.start)}`, () => { pause(); ed.video.currentTime = c.start + 0.05; showTime(c.start); }),
        small('Starts here', () => {
          // Move this line's start to the current frame; the previous line ends there.
          const t = ed.video.currentTime;
          if (t >= c.end) return toast('Pick a moment before this line ends.');
          c.start = t;
          if (i && ed.captions[i - 1].end > t) ed.captions[i - 1].end = Math.max(ed.captions[i - 1].start, t);
          renderPanels();
          draw();
        }),
        small('✕', () => { ed.captions.splice(i, 1); renderPanels(); draw(); })),
      text);
  }));

  $('edItems').replaceChildren(...[...ed.items].sort((a, b) => a.at - b.at).map((item) => {
    const row = el('div', { className: 'row' }, el('span', { textContent: `${stamp(item.at)}  ${item.name}` }));
    if (item.img) {
      const place = el('select', { onchange: () => { item.place = place.value; draw(); } },
        new Option('Top', 'card'), new Option('Full screen', 'full'), new Option('Corner', 'corner'));
      place.value = item.place;
      const length = el('select', { onchange: () => { item.length = Number(length.value); draw(); } },
        ...[2, 3, 5, 8].map((s) => new Option(`${s}s`, s)));
      length.value = item.length;
      row.append(place, length);
    }
    row.append(small('✕', () => { ed.items.splice(ed.items.indexOf(item), 1); renderPanels(); draw(); }));
    return row;
  }));

  const ideas = suggestFor(ed.captions);
  $('edIdeas').replaceChildren(...(ed.captions.length
    ? ideas.map((idea) => el('div', { className: 'idea' },
      el('img', { src: pictureURL(idea.picture), alt: '' }),
      el('div', {}, el('b', { textContent: `${stamp(idea.at)} · ${idea.picture.name} + ${SOUNDS[idea.sound].name}` }), el('small', { textContent: idea.text })),
      small('Add', async () => { await addIdea(idea); toast('Added.'); })))
    : [el('p', { className: 'muted', textContent: 'Make captions first. Suggestions come from the words in them.' })]));
  if (ed.captions.length && !ideas.length) $('edIdeas').replaceChildren(el('p', { className: 'muted', textContent: 'No matching words found. Pick from the library below.' }));
  $('edAddAll').hidden = !ideas.length;
  if (ed.captions.length) $('edTuneIdea').textContent = `Suggested music: ${TUNES[suggestTune(ed.captions.map((c) => c.text).join(' '))].name}`;
  else $('edTuneIdea').textContent = '';
}
function showTime(t) {
  $('edSeek').value = t;
  $('edTime').textContent = stamp(t);
}

async function addPicture(picture, at = ed.video.currentTime, place = 'card') {
  const item = { at, length: 3, place, name: picture.name, img: await loadImage(pictureURL(picture)) };
  ed.items.push(item);
  renderPanels();
  draw();
}
function addSound(id, at = ed.video.currentTime) {
  ed.items.push({ at, name: `♪ ${SOUNDS[id].name}`, buffer: builtinSound(audio, id) });
  renderPanels();
}
async function addIdea(idea) {
  if (ed.items.some((i) => i.img && i.name === idea.picture.name && Math.abs(i.at - idea.at) < 0.1)) return;
  await addPicture(idea.picture, idea.at);
  addSound(idea.sound, idea.at);
}
function setMusic(id) {
  pause();
  ed.music = id;
  ed.musicBuffer = id && id !== 'own' ? builtinSound(audio, id) : null;
}

/* ---------- wiring ---------- */
$('edTabs').onclick = (e) => { if (e.target.dataset.tab) showTab(e.target.dataset.tab); };
$('edPlay').onclick = () => (ed.playing ? pause() : play());
$('edBack').onclick = () => history.back();
$('edSeek').oninput = (e) => { pause(); ed.video.currentTime = Number(e.target.value); showTime(Number(e.target.value)); };
$('edStart').oninput = (e) => { pause(); ed.trim[0] = Math.min(Number(e.target.value), ed.trim[1] - 0.5); e.target.value = ed.trim[0]; ed.video.currentTime = ed.trim[0]; showTime(ed.trim[0]); renderPanels(); };
$('edEnd').oninput = (e) => { pause(); ed.trim[1] = Math.max(Number(e.target.value), ed.trim[0] + 0.5); e.target.value = ed.trim[1]; ed.video.currentTime = ed.trim[1] - 0.05; showTime(ed.trim[1]); renderPanels(); };
$('edPauses').onchange = (e) => {
  if (e.target.checked && !ed.speech.length) { e.target.checked = false; return toast(ed.heard ? 'No speech found in this video.' : 'Still listening to the video. Try again in a moment.'); }
  ed.removePauses = e.target.checked;
  renderPanels();
};
$('edMark').onclick = () => {
  const t = ed.video.currentTime;
  if (ed.markIn === null) ed.markIn = t;
  else {
    if (Math.abs(t - ed.markIn) > 0.1) ed.cuts.push([Math.min(t, ed.markIn), Math.max(t, ed.markIn)]);
    ed.markIn = null;
  }
  renderPanels();
};
/* ---------- captions from the voice ---------- */
let listener = null, listening = false;

function stopListening() {
  if (!listening) return;
  // Ending the worker is the only way to stop it mid-way; downloaded files stay cached.
  listener.terminate();
  listener = null;
  finishListening('');
}
function finishListening(message) {
  listening = false;
  $('edListen').textContent = 'Captions from my voice';
  $('edHearing').textContent = message;
}
/* The sound as the recogniser wants it: one channel, 16 kHz. */
async function samplesAt16k(sound) {
  const offline = new OfflineAudioContext(1, Math.ceil(sound.duration * 16000), 16000);
  const source = offline.createBufferSource();
  source.buffer = sound;
  source.connect(offline.destination);
  source.start();
  return (await offline.startRendering()).getChannelData(0).slice();
}
$('edListen').onclick = async () => {
  if (listening) return stopListening();
  if (!ed.sound) return toast(ed.heard ? 'This video has no sound.' : 'Still reading the video. Try again in a moment.');
  if (ed.captions.length && !confirm('Replace the current captions?')) return;
  const project = ed;
  pause();
  listening = true;
  $('edListen').textContent = 'Stop';
  $('edHearing').textContent = 'Getting ready… the first time needs internet.';
  const audioData = await samplesAt16k(ed.sound);
  if (!listening || ed !== project) return;
  if (!listener) listener = new Worker('whisper.js', { type: 'module' });
  const failed = (detail) => {
    console.error(detail);
    listener?.terminate();
    listener = null;
    finishListening('Could not do it. Check the internet for the first download and free memory, or use “Tap to sync”.');
  };
  listener.onerror = (e) => failed(e.message);
  listener.onmessage = ({ data }) => {
    if (ed !== project) return;
    if (data.type === 'download') $('edHearing').textContent = `Downloading the speech model… ${Math.round(data.done / 1e6)} of ${Math.round(data.total / 1e6)} MB`;
    else if (data.type === 'listening') $('edHearing').textContent = `Listening… part ${data.done + 1} of ${data.total}. Keep the app open.`;
    else if (data.type === 'error') failed(data.message);
    else {
      const captions = wordsToCaptions(data.words);
      if (!captions.length) return finishListening('No words were recognised.');
      ed.captions = captions;
      finishListening('Done. Check the spelling below and fix any wrong words.');
      renderPanels();
      draw();
    }
  };
  listener.postMessage({
    audio: audioData, windows: listenWindows(ed.speech, ed.duration),
    // The small model is needed for Hindi; the smaller one writes it in the wrong script.
    model: $('edLanguage').value === 'hi' ? 'small' : 'base', language: $('edLanguage').value,
  }, [audioData.buffer]);
};

/* ---------- tap to sync ---------- */
function stopTapping() {
  if (!ed?.tapping) return;
  ed.tapping = null;
  $('edTapBox').hidden = true;
  renderPanels();
}
$('edTapStart').onclick = async () => {
  const script = scripts.find((s) => s.id === Number($('edScript').value));
  const lines = splitLines(script?.text || '');
  if (!lines.length) return toast('That script is empty.');
  if (ed.captions.length && !confirm('Replace the current captions?')) return;
  stopListening();
  pause();
  ed.captions = [];
  ed.tapping = { lines, next: 0 };
  $('edTapBox').hidden = false;
  $('edTapLine').textContent = lines[0];
  $('edTap').textContent = 'Tap when you hear this line start';
  renderPanels();
  ed.video.currentTime = ed.trim[0];
  await play();
};
$('edTap').onclick = () => {
  const job = ed.tapping;
  if (!job) return;
  if (!ed.playing) return play();
  const t = ed.video.currentTime;
  const previous = ed.captions[ed.captions.length - 1];
  if (previous) previous.end = t;
  ed.captions.push({ start: t, end: ed.trim[1], text: job.lines[job.next] });
  job.next++;
  $('edTapLine').textContent = job.lines[job.next] ?? 'All lines done. Tap “Finish” when the last line ends.';
  $('edTap').textContent = job.next < job.lines.length ? 'Tap when you hear this line start' : 'Finish';
  if (job.next > job.lines.length) {
    ed.captions.pop();
    ed.captions[ed.captions.length - 1].end = t;
    pause();
    stopTapping();
  }
};
$('edTapStop').onclick = () => {
  const last = ed.captions[ed.captions.length - 1];
  if (last && ed.playing) last.end = Math.min(last.end, Math.max(last.start + 0.5, ed.video.currentTime));
  pause();
  stopTapping();
};
$('edStyle').onchange = (e) => { ed.captionStyle = e.target.value; draw(); };
$('edFormat').onchange = (e) => { ed.format = e.target.value; draw(); };
$('edQuality').onchange = (e) => { ed.quality = Number(e.target.value); draw(); };
$('edTitle').oninput = (e) => { ed.title = e.target.value; draw(); };

/* A picture chosen from the phone, shrunk so it stays light. */
async function shrink(file, max) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = el('canvas', { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}
function filePicker(id, use) {
  $(id).onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { await use(file); } catch { toast('That file could not be used.'); }
  };
}
filePicker('edLogo', async (file) => {
  const data = await shrink(file, 400);
  ed.logo = await loadImage(data);
  store('tp.logo', data);
  draw();
});
$('edLogoRemove').onclick = () => { ed.logo = null; localStorage.removeItem('tp.logo'); draw(); };
filePicker('edPhoto', async (file) => {
  const img = await loadImage(await shrink(file, 1600));
  ed.items.push({ at: ed.video.currentTime, length: 3, place: 'full', name: 'My photo', img });
  renderPanels();
  draw();
});
filePicker('edOwnMusic', async (file) => {
  pause();
  const buffer = await audio.decodeAudioData(await file.arrayBuffer());
  ed.music = 'own';
  ed.musicBuffer = buffer;
  $('edMusic').value = 'own';
});
$('edMusic').onchange = (e) => {
  if (e.target.value === 'own' && !ed.musicBuffer) { e.target.value = ''; return $('edOwnMusic').click(); }
  setMusic(e.target.value);
};
$('edVolume').oninput = (e) => { ed.volume = Number(e.target.value); ed.musicGain.gain.value = ed.volume / 100; };
$('edAddAll').onclick = async () => {
  for (const idea of suggestFor(ed.captions)) await addIdea(idea);
  setMusic(suggestTune(ed.captions.map((c) => c.text).join(' ')));
  $('edMusic').value = ed.music;
  toast('Pictures, sounds and music added. Press play to check.');
};
$('edExport').onclick = startExport;
$('edCancel').onclick = () => stopExport(true);

$('edPictures').replaceChildren(...PICTURES.map((p) => el('button', {
  type: 'button', title: p.name,
  onclick: async () => { await addPicture(p); toast(`${p.name} added at ${stamp(ed.video.currentTime)}`); },
}, el('img', { src: pictureURL(p), alt: p.name }), el('small', { textContent: p.name }))));
$('edSounds').replaceChildren(...Object.entries(SOUNDS).map(([id, s]) => el('div', { className: 'row' },
  el('span', { textContent: s.name }),
  small('Listen', () => { audio.resume(); playSound(builtinSound(audio, id), 0, false, audio.destination); }),
  small('Add here', () => { addSound(id); toast(`Added at ${stamp(ed.video.currentTime)}`); }))));
$('edMusic').replaceChildren(new Option('No music', ''), ...Object.entries(TUNES).map(([id, t]) => new Option(t.name, id)), new Option('My own file…', 'own'));

filePicker('videoPick', openEditor);
$('editBtn').onclick = () => $('videoPick').click();
document.addEventListener('visibilitychange', () => {
  if (!ed || !document.hidden) return;
  if (ed.exporting) { stopExport(true); toast('Export stopped. Keep the app open while the video is made.'); }
  else pause();
});
