/* =====================================================================
   Quality Control · límites de tolerancia (USL/LSL) y medidas de un Registro
   Separado de modules/inspections.js para que la ficha pública (pieza.html)
   genere el mismo PDF sin cargar el portal completo.
   ===================================================================== */
const round = (n) => Math.round(n * 1e6) / 1e6;   // evita residuos de punto flotante (25.4 - 0.05 = 25.35, no 25.349999999999998)

/** De la tolerancia capturada, calcula USL/LSL — "limits" los toma directos, el resto los deriva */
export function computeLimits(type, nominal, tolPlus, tolMinus, uslRaw, lslRaw) {
  const n = Number(nominal) || 0, tp = Number(tolPlus) || 0;
  const tm = tolMinus === "" || tolMinus == null ? tp : Number(tolMinus);   // bilateral: un solo campo "±" alimenta ambos lados
  if (type === "limits") return { usl: uslRaw === "" || uslRaw == null ? null : Number(uslRaw), lsl: lslRaw === "" || lslRaw == null ? null : Number(lslRaw) };
  if (type === "unilateral_pos") return { usl: round(n + tp), lsl: n };    // el nominal se vuelve el LSL
  if (type === "unilateral_neg") return { usl: n, lsl: round(n - tm) };   // el nominal se vuelve el USL
  return { usl: round(n + tp), lsl: round(n - tm) };   // bilateral
}

export const pieceCount = (r) => Math.max(1, Number(r.quantity) || 1);
export const measAt = (r, itemId, piece) => r.measurements?.[itemId]?.[piece] || {};
