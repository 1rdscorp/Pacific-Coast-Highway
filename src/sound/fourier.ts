/**
 * From waves to samples, in place: the inverse Fourier transform without its division by the length, which has to be a power of two. The other way round it does as well where only the strength of the waves
 * matters: what comes out for the wave k is then that for the wave -k.
 */
export function transform(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i >= j) continue;
    const [a, b] = [re[i]!, im[i]!];
    re[i] = re[j]!; im[i] = im[j]!;
    re[j] = a; im[j] = b;
  }
  for (let half = 1; half < n; half <<= 1) {
    const [stepRe, stepIm] = [Math.cos(Math.PI / half), Math.sin(Math.PI / half)];
    for (let from = 0; from < n; from += half * 2) {
      let [c, s] = [1, 0];
      for (let p = from; p < from + half; p++) {
        const q = p + half;
        const x = re[q]! * c - im[q]! * s;
        const y = re[q]! * s + im[q]! * c;
        re[q] = re[p]! - x; im[q] = im[p]! - y;
        re[p] = re[p]! + x; im[p] = im[p]! + y;
        const next = c * stepRe - s * stepIm;
        s = c * stepIm + s * stepRe;
        c = next;
      }
    }
  }
}
