// Minimal miniSEED v2 decoder (Steim1, Steim2, int16/int32/float32) for browser use.
// Needed because the legacy IRIS ascii timeseries service was retired; EarthScope
// only serves FDSN dataselect (miniSEED).

function signExtend(val, bits) {
  const shift = 32 - bits;
  return (val << shift) >> shift;
}

function decodeSteim(view, offset, length, encoding, little) {
  const out = new Array();
  const frames = Math.floor(length / 64);
  let prev = 0;
  let first = true;
  for (let f = 0; f < frames; f++) {
    const base = offset + f * 64;
    const w0 = view.getUint32(base, little);
    for (let w = (f === 0 ? 3 : 1); w < 16; w++) {
      const nib = (w0 >>> (30 - 2 * w)) & 3;
      const word = view.getUint32(base + w * 4, little);
      let diffs = new Array();
      if (encoding === 10) {
        if (nib === 1) for (let i = 0; i < 4; i++) diffs.push(signExtend((word >>> (24 - 8 * i)) & 0xff, 8));
        else if (nib === 2) for (let i = 0; i < 2; i++) diffs.push(signExtend((word >>> (16 - 16 * i)) & 0xffff, 16));
        else if (nib === 3) diffs.push(word | 0);
      } else if (nib === 1) {
        for (let i = 0; i < 4; i++) diffs.push(signExtend((word >>> (24 - 8 * i)) & 0xff, 8));
      } else if (nib === 2 || nib === 3) {
        const dnib = word >>> 30;
        const body = word & 0x3fffffff;
        const spec = nib === 2
          ? { 1: [1, 30], 2: [2, 15], 3: [3, 10] }[dnib]
          : { 0: [5, 6], 1: [6, 5], 2: [7, 4] }[dnib];
        if (spec) {
          const [n, bits] = spec;
          for (let i = 0; i < n; i++) diffs.push(signExtend((body >>> (bits * (n - 1 - i))) & ((1 << bits) - 1), bits));
        }
      }
      for (const d of diffs) {
        if (first) { prev = view.getInt32(base + 4 * (f === 0 ? 1 : 0), little); first = false; if (f === 0) { out.push(prev); continue; } }
        prev += d;
        out.push(prev);
      }
    }
  }
  return out;
}

export function decodeMiniSeed(buffer) {
  const view = new DataView(buffer);
  const samples = new Array();
  let pos = 0;
  let sampleRate = 0;
  while (pos + 48 <= buffer.byteLength) {
    // Header: bytes 0-5 are an ASCII sequence number, byte 6 is a quality flag (D/R/Q/M).
    if (!'DRQM'.includes(String.fromCharCode(view.getUint8(pos + 6)))) break;
    let little = false;
    let year = view.getUint16(pos + 20, false);
    if (year < 1900 || year > 2200) { little = true; year = view.getUint16(pos + 20, true); }
    const nSamp = view.getUint16(pos + 30, little);
    const fact = view.getInt16(pos + 32, little);
    const mult = view.getInt16(pos + 34, little);
    if (fact > 0 && mult > 0) sampleRate = fact * mult;
    else if (fact > 0 && mult < 0) sampleRate = -fact / mult;
    else if (fact < 0 && mult > 0) sampleRate = -mult / fact;
    const dataOff = view.getUint16(pos + 44, little);
    const blkOff = view.getUint16(pos + 46, little);

    let encoding = 11, recLen = 512, wordLittle = little;
    for (let b = blkOff, guard = 0; b > 0 && guard < 8; guard++) {
      const type = view.getUint16(pos + b, little);
      if (type === 1000) {
        encoding = view.getUint8(pos + b + 4);
        wordLittle = view.getUint8(pos + b + 5) === 0;
        recLen = 2 ** view.getUint8(pos + b + 6);
        break;
      }
      b = view.getUint16(pos + b + 2, little);
    }

    const end = Math.min(pos + recLen, buffer.byteLength);
    if (encoding === 10 || encoding === 11) {
      samples.push(...decodeSteim(view, pos + dataOff, end - pos - dataOff, encoding, wordLittle).slice(0, nSamp));
    } else if (encoding === 3) {
      for (let i = 0; i < nSamp; i++) samples.push(view.getInt32(pos + dataOff + 4 * i, wordLittle));
    } else if (encoding === 1) {
      for (let i = 0; i < nSamp; i++) samples.push(view.getInt16(pos + dataOff + 2 * i, wordLittle));
    } else if (encoding === 4) {
      for (let i = 0; i < nSamp; i++) samples.push(view.getFloat32(pos + dataOff + 4 * i, wordLittle));
    }
    pos += recLen;
  }
  return { samples, sampleRate };
}
