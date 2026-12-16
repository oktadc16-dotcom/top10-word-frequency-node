// Top-10 word frequency, least CPU in Node 22, standard library only.
// A 4 KiB sample picks the strategy by average word length:
//  - prose: one latin1 scan; words up to 10 letters pack base-32 into an
//    exact integer key (digits 1..26, value < 32^10 < 2^53, length
//    recoverable from magnitude) counted in an open-addressing hash
//    table over typed arrays, so no string is allocated per word.
//    Longer words fall back to a Map on the full word: words are always
//    compared in full, never by hash alone. The table rehashes past
//    70% load; counts are Uint32, exact past 65,535.
//  - average <= 3.5: words up to 3 letters count in a flat array indexed
//    by packed key, the rest in the same table.
//  - average >= 14: native replace/split/Map, scanning in C++.
// Bounded top-10 selection compares packed keys scaled by 32^(10-len),
// aligning the first letter to the top digit so numeric order equals
// lexicographic order (a prefix word gets trailing zero digits and
// sorts first). Only the final ten keys decode back to strings.
const { readFileSync, writeFileSync, readdirSync } = require('node:fs');
const P32 = [1, 32, 1024, 32768, 1048576, 33554432, 1073741824,
  34359738368, 1099511627776, 35184372088832, 1125899906842624];

function decode(k) { // normalized key -> word
  const d = new Array(10);
  for (let j = 9; j >= 0; j--) { d[j] = k % 32; k = Math.floor(k / 32); }
  let w = '';
  for (let j = 0; j < 10 && d[j]; j++) w += String.fromCharCode(96 + d[j]);
  return w;
}

function grow(cap, K, C, U) {
  const nc = cap * 2, M = nc - 1;
  const nK = new Float64Array(nc), nC = new Uint32Array(nc), nU = [];
  for (let u = 0; u < U.length; u++) {
    const op = U[u], ok = K[op];
    let p = (Math.imul(ok ^ (ok / 4294967296), 2654435761) >>> 8) & M;
    while (nK[p]) p = (p + 1) & M;
    nK[p] = ok; nC[p] = C[op]; nU.push(p);
  }
  return [nc, nK, nC, nU];
}

function finish(K, C, U, long) {
  const topK = [], topC = [];
  for (let u = 0; u < U.length; u++) {
    const p = U[u], cnt = C[p], m = topK.length;
    if (m === 10 && cnt < topC[9]) continue;
    const k = K[p];
    const len = k < 32 ? 1 : k < 1024 ? 2 : k < 32768 ? 3 : k < 1048576 ? 4
      : k < 33554432 ? 5 : k < 1073741824 ? 6 : k < 34359738368 ? 7
      : k < 1099511627776 ? 8 : k < 35184372088832 ? 9 : 10;
    const nk = k * P32[10 - len];
    if (m === 10 && cnt === topC[9] && nk > topK[9]) continue;
    let j = m < 10 ? m : 9;
    while (j > 0) {
      const pc = topC[j - 1];
      if (pc > cnt || (pc === cnt && topK[j - 1] < nk)) break;
      topK[j] = topK[j - 1]; topC[j] = pc; j--;
    }
    topK[j] = nk; topC[j] = cnt;
  }
  if (!long || !long.size) {
    let out = '';
    for (let j = 0; j < topK.length; j++) out += decode(topK[j]) + ' ' + topC[j] + '\n';
    return out;
  }
  const cand = topK.map((k, j) => [decode(k), topC[j]]);
  long.forEach((cnt, w) => cand.push([w, cnt]));
  cand.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  let out = '';
  for (let j = 0; j < Math.min(10, cand.length); j++) out += cand[j][0] + ' ' + cand[j][1] + '\n';
  return out;
}

function packed(text, cap, direct3) {
  let M = cap - 1, limit = (cap * 0.7) | 0;
  let K = new Float64Array(cap), C = new Uint32Array(cap), U = [];
  const direct = direct3 ? new Uint32Array(32768) : null;
  const touched = direct3 ? [] : null;
  let long = null;
  const n = text.length;
  let i = 0;
  while (i < n) {
    let c = text.charCodeAt(i);
    if (c < 97 || c > 122) { i++; continue; }
    const s = i;
    let h = 0;
    while (i < n) {
      c = text.charCodeAt(i);
      if (c < 97 || c > 122) break;
      h = h * 32 + (c - 96); i++;
    }
    const len = i - s;
    if (direct3 && len <= 3) {
      if (!direct[h]) touched.push(h);
      direct[h]++;
    } else if (len <= 10) {
      let p = (Math.imul(h ^ (h / 4294967296), 2654435761) >>> 8) & M;
      for (;;) {
        const k = K[p];
        if (!k) {
          K[p] = h; C[p] = 1; U.push(p);
          if (U.length >= limit) {
            const g = grow(cap, K, C, U);
            cap = g[0]; K = g[1]; C = g[2]; U = g[3];
            M = cap - 1; limit = (cap * 0.7) | 0;
          }
          break;
        }
        if (k === h) { C[p]++; break; }
        p = (p + 1) & M;
      }
    } else {
      if (!long) long = new Map();
      const w = text.slice(s, i), v = long.get(w);
      long.set(w, v === undefined ? 1 : v + 1);
    }
  }
  if (direct3) { // fold flat-array counts into the table for selection
    for (let u = 0; u < touched.length; u++) {
      const h = touched[u];
      let p = (Math.imul(h ^ (h / 4294967296), 2654435761) >>> 8) & M;
      while (K[p]) p = (p + 1) & M;
      K[p] = h; C[p] = direct[h]; U.push(p);
      if (U.length >= limit) {
        const g = grow(cap, K, C, U);
        cap = g[0]; K = g[1]; C = g[2]; U = g[3];
        M = cap - 1; limit = (cap * 0.7) | 0;
      }
    }
  }
  return finish(K, C, U, long);
}

function longNative(text) {
  const parts = text.replace(/[\t\r\n]+/g, ' ').split(' ');
  const counts = new Map();
  for (let i = 0; i < parts.length; i++) {
    const w = parts[i];
    if (!w) continue;
    const v = counts.get(w);
    counts.set(w, v === undefined ? 1 : v + 1);
  }
  const topW = [], topC = [];
  counts.forEach((cnt, w) => {
    const m = topW.length;
    if (m === 10 && (cnt < topC[9] || (cnt === topC[9] && w > topW[9]))) return;
    let j = m < 10 ? m : 9;
    while (j > 0) {
      const pc = topC[j - 1];
      if (pc > cnt || (pc === cnt && topW[j - 1] < w)) break;
      topW[j] = topW[j - 1]; topC[j] = pc; j--;
    }
    topW[j] = w; topC[j] = cnt;
  });
  let out = '';
  for (let j = 0; j < topW.length; j++) out += topW[j] + ' ' + topC[j] + '\n';
  return out;
}

function solve(text) {
  const n = text.length, m = Math.min(n, 4096);
  let letters = 0, words = 0, inWord = false;
  for (let i = 0; i < m; i++) {
    const c = text.charCodeAt(i);
    if (c >= 97 && c <= 122) { letters++; if (!inWord) { words++; inWord = true; } }
    else inWord = false;
  }
  const avg = words ? letters / words : 0;
  if (avg >= 14) return longNative(text);
  if (avg <= 3.5 && n > 65536) return packed(text, 32768, true);
  // Smaller inputs can still hold ~90k distinct words; give those the
  // larger table so it never grows, keep it cache-hot for bigger prose.
  return packed(text, n / (avg + 1) < 140000 ? 131072 : 65536, false);
}

let files = null;
try { files = readdirSync('/input').filter((f) => f.endsWith('.in')); } catch { files = null; }
if (files && files.length) {
  for (const f of files)
    writeFileSync('/output/' + f.slice(0, -3) + '.out', solve(readFileSync('/input/' + f, 'latin1')));
} else {
  process.stdout.write(solve(readFileSync(0, 'latin1')));
}
