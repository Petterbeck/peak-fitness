// Spökåk: bildbehandling i bakgrundstråd.
// Tar emot bildpar (A = huvudåk, B = spökåk), räknar ut hur B:s kameravy
// ska vridas/skalas för att passa A:s (homografi via AKAZE-punkter + RANSAC)
// och lägger B:s åkare som ett genomskinligt "spöke" ovanpå A.
/* global cv */
let ready = null;
function loadCv(url) {
  if (!ready) ready = new Promise((resolve, reject) => {
    try { importScripts(url); } catch (e) { reject(e); return; }
    const c = self.cv;
    if (c instanceof Promise) c.then((m) => { self.cv = m; resolve(); }, reject);
    else if (c && c.Mat) resolve();
    else c.onRuntimeInitialized = () => resolve();
  });
  return ready;
}

const S = 0.5;          // skala för punktsökning (av bildbredden som skickas in)
let detector, matcher, clahe;
let H = null;           // senaste homografi B -> A (array med 9 tal)
let prevA = null, prevB = null;
let opts = { tint: true, strength: 0.85 };

function init(o) {
  opts = { ...opts, ...(o || {}) };
  if (detector) detector.delete();
  detector = new cv.AKAZE();
  detector.setThreshold(opts.akazeThr || 0.0001);
  if (!matcher) matcher = new cv.BFMatcher(cv.NORM_HAMMING, false);
  if (!clahe) clahe = new cv.CLAHE(2.0, new cv.Size(8, 8));
  reset();
}
function freeFeat(f) { if (f) { f.desc.delete(); } }
function reset() { H = null; freeFeat(prevA); freeFeat(prevB); prevA = prevB = null; }

function feats(rgba) {
  const g = new cv.Mat(), s = new cv.Mat();
  cv.cvtColor(rgba, g, cv.COLOR_RGBA2GRAY);
  cv.resize(g, s, new cv.Size(Math.round(g.cols * S), Math.round(g.rows * S)), 0, 0, cv.INTER_AREA);
  clahe.apply(s, s);
  const kp = new cv.KeyPointVector(), desc = new cv.Mat(), none = new cv.Mat();
  detector.detectAndCompute(s, none, kp, desc);
  const n = kp.size(), pts = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const p = kp.get(i).pt; pts[2 * i] = p.x / S; pts[2 * i + 1] = p.y / S; }
  kp.delete(); none.delete(); g.delete(); s.delete();
  return { pts, desc, n };
}

// Hitta homografi som för punkter i f1 till f2. Returnerar [H|null, inliers].
function match(f1, f2, minIn) {
  if (!f1 || !f2 || f1.n < 10 || f2.n < 10) return [null, 0];
  const mv = new cv.DMatchVectorVector();
  matcher.knnMatch(f1.desc, f2.desc, mv, 2);
  const src = [], dst = [];
  for (let i = 0; i < mv.size(); i++) {
    const m = mv.get(i);
    if (m.size() === 2) {
      const a = m.get(0), b = m.get(1);
      if (a.distance < 0.8 * b.distance) {
        src.push(f1.pts[2 * a.queryIdx], f1.pts[2 * a.queryIdx + 1]);
        dst.push(f2.pts[2 * a.trainIdx], f2.pts[2 * a.trainIdx + 1]);
      }
    }
    m.delete();
  }
  mv.delete();
  const k = src.length / 2;
  if (k < 10) return [null, 0];
  const sm = cv.matFromArray(k, 1, cv.CV_32FC2, src), dm = cv.matFromArray(k, 1, cv.CV_32FC2, dst), mask = new cv.Mat();
  const Hm = cv.findHomography(sm, dm, cv.RANSAC, 4.0, mask);
  let inl = 0;
  for (let i = 0; i < mask.rows; i++) inl += mask.data[i] ? 1 : 0;
  const out = (Hm.rows === 3 && inl >= minIn) ? norm(Array.from(Hm.data64F)) : null;
  sm.delete(); dm.delete(); mask.delete(); Hm.delete();
  return [out, inl];
}

function norm(h) { const z = h[8] || 1; return h.map((v) => v / z); }
function mul(a, b) {
  const r = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[3 * i + j] = a[3 * i] * b[j] + a[3 * i + 1] * b[3 + j] + a[3 * i + 2] * b[6 + j];
  return r;
}
function inv(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}
function mix(a, b, t) { return a.map((v, i) => v * (1 - t) + b[i] * t); }

function step(A, B) {
  const fa = feats(A), fb = feats(B);
  const [Hd, inl] = match(fb, fa, 20);
  let Hc = null;
  if (H && prevA && prevB) {
    const [Ha] = match(prevA, fa, 30);   // A(t-1) -> A(t)
    const [Hb] = match(prevB, fb, 30);   // B(t-1) -> B(t)
    const ib = Hb && inv(Hb);
    if (Ha && ib) Hc = norm(mul(mul(Ha, H), ib));
  }
  let how = 'hold';
  if (Hd && Hc) { H = mix(Hd, Hc, 0.5); how = 'direct'; }
  else if (Hd) { H = Hd; how = 'direct'; }
  else if (Hc) { H = Hc; how = 'chain'; }
  freeFeat(prevA); freeFeat(prevB); prevA = fa; prevB = fb;
  return { how, inl, na: fa.n, nb: fb.n };
}

function composite(A, B, out) {
  const w = A.cols, h = A.rows, n = w * h;
  const a = A.data;
  if (!H) { out.set(a); return; }
  const Hm = cv.matFromArray(3, 3, cv.CV_64F, H);
  const wb = new cv.Mat(), valid = new cv.Mat();
  cv.warpPerspective(B, wb, Hm, new cv.Size(w, h), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(0, 0, 0, 0));
  // B:s alfakanal (255 överallt) följer med i vridningen och blir "giltig yta".
  const k = cv.Mat.ones(9, 9, cv.CV_8U);
  const ch = new cv.MatVector(); cv.split(wb, ch); const al = ch.get(3);
  cv.erode(al, valid, k);
  al.delete(); ch.delete(); k.delete(); Hm.delete();
  const b = wb.data, v = valid.data;
  // Jämna ut ljusskillnad mellan åken (medel i giltig yta)
  let sa = 0, sb = 0, cnt = 0;
  for (let i = 0; i < n; i += 7) if (v[i]) { const p = 4 * i; sa += a[p] * 0.3 + a[p + 1] * 0.59 + a[p + 2] * 0.11; sb += b[p] * 0.3 + b[p + 1] * 0.59 + b[p + 2] * 0.11; cnt++; }
  const ratio = cnt > 100 && sb > 0 ? sa / sb : 1;
  // Spöke = där B är tydligt mörkare än A (en åkare mot snö)
  const m = new cv.Mat(h, w, cv.CV_32F), md = m.data32F;
  for (let i = 0; i < n; i++) {
    if (!v[i]) { md[i] = 0; continue; }
    const p = 4 * i;
    const d = (a[p] * 0.3 + a[p + 1] * 0.59 + a[p + 2] * 0.11) - (b[p] * 0.3 + b[p + 1] * 0.59 + b[p + 2] * 0.11) * ratio;
    md[i] = Math.min(1, Math.max(0, (d - 18) / 25));
  }
  const m2 = new cv.Mat(), k5 = cv.Mat.ones(5, 5, cv.CV_8U);
  cv.GaussianBlur(m, m, new cv.Size(5, 5), 0);
  cv.dilate(m, m2, k5);
  cv.GaussianBlur(m2, m2, new cv.Size(7, 7), 0);
  const mm = m2.data32F, st = opts.strength, tint = opts.tint;
  for (let i = 0; i < n; i++) {
    const p = 4 * i, t = mm[i] * st;
    if (t <= 0.004) { out[p] = a[p]; out[p + 1] = a[p + 1]; out[p + 2] = a[p + 2]; out[p + 3] = 255; continue; }
    let r = b[p] * ratio, g = b[p + 1] * ratio, bl = b[p + 2] * ratio;
    if (tint) { r = r * 0.55; g = g * 0.65; bl = Math.min(255, bl * 0.6 + 110); }
    out[p] = a[p] * (1 - t) + r * t; out[p + 1] = a[p + 1] * (1 - t) + g * t; out[p + 2] = a[p + 2] * (1 - t) + bl * t; out[p + 3] = 255;
  }
  m.delete(); m2.delete(); k5.delete(); wb.delete(); valid.delete();
}

// Synk: grova bildpar -> antal överensstämmande punkter (hur lika kameravyerna är)
const syncA = new Map(), syncB = new Map();

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'load') {
      await loadCv(msg.url);
      init(msg.opts);
      self.postMessage({ type: 'loaded' });
    } else if (msg.type === 'reset') {
      init(msg.opts);
      self.postMessage({ type: 'reset-ok', id: msg.id });
    } else if (msg.type === 'frame') {
      const A = cv.matFromImageData(msg.a), B = cv.matFromImageData(msg.b);
      const info = step(A, B);
      const out = new Uint8ClampedArray(A.cols * A.rows * 4);
      composite(A, B, out);
      A.delete(); B.delete();
      self.postMessage({ type: 'frame', id: msg.id, w: msg.a.width, h: msg.a.height, data: out, info }, [out.buffer]);
    } else if (msg.type === 'sync-feat') {
      const M = cv.matFromImageData(msg.img);
      const f = feats(M); M.delete();
      (msg.which === 'a' ? syncA : syncB).set(msg.key, f);
      self.postMessage({ type: 'sync-feat', id: msg.id });
    } else if (msg.type === 'sync-score') {
      // Testa förskjutningar; poäng = medel av (begränsade) inliers
      const res = [];
      for (const off of msg.offsets) {
        let sum = 0, cnt = 0;
        for (const [ta, fa] of syncA) {
          const key = Math.round((ta + off) / msg.stepB) * msg.stepB;
          const fb = syncB.get(+key.toFixed(3));
          if (!fb) continue;
          const [, inl] = match(fb, fa, 1);
          sum += Math.min(inl, 60); cnt++;
        }
        if (cnt >= Math.max(3, syncA.size * 0.5)) res.push({ off, score: sum / cnt, n: cnt });
      }
      self.postMessage({ type: 'sync-score', id: msg.id, res });
    } else if (msg.type === 'sync-clear') {
      for (const f of syncA.values()) freeFeat(f);
      for (const f of syncB.values()) freeFeat(f);
      syncA.clear(); syncB.clear();
      self.postMessage({ type: 'sync-clear', id: msg.id });
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: msg.id, message: String(err && err.message || err) });
  }
};
