/* =====================================================================
   Código de barras Code 128 (subconjuntos B y C) sin dependencias.
   Devuelve los anchos de barras/espacios en módulos, empezando por barra.
   ===================================================================== */
const P = ("212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 "
  + "221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 "
  + "231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 "
  + "314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 "
  + "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 "
  + "114131 311141 411131 211412 211214 211232 2331112").split(" ");
const START_B = 104, START_C = 105, STOP = 106;

/** Valores de símbolo: Code C para solo dígitos (par, ≥4), Code B para lo demás (ASCII 32–126) */
export function code128Values(text) {
  const s = String(text ?? "");
  if (/^\d+$/.test(s) && s.length >= 4 && s.length % 2 === 0) {
    const v = [START_C]; for (let i = 0; i < s.length; i += 2) v.push(Number(s.slice(i, i + 2))); return v;
  }
  const v = [START_B];
  for (const ch of s) { const c = ch.charCodeAt(0); if (c < 32 || c > 126) throw new Error(`Carácter no válido para código de barras: «${ch}»`); v.push(c - 32); }
  return v;
}
/** Anchos en módulos (barra, espacio, barra…) incluyendo el dígito de control y el paro */
export function code128Widths(text) {
  const v = code128Values(text);
  const check = v.reduce((sum, val, i) => sum + val * (i === 0 ? 1 : i), 0) % 103;
  return [...v, check, STOP].flatMap((val) => P[val].split("").map(Number));
}
export const code128Modules = (text) => code128Widths(text).reduce((a, b) => a + b, 0);
