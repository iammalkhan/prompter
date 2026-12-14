'use strict';
/* Built-in pictures and sounds. All are drawn or synthesised here, so they are free to use and work offline. */

const svg = (bg, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800" font-family="sans-serif" font-weight="800" text-anchor="middle"><rect width="800" height="800" rx="60" fill="${bg}"/>${body}</svg>`;
const coin = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#ffc933" stroke="#b8860b" stroke-width="${r / 10}"/><text x="${x}" y="${y + r * .36}" font-size="${r}" fill="#8a6200">₹</text>`;
const stack = (x, n) => Array.from({ length: n }, (_, i) => `<ellipse cx="${x}" cy="${650 - i * 46}" rx="90" ry="32" fill="#ffc933" stroke="#a87800" stroke-width="8"/>`).join('');
const bars = (hs, c) => hs.map((h, i) => `<rect x="${130 + i * 145}" y="${660 - h}" width="105" height="${h}" rx="12" fill="${c}"/>`).join('');
const arrow = (points, head, c) => `<polyline points="${points}" fill="none" stroke="${c}" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/><polygon points="${head}" fill="${c}"/>`;
const label = (t, y = 735, size = 80, c = '#fff') => `<text x="400" y="${y}" font-size="${size}" fill="${c}">${t}</text>`;

/* keys: words (Hindi and English) that make the picture a good suggestion. */
const PICTURES = [
  { id: 'coins', name: 'सिक्के', sound: 'coin', keys: 'पैसा पैसे रुपया रुपये सिक्के कमाई आमदनी money cash income rupee', art: svg('#123c4a', stack(220, 4) + stack(400, 7) + stack(580, 10) + coin(220, 250, 90)) },
  { id: 'up', name: 'तेज़ी', sound: 'success', keys: 'तेज़ी तेजी बढ़त बढ़ोतरी बढ़ा बढ़े उछाल रिकॉर्ड मुनाफ़ा मुनाफा फायदा फ़ायदा rise growth profit rally gain', art: svg('#0f3d2e', bars([120, 210, 300, 420], '#2fbf71') + arrow('120,430 300,330 440,370 650,150', '690,100 690,230 570,130', '#fff')) },
  { id: 'down', name: 'गिरावट', sound: 'fail', keys: 'गिरावट गिरा गिरे मंदी घाटा नुकसान नुक़सान लुढ़का क्रैश fall crash loss down recession', art: svg('#4a1518', bars([420, 300, 210, 120], '#ff5a52') + arrow('140,130 320,260 440,230 650,440', '700,500 560,470 690,360', '#fff')) },
  { id: 'bank', name: 'बैंक', sound: 'ding', keys: 'बैंक आरबीआई rbi bank रेपो लोन कर्ज़ कर्ज ब्याज emi loan', art: svg('#1d2b53', '<polygon points="400,110 120,280 680,280" fill="#fff"/>' + [170, 310, 450, 590].map((x) => `<rect x="${x - 10}" y="320" width="60" height="250" fill="#fff"/>`).join('') + '<rect x="120" y="590" width="560" height="50" fill="#fff"/>' + label('BANK')) },
  { id: 'percent', name: 'प्रतिशत', sound: 'pop', keys: 'प्रतिशत फ़ीसदी फीसदी टैक्स कर जीएसटी दर gst tax percent rate %', art: svg('#5b2a86', '<circle cx="400" cy="380" r="290" fill="#fff"/><text x="400" y="510" font-size="380" fill="#5b2a86">%</text>') },
  { id: 'gold', name: 'सोना', sound: 'sparkle', keys: 'सोना सोने चांदी चाँदी गोल्ड ज्वेलरी gold silver', art: svg('#2a2118', [[150, 480], [420, 480], [285, 330]].map(([x, y]) => `<polygon points="${x + 40},${y} ${x + 190},${y} ${x + 230},${y + 130} ${x},${y + 130}" fill="#f5c542" stroke="#9c7415" stroke-width="10"/>`).join('') + label('GOLD', 735, 90, '#f5c542')) },
  { id: 'oil', name: 'कच्चा तेल', sound: 'thud', keys: 'तेल पेट्रोल डीज़ल डीजल क्रूड गैस oil petrol diesel crude', art: svg('#3b2f2f', '<rect x="250" y="130" width="300" height="500" rx="40" fill="#e4572e"/><rect x="230" y="230" width="340" height="30" fill="#222"/><rect x="230" y="500" width="340" height="30" fill="#222"/><path d="M400 290 C340 380 330 410 330 430 a70 70 0 0 0 140 0 c0-20-10-50-70-140z" fill="#111"/>' + label('OIL')) },
  { id: 'house', name: 'घर / प्रॉपर्टी', sound: 'pop', keys: 'घर मकान फ्लैट फ़्लैट प्रॉपर्टी रियल एस्टेट बिल्डर home house property estate', art: svg('#1f6f8b', '<polygon points="400,120 110,390 690,390" fill="#e4572e"/><rect x="190" y="380" width="420" height="290" fill="#fff"/><rect x="350" y="500" width="100" height="170" fill="#1f6f8b"/><rect x="230" y="440" width="80" height="80" fill="#ffc933"/><rect x="490" y="440" width="80" height="80" fill="#ffc933"/>') },
  { id: 'factory', name: 'फ़ैक्ट्री / कंपनी', sound: 'thud', keys: 'कंपनी फैक्ट्री फ़ैक्ट्री उद्योग कारखाना उत्पादन निर्माण company factory industry', art: svg('#35424a', '<rect x="120" y="180" width="90" height="480" fill="#c94c4c"/><path d="M210 660V430l160 90V430l160 90V430l160 90v140z" fill="#fff"/>' + [270, 400, 530].map((x) => `<rect x="${x}" y="560" width="70" height="60" fill="#35424a"/>`).join('') + '<circle cx="200" cy="120" r="45" fill="#aab"/><circle cx="270" cy="90" r="55" fill="#99a"/>') },
  { id: 'world', name: 'दुनिया', sound: 'whoosh', keys: 'दुनिया विश्व अमेरिका चीन विदेश वैश्विक अंतरराष्ट्रीय world global america china import export', art: svg('#0b1f3a', '<circle cx="400" cy="400" r="280" fill="#2d7dd2"/><g fill="none" stroke="#fff" stroke-width="12"><ellipse cx="400" cy="400" rx="130" ry="280"/><ellipse cx="400" cy="400" rx="280" ry="110"/><path d="M400 120V680M120 400H680"/></g>') },
  { id: 'wallet', name: 'बटुआ / बचत', sound: 'cash', keys: 'बचत जेब बटुआ खर्च निवेश एसआईपी sip saving savings wallet invest investment', art: svg('#14532d', coin(500, 200, 100) + '<rect x="130" y="270" width="540" height="380" rx="50" fill="#a9744f"/><rect x="470" y="390" width="230" height="140" rx="30" fill="#7c4f31"/><circle cx="530" cy="460" r="30" fill="#ffc933"/>') },
  { id: 'cart', name: 'ख़रीदारी / महँगाई', sound: 'cash', keys: 'महंगाई महँगाई महंगा सस्ता खरीद ख़रीद बाज़ार बाजार दाम कीमत क़ीमत shopping price inflation market', art: svg('#b45309', '<path d="M110 180h90l80 330h330l70-240H240" fill="none" stroke="#fff" stroke-width="36" stroke-linejoin="round" stroke-linecap="round"/><circle cx="320" cy="610" r="45" fill="#fff"/><circle cx="580" cy="610" r="45" fill="#fff"/>' + label('₹', 440, 150)) },
  { id: 'news', name: 'ख़बर', sound: 'alert', keys: 'खबर ख़बर समाचार ब्रेकिंग बड़ी news breaking report रिपोर्ट', art: svg('#b91c1c', '<rect x="90" y="250" width="620" height="300" rx="20" fill="#fff"/><text x="400" y="385" font-size="100" fill="#b91c1c">BREAKING</text><text x="400" y="500" font-size="110" fill="#111">NEWS</text>') },
  { id: 'calendar', name: 'तारीख़', sound: 'tick', keys: 'तारीख महीना महीने साल तिमाही आज कल date month year quarter deadline', art: svg('#334155', '<rect x="150" y="160" width="500" height="480" rx="40" fill="#fff"/><rect x="150" y="160" width="500" height="130" rx="40" fill="#e4572e"/>' + [0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => `<rect x="${200 + c * 110}" y="${340 + r * 90}" width="70" height="55" rx="8" fill="#94a3b8"/>`).join('')).join('')) },
  { id: 'question', name: 'सवाल', sound: 'pop', keys: 'क्यों कैसे क्या सवाल आखिर आख़िर why how question ?', art: svg('#4338ca', '<text x="400" y="590" font-size="560" fill="#ffc933">?</text>') },
  { id: 'warning', name: 'सावधान', sound: 'alert', keys: 'खतरा ख़तरा संकट सावधान चेतावनी धोखा घोटाला दिवालिया risk crisis fraud scam warning', art: svg('#1f2937', '<polygon points="400,110 90,650 710,650" fill="#ffc933"/><text x="400" y="590" font-size="340" fill="#1f2937">!</text>') },
  { id: 'subscribe', name: 'सब्सक्राइब', sound: 'sparkle', keys: 'सब्सक्राइब चैनल लाइक शेयर फॉलो subscribe follow like share channel', art: svg('#111827', '<rect x="110" y="270" width="580" height="220" rx="110" fill="#e11d2e"/><text x="400" y="410" font-size="88" fill="#fff">SUBSCRIBE</text>') },
];

/* ---------- sounds, generated sample by sample ---------- */
const RATE = 44100;
const tone = (out, at, dur, freq, vol, decay = 6, shape = 'sine', slide = 0) => {
  const start = Math.floor(at * RATE), n = Math.floor(dur * RATE);
  let phase = 0;
  for (let i = 0; i < n && start + i < out.length; i++) {
    const t = i / RATE;
    phase += 2 * Math.PI * (freq + slide * t) / RATE;
    const wave = shape === 'soft' ? Math.sin(phase) + .3 * Math.sin(2 * phase) : Math.sin(phase);
    out[start + i] += wave * vol * Math.exp(-decay * t) * Math.min(1, i / 200, (n - i) / 400);
  }
};
const noise = (out, at, dur, vol, envelope, smooth = 0) => {
  const start = Math.floor(at * RATE), n = Math.floor(dur * RATE);
  let last = 0, seed = 7;
  for (let i = 0; i < n && start + i < out.length; i++) {
    seed = (seed * 16807) % 2147483647;
    last = last * smooth + (seed / 1073741823 - 1) * (1 - smooth);
    out[start + i] += last * vol * envelope(i / n);
  }
};

const SOUNDS = {
  coin: { name: 'सिक्कों की खनक', length: 1, make: (o) => [0, .09, .16, .27, .33].forEach((t, i) => [2350, 3150, 4700].forEach((f) => tone(o, t, .5, f + i * 90, .12, 14))) },
  cash: { name: 'कैश रजिस्टर', length: 1, make: (o) => { noise(o, 0, .08, .35, (p) => 1 - p); tone(o, .1, .8, 2100, .25, 5); tone(o, .1, .8, 2800, .18, 5); } },
  ding: { name: 'घंटी', length: 1.2, make: (o) => { tone(o, 0, 1.2, 1320, .35, 4); tone(o, 0, 1.2, 2640, .12, 6); } },
  pop: { name: 'पॉप', length: .25, make: (o) => tone(o, 0, .2, 300, .6, 18, 'sine', 3000) },
  whoosh: { name: 'वूश', length: .7, make: (o) => noise(o, 0, .7, 1.6, (p) => Math.sin(Math.PI * p) ** 3, .93) },
  success: { name: 'तेज़ी की धुन', length: 1, make: (o) => [523, 659, 784, 1047].forEach((f, i) => tone(o, i * .11, .5, f, .28, 6, 'soft')) },
  fail: { name: 'गिरावट की धुन', length: 1.1, make: (o) => [392, 330, 262].forEach((f, i) => tone(o, i * .2, .6, f, .3, 4, 'soft', -40)) },
  alert: { name: 'अलर्ट', length: .8, make: (o) => [0, .22, .44].forEach((t) => tone(o, t, .18, 880, .35, 3, 'soft')) },
  thud: { name: 'धमक', length: .7, make: (o) => { tone(o, 0, .7, 110, .8, 8, 'sine', -80); noise(o, 0, .1, .4, (p) => 1 - p, .8); } },
  sparkle: { name: 'चमक', length: 1, make: (o) => [1568, 1976, 2349, 3136, 3951].forEach((f, i) => tone(o, i * .07, .5, f, .14, 8)) },
  tick: { name: 'टिक-टिक', length: 1, make: (o) => [0, .25, .5, .75].forEach((t) => noise(o, t, .025, .6, (p) => 1 - p, .3)) },
};

/* Background tunes: 8-second loops. */
const loop = (bpm, chords, pattern, bass, drum) => (o) => {
  const beat = 60 / bpm;
  for (let b = 0; b * beat < 8 - .01; b++) {
    const chord = chords[Math.floor(b / 4) % chords.length];
    const at = b * beat;
    tone(o, at, beat * .9, chord[pattern[b % pattern.length]], .12, 4, 'soft');
    tone(o, at + beat / 2, beat * .45, chord[pattern[(b + 1) % pattern.length]] * 2, .05, 7);
    if (b % 2 === 0) tone(o, at, beat * 1.8, chord[0] / 2, bass, 1.5);
    if (drum) noise(o, at + beat / 2, .04, drum, (p) => 1 - p, .2);
  }
};
const C = [262, 330, 392], G = [196, 247, 294], Am = [220, 262, 330], F = [175, 220, 262], Dm = [147, 175, 220], E = [165, 208, 247];
const TUNES = {
  calm: { name: 'शांत धुन', length: 8, make: loop(60, [C, Am], [0, 1, 2, 1], .12, 0) },
  news: { name: 'न्यूज़ धुन', length: 8, make: loop(120, [Am, F, C, G], [0, 0, 2, 1], .18, .12) },
  happy: { name: 'जोश वाली धुन', length: 8, make: loop(120, [C, G, Am, F], [0, 1, 2, 1], .16, .18) },
  tense: { name: 'गंभीर धुन', length: 8, make: loop(90, [Am, Dm, E], [0, 2, 0, 1], .24, .07) },
};

const soundCache = new Map();
/* Returns an AudioBuffer for a built-in sound or tune. */
function builtinSound(ctx, id) {
  if (!soundCache.has(id)) {
    const def = SOUNDS[id] || TUNES[id];
    const buffer = ctx.createBuffer(1, Math.ceil(def.length * RATE), RATE);
    def.make(buffer.getChannelData(0));
    soundCache.set(id, buffer);
  }
  return soundCache.get(id);
}
const pictureURL = (p) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(p.art)}`;

/* ---------- suggestions from the script ---------- */
const plainWords = (text) => text.toLowerCase().normalize('NFC').replace(/़/g, '').split(/[\s,.!;:"'()\-–—।|]+/).filter(Boolean);
const matches = (words, keys) => {
  const wanted = plainWords(keys);
  return words.reduce((n, w) => n + (wanted.some((k) => w === k || (k.length > 3 && w.startsWith(k)) || ((k === '?' || k === '%') && w.includes(k))) ? 1 : 0), 0);
};
/* captions: [{start, text}]. Gives at most one picture per caption, each picture once, spaced apart. */
function suggestFor(captions) {
  const used = new Set();
  let last = -99;
  const out = [];
  for (const c of captions) {
    if (c.start - last < 3) continue;
    const words = plainWords(c.text);
    const best = PICTURES.map((p) => [matches(words, p.keys), p]).filter(([n, p]) => n && !used.has(p.id)).sort((a, b) => b[0] - a[0])[0];
    if (!best) continue;
    used.add(best[1].id);
    last = c.start;
    out.push({ at: c.start, picture: best[1], sound: best[1].sound, text: c.text });
  }
  return out;
}
function suggestTune(text) {
  const words = plainWords(text);
  const score = (id) => matches(words, PICTURES.find((p) => p.id === id).keys);
  if (score('down') + score('warning') > score('up')) return 'tense';
  if (score('up') > 0) return 'happy';
  return score('news') ? 'news' : 'calm';
}
