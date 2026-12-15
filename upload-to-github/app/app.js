'use strict';
const $ = (id) => document.getElementById(id);

/* ---------- storage ---------- */
const load = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const store = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { toast('Could not save — phone storage is full or blocked.'); }
};

const settings = Object.assign(
  { wpm: 130, size: 32, area: 45, dim: 45, countdown: 3, position: 'auto', center: true, mirrorCam: true, mirrorText: false, facing: 'user', format: 'auto' },
  load('tp.settings', {}));

const sample = 'Welcome to Prompter.\n\nPaste your script here. Tap "Open camera", then press the red button to record while the text scrolls.\n\nTap the text to pause. Drag it to move back or forward.\n\nनमस्ते! आप हिंदी में भी अपनी स्क्रिप्ट लिख सकते हैं।';
let scripts = load('tp.scripts', null);
if (!Array.isArray(scripts) || !scripts.length) scripts = [{ id: Date.now(), title: 'My first script', text: sample }];
let currentId = load('tp.current', scripts[0].id);
const current = () => scripts.find((s) => s.id === currentId) || scripts[0];

/* ---------- editor ---------- */
const wordCount = (t) => (t.trim().match(/\S+/g) || []).length;
const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

function renderList() {
  $('scriptList').replaceChildren(...scripts.map((s) => new Option(s.title || 'Untitled', s.id, false, s.id === current().id)));
}
function renderStats() {
  const words = wordCount(current().text);
  $('stats').textContent = `${words} words · about ${clock(words / settings.wpm * 60)} at ${settings.wpm} wpm`;
}
function showScript() {
  currentId = current().id;
  store('tp.current', currentId);
  $('title').value = current().title;
  $('text').value = current().text;
  renderList();
  renderStats();
}
$('scriptList').onchange = (e) => { currentId = Number(e.target.value); showScript(); };
$('title').oninput = (e) => { current().title = e.target.value; store('tp.scripts', scripts); renderList(); };
$('text').oninput = (e) => { current().text = e.target.value; store('tp.scripts', scripts); renderStats(); };
$('newBtn').onclick = () => {
  const s = { id: Date.now(), title: '', text: '' };
  scripts.unshift(s);
  currentId = s.id;
  store('tp.scripts', scripts);
  showScript();
  $('title').focus();
};
$('deleteBtn').onclick = () => {
  if (!confirm(`Delete "${current().title || 'Untitled'}"?`)) return;
  scripts = scripts.filter((s) => s.id !== currentId);
  if (!scripts.length) scripts = [{ id: Date.now(), title: '', text: '' }];
  currentId = scripts[0].id;
  store('tp.scripts', scripts);
  showScript();
};

/* ---------- scrolling ---------- */
let offset = 0, playing = false, lastFrame = 0;
const guideY = () => $('box').clientHeight * 0.28;
const maxOffset = () => Math.max(0, $('content').offsetHeight - parseFloat(getComputedStyle($('content')).lineHeight));

function place() {
  $('content').style.transform = `translate3d(0, ${guideY() - offset - settings.size * 0.7}px, 0)`;
}
function seek(value) { offset = Math.min(maxOffset(), Math.max(0, value)); place(); }

function frame(now) {
  if (!playing) return;
  const words = wordCount(current().text) || 1;
  // Speed follows words-per-minute, so changing text size does not change the pace.
  const pxPerSec = $('content').offsetHeight / (words / settings.wpm * 60);
  seek(offset + pxPerSec * Math.min(now - lastFrame, 100) / 1000);
  lastFrame = now;
  if (offset >= maxOffset()) return setPlaying(false);
  requestAnimationFrame(frame);
}
function setPlaying(on) {
  if (on === playing) return;
  if (on && offset >= maxOffset()) offset = 0;
  playing = on;
  $('stage').classList.toggle('playing', on);
  if (on) { lastFrame = performance.now(); requestAnimationFrame(frame); }
}

/* Tap the text to play/pause, drag to move. */
let drag = null;
$('box').onpointerdown = (e) => {
  drag = { y: e.clientY, offset, moved: false, wasPlaying: playing };
  $('box').setPointerCapture(e.pointerId);
};
$('box').onpointermove = (e) => {
  if (!drag) return;
  const dy = e.clientY - drag.y;
  if (Math.abs(dy) > 8 && !drag.moved) { drag.moved = true; setPlaying(false); }
  if (drag.moved) seek(drag.offset - dy);
};
$('box').onpointerup = () => {
  if (drag && !drag.moved) { cancelCountdown(); setPlaying(!playing); }
  else if (drag && drag.wasPlaying) setPlaying(true);
  drag = null;
};
$('box').onpointercancel = () => { drag = null; };

/* ---------- settings ---------- */
function applySettings() {
  const box = $('box');
  box.style.setProperty('--size', `${settings.size}px`);
  box.style.setProperty('--area', settings.area);
  box.style.setProperty('--dim', settings.dim / 100);
  box.classList.toggle('center', settings.center);
  box.classList.toggle('mirror', settings.mirrorText);
  $('preview').classList.toggle('mirror', settings.mirrorCam && settings.facing === 'user');
  $('speedVal').textContent = `${settings.wpm} wpm`;
  layout();
}
/* In landscape the lens is on one short edge: keep text beside it and controls opposite. */
function layout() {
  const angle = screen.orientation?.angle ?? ((window.orientation ?? 90) + 360) % 360;
  let lens = angle === 270 ? 'right' : 'left';
  if (settings.facing !== 'user') lens = 'left';
  const pos = settings.position === 'auto' ? lens : settings.position;
  $('box').classList.remove('pos-left', 'pos-right', 'pos-center');
  $('box').classList.add(`pos-${pos}`);
  $('stage').classList.toggle('rail-left', pos === 'right');
  frameVideo();
  place();
}
const RATIOS = { portrait: 9 / 16, landscape: 16 / 9 };
/* Show the preview in the chosen video shape, so what you see is what gets recorded. */
function frameVideo() {
  for (const b of $('format').children) b.setAttribute('aria-pressed', b.dataset.format === settings.format);
  const style = $('preview').style;
  const ratio = RATIOS[settings.format];
  if (!ratio) { style.left = style.top = style.width = style.height = ''; return; }
  const W = $('stage').clientWidth, H = $('stage').clientHeight;
  const w = Math.min(W, H * ratio), h = w / ratio;
  let top = (H - h) / 2;
  // Upright phone, wide video: sit below the text where there is room.
  if (H > W) top = Math.max(top, Math.min($('box').getBoundingClientRect().bottom + 8, H - h - 190));
  Object.assign(style, { left: `${(W - w) / 2}px`, top: `${top}px`, width: `${w}px`, height: `${h}px` });
}
function setSetting(key, value) {
  settings[key] = value;
  store('tp.settings', settings);
  applySettings();
  renderStats();
}
for (const input of document.querySelectorAll('[data-key]')) {
  const key = input.dataset.key;
  const sync = () => {
    if (input.type === 'checkbox') input.checked = settings[key];
    else input.value = settings[key];
    if (input.type === 'range') input.parentElement.querySelector('output').textContent = settings[key] + input.dataset.unit;
  };
  input.addEventListener('input', () => {
    setSetting(key, input.type === 'checkbox' ? input.checked : input.type === 'range' ? Number(input.value) : input.value);
    sync();
  });
  $('settingsBtn').addEventListener('click', sync);
}
$('settingsBtn').onclick = () => { setPlaying(false); $('settings').showModal(); };
$('slower').onclick = () => setSetting('wpm', Math.max(50, settings.wpm - 10));
$('faster').onclick = () => setSetting('wpm', Math.min(300, settings.wpm + 10));

/* ---------- screen rotation ---------- */
/* mode: 'auto' follows the phone, 'portrait' / 'landscape' hold that way, 'off' leaves it to the phone settings. */
function rotateScreen(mode) {
  // The Android app can turn the screen even when auto-rotate is off.
  if (window.AndroidSaver?.orientation) return AndroidSaver.orientation(mode);
  // Browsers allow this only in some installed web apps (not on iPhone).
  try {
    if (mode === 'portrait' || mode === 'landscape') screen.orientation.lock(mode).catch(() => {});
    else screen.orientation.unlock();
  } catch { /* not supported */ }
}

/* ---------- camera ---------- */
let stream = null, cameraRequest = 0, cameraUpright = true;

function stopCamera() {
  cameraRequest++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  $('preview').srcObject = null;
}
async function startCamera() {
  stopCamera();
  const request = cameraRequest;
  cameraUpright = innerHeight > innerWidth;
  if (!navigator.mediaDevices?.getUserMedia) return toast('Camera needs an https:// address. You can still use the scrolling text.');
  const video = { facingMode: settings.facing, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } };
  let next;
  try {
    next = await navigator.mediaDevices.getUserMedia({ video, audio: true });
  } catch {
    try {
      next = await navigator.mediaDevices.getUserMedia({ video });
      toast('Microphone is blocked — videos will have no sound.');
    } catch {
      return toast('Camera is blocked. Allow camera access in your browser settings.');
    }
  }
  // The user may have left or switched camera while the permission prompt was open.
  if (request !== cameraRequest) return next.getTracks().forEach((t) => t.stop());
  stream = next;
  $('preview').srcObject = stream;
  $('preview').play().catch(() => {});
}

let wakeLock = null;
async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not available */ }
}

async function openStage() {
  if (!current().text.trim()) { toast('Write your script first.'); return $('text').focus(); }
  $('content').textContent = current().text;
  $('home').hidden = true;
  $('stage').hidden = false;
  offset = 0;
  applySettings();
  history.pushState({ stage: true }, '');
  keepAwake();
  rotateScreen(settings.format);
  await startCamera();
}
function closeStage() {
  cancelCountdown();
  stopRecording();
  setPlaying(false);
  stopCamera();
  rotateScreen('off');
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  $('settings').close();
  $('stage').hidden = true;
  $('home').hidden = false;
}
$('openBtn').onclick = openStage;
$('backBtn').onclick = () => history.back();
window.onpopstate = () => {
  if (!$('stage').hidden) closeStage();
  else if (!$('editor').hidden && !leaveEditor()) history.pushState({ editor: true }, '');
};
$('flipBtn').onclick = async () => {
  setSetting('facing', settings.facing === 'user' ? 'environment' : 'user');
  await startCamera();
};
$('playBtn').onclick = () => { cancelCountdown(); setPlaying(!playing); };
$('restartBtn').onclick = () => { cancelCountdown(); setPlaying(false); seek(0); };

/* ---------- recording ---------- */
for (const b of $('format').children) {
  b.onclick = () => {
    cancelCountdown();
    setSetting('format', b.dataset.format);
    rotateScreen(settings.format);
    if (b.dataset.format !== 'landscape') return;
    // Give the screen a moment to turn before suggesting it.
    setTimeout(() => {
      if (!$('stage').hidden && innerHeight > innerWidth) toast('Turn the phone sideways for a wider, sharper picture (auto-rotate on).');
    }, 1000);
  };
}

/* What to record: the camera itself, or a centre crop of it when the chosen shape differs. */
function recordingSource() {
  const video = $('preview');
  const ratio = RATIOS[settings.format];
  const vw = video.videoWidth, vh = video.videoHeight;
  const plain = { stream, stop() {} };
  if (!ratio || !vw || Math.abs(vw / vh - ratio) < 0.02) return plain;
  const canvas = document.createElement('canvas');
  if (!canvas.captureStream) { toast('This browser cannot change the video shape. Turn the phone instead.'); return plain; }
  const long = Math.max(1280, Math.round(ratio > 1 ? Math.min(vw, vh * ratio) : Math.min(vh, vw / ratio)));
  const short = Math.round(long * Math.min(ratio, 1 / ratio) / 2) * 2;
  canvas.width = ratio > 1 ? long : short;
  canvas.height = ratio > 1 ? short : long;
  canvas.className = 'recorder-canvas';
  $('stage').append(canvas);
  const ctx = canvas.getContext('2d');
  let running = true;
  const draw = () => {
    if (!running) return;
    const w = video.videoWidth, h = video.videoHeight;
    if (w && h) {
      const cw = Math.min(w, h * ratio), ch = cw / ratio;
      ctx.drawImage(video, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, canvas.width, canvas.height);
    }
    requestAnimationFrame(draw);
  };
  draw();
  const picture = canvas.captureStream(30);
  return {
    stream: new MediaStream([...picture.getVideoTracks(), ...stream.getAudioTracks()]),
    // Stop only the canvas track; the microphone stays live for the next take.
    stop() { running = false; picture.getTracks().forEach((t) => t.stop()); canvas.remove(); },
  };
}

let recorder = null, recordTimer = null, countTimer = null, take = null;

function cancelCountdown() {
  clearInterval(countTimer);
  countTimer = null;
  $('countdown').hidden = true;
}
function countdown(then) {
  let left = settings.countdown;
  if (!left) return then();
  $('countdown').textContent = left;
  $('countdown').hidden = false;
  countTimer = setInterval(() => {
    if (--left) $('countdown').textContent = left;
    else { cancelCountdown(); then(); }
  }, 1000);
}
function startRecording() {
  if (!stream) return;
  const type = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']
    .find((t) => MediaRecorder.isTypeSupported(t));
  const chunks = [];
  const source = recordingSource();
  try {
    recorder = new MediaRecorder(source.stream, { mimeType: type, videoBitsPerSecond: 8_000_000 });
  } catch {
    source.stop();
    return toast('This browser cannot record video.');
  }
  const rec = recorder;
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  rec.onstop = () => { source.stop(); showReview(new Blob(chunks, { type: rec.mimeType || type })); };
  rec.onerror = () => toast('Recording stopped because of an error.');
  rec.start(1000);
  const began = Date.now();
  $('recTime').textContent = '0:00';
  $('recBadge').hidden = false;
  recordTimer = setInterval(() => { $('recTime').textContent = clock((Date.now() - began) / 1000); }, 500);
  $('stage').classList.add('recording');
  setPlaying(true);
}
function stopRecording() {
  if (!recorder) return;
  if (recorder.state !== 'inactive') recorder.stop();
  recorder = null;
  clearInterval(recordTimer);
  $('recBadge').hidden = true;
  $('stage').classList.remove('recording');
  setPlaying(false);
}
$('recBtn').onclick = () => {
  if (recorder) return stopRecording();
  if (countTimer) return cancelCountdown();
  if (!stream) return toast('Camera is not ready.');
  if (!window.MediaRecorder) return toast('This browser cannot record video.');
  setPlaying(false);
  countdown(startRecording);
};

/* ---------- review & save ---------- */
function showReview(blob, edited = false) {
  if (!blob.size) return toast('Nothing was recorded.');
  const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const file = edited ? blob : new File([blob], `prompter-${stamp}.${ext}`, { type: blob.type.split(';')[0] });
  take = { file, url: URL.createObjectURL(file), saved: false };
  $('reviewEditBtn').hidden = edited;
  $('playback').src = take.url;
  $('review').showModal();
}
/* The Android app has no download or share support, so hand the file to native code. */
async function saveNative(file) {
  if (!AndroidSaver.begin(file.name, file.type)) return false;
  const step = 512 * 1024;
  for (let at = 0; at < file.size; at += step) {
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file.slice(at, at + step));
    });
    if (!AndroidSaver.chunk(data)) return false;
  }
  return AndroidSaver.end();
}
let saving = false;
async function saveToPhone() {
  if (saving) return false;
  saving = true;
  toast('Saving…');
  const ok = await saveNative(take.file).catch(() => false);
  saving = false;
  if (ok && take) take.saved = take.inMovies = true;
  return ok;
}
$('saveBtn').onclick = async () => {
  if (window.AndroidSaver) {
    if (take.inMovies) return toast('Already saved in Movies/Prompter.');
    const ok = await saveToPhone();
    return toast(ok ? 'Saved in Movies/Prompter.' : 'Could not save. Check free space and try again.');
  }
  const a = Object.assign(document.createElement('a'), { href: take.url, download: take.file.name });
  a.click();
  take.saved = true;
  toast('Saved to Downloads.');
};
/* Share sheet: WhatsApp, Instagram, YouTube, Drive and so on. Works on the original or the edited video. */
$('shareBtn').hidden = !window.AndroidSaver && !navigator.canShare;
$('shareBtn').onclick = async () => {
  if (window.AndroidSaver) {
    // The file must exist on the phone before another app can read it.
    if (!take.inMovies && !(await saveToPhone())) return toast('Could not prepare the video. Check free space.');
    if (!AndroidSaver.share()) toast('No app found to share with.');
    return;
  }
  if (!navigator.canShare?.({ files: [take.file] })) return toast('Sharing is not supported here. Use Save video.');
  try {
    await navigator.share({ files: [take.file] });
    take.saved = true;
  } catch (err) {
    if (err.name !== 'AbortError') toast('Could not share. Use Save video.');
  }
};
function closeReview() {
  if (saving) return;
  if (!take.saved && !confirm('Discard this video without saving?')) return;
  $('review').close();
  $('playback').removeAttribute('src');
  $('playback').load();
  URL.revokeObjectURL(take.url);
  take = null;
}
$('discardBtn').onclick = closeReview;
$('reviewEditBtn').onclick = () => {
  if (saving) return;
  if (!take.saved && !confirm('Edit without saving the original first? Tap Cancel to go back and save it.')) return;
  const { file } = take;
  take.saved = true;
  closeReview();
  // Leave the camera screen first, then open the editor.
  addEventListener('popstate', () => setTimeout(() => openEditor(file)), { once: true });
  history.back();
};
$('review').oncancel = (e) => { e.preventDefault(); closeReview(); };

/* ---------- remotes, rotation, app lifecycle ---------- */
document.addEventListener('keydown', (e) => {
  if ($('stage').hidden || $('settings').open || $('review').open) return;
  const actions = {
    ' ': () => setPlaying(!playing), Enter: () => setPlaying(!playing),
    ArrowUp: () => $('faster').click(), ArrowDown: () => $('slower').click(),
    PageUp: () => seek(offset - guideY()), PageDown: () => seek(offset + guideY()),
  };
  if (actions[e.key]) { e.preventDefault(); actions[e.key](); }
});

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if ($('stage').hidden) return;
    layout();
    seek(offset);
    // Reopen the camera so the picture matches the new orientation (not mid-recording).
    if (!recorder && cameraUpright !== innerHeight > innerWidth) startCamera();
  }, 250);
});
screen.orientation?.addEventListener?.('change', () => {
  if ($('stage').hidden) return;
  layout();
});

document.addEventListener('visibilitychange', () => {
  if ($('stage').hidden) return;
  if (document.hidden) { cancelCountdown(); stopRecording(); setPlaying(false); }
  else {
    keepAwake();
    if (!stream || stream.getTracks().some((t) => t.readyState === 'ended')) startCamera();
  }
});

/* ---------- toast & install ---------- */
let toastTimer;
function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
}

let installPrompt = null;
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
$('installBtn').hidden = installed || !!window.AndroidSaver;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });
window.addEventListener('appinstalled', () => { $('installBtn').hidden = true; });
$('installBtn').onclick = async () => {
  if (!installPrompt) return $('installHelp').showModal();
  installPrompt.prompt();
  installPrompt = null;
};

if ('serviceWorker' in navigator && !window.AndroidSaver) navigator.serviceWorker.register('sw.js').catch(() => {});
showScript();
