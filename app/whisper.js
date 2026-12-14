/* Speech recognition in a background worker. The library and model are downloaded once, then cached.
   The audio never leaves the phone. Runs apart from the page, so it cannot reach the Android bridge. */
import { pipeline } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';

const RATE = 16000;
let loaded = null, loadedName = '';

async function load(name) {
  if (loadedName === name) return loaded;
  await loaded?.dispose?.();
  loadedName = '';
  const files = new Map();
  loaded = await pipeline('automatic-speech-recognition', `onnx-community/whisper-${name}_timestamped`, {
    device: 'wasm',
    dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' },
    progress_callback: (p) => {
      if (p.status !== 'progress' || !p.file.endsWith('.onnx')) return;
      files.set(p.file, [p.loaded, p.total]);
      const sum = [...files.values()].reduce((a, [l, t]) => [a[0] + l, a[1] + t], [0, 0]);
      self.postMessage({ type: 'download', done: sum[0], total: sum[1] });
    },
  });
  loadedName = name;
  return loaded;
}

/* windows: [[start, end], …] in seconds, each at most 30 s long. */
self.onmessage = async ({ data }) => {
  const { audio, windows, model, language } = data;
  try {
    const recognise = await load(model);
    const words = [];
    for (const [i, [from, to]] of windows.entries()) {
      self.postMessage({ type: 'listening', done: i, total: windows.length });
      const piece = audio.subarray(Math.floor(from * RATE), Math.ceil(to * RATE));
      const result = await recognise(piece, { language, task: 'transcribe', return_timestamps: 'word' });
      for (const chunk of result.chunks || []) {
        const text = chunk.text.trim();
        const [a, b] = chunk.timestamp;
        if (text) words.push({ text, start: from + a, end: Math.min(to, from + (b ?? a + 0.3)) });
      }
    }
    self.postMessage({ type: 'done', words });
  } catch (error) {
    loadedName = '';
    self.postMessage({ type: 'error', message: String(error?.message || error) });
  }
};
