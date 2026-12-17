/* =====================================================================
   Panel de configuración de etiquetas del Kiosko (engrane ⚙)
   Pestañas: Etiqueta (diseñador visual) · Impresora · Ficha del QR · Seguridad
   Se protege con un PIN para que nadie en piso cambie la impresora o el diseño.
   ===================================================================== */
import { FIELDS, PRESETS, SAMPLE, renderLabel, newElement, defaultElements, saveSettings, pickPrinter, printLabel, support, qrContent, DEFAULT_SERVICES } from "./label.js";
import { PIECE_FIELDS } from "./link.js";

export const PREVIEW_PAGE = "pieza.html";   // ficha pública de prueba (relativa al Kiosko)
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const r1 = (n) => Math.round(n * 10) / 10;

const CSS = `
.lb-ov{position:fixed;inset:0;z-index:50;background:rgba(15,27,45,.45);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);display:grid;place-items:center;padding:14px;animation:lbF .2s}
@keyframes lbF{from{opacity:0}}@keyframes lbS{from{opacity:0;transform:scale(.97)}}
.lb{width:min(1080px,100%);max-height:calc(100dvh - 28px);display:flex;flex-direction:column;background:var(--surface,#fff);color:var(--ink,#0F1B2D);border-radius:26px;box-shadow:0 24px 60px rgba(15,27,45,.3);overflow:hidden;animation:lbS .22s cubic-bezier(.2,.9,.3,1)}
.lb-h{display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid var(--line-soft,#DDE6EE)}.lb-h h2{margin:0;font-size:19px;flex:1}
.lb-tabs{display:flex;gap:4px;padding:10px 16px 0;flex-wrap:wrap}.lb-tab{border:0;border-radius:99px;padding:9px 16px;background:transparent;color:var(--text-2,#52647A);font:600 14px inherit;font-family:inherit;cursor:pointer}
.lb-tab.on{background:#0F1B2D;color:#fff}.lb-b{padding:16px 20px;overflow:auto;flex:1}
.lb-f{display:flex;justify-content:flex-end;gap:8px;padding:12px 20px;border-top:1px solid var(--line-soft,#DDE6EE)}
.lb-btn{min-height:44px;padding:0 18px;border:0;border-radius:14px;background:var(--surface-2,#F4F8FB);color:var(--ink,#0F1B2D);font:700 14px inherit;font-family:inherit;cursor:pointer}
.lb-btn.pri{background:#0F1B2D;color:#fff}.lb-btn.sm{min-height:36px;padding:0 12px;font-size:13px;border-radius:12px}.lb-btn.danger{background:#FCE6E6;color:#C42525}
.lb-grid{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(280px,1fr);gap:18px;align-items:start}
.lb-stage-wrap{background:repeating-conic-gradient(var(--surface-2,#F4F8FB) 0 25%,var(--surface,#fff) 0 50%) 0 0/16px 16px;border-radius:18px;padding:22px;display:grid;place-items:center;min-height:300px;overflow:auto}
.lb-stage{position:relative;box-shadow:0 6px 24px rgba(15,27,45,.18);background:#fff;border-radius:4px;touch-action:none}
.lb-stage canvas{position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated;border-radius:4px}
.lb-el{position:absolute;outline:1px dashed rgba(12,192,223,.0);cursor:move;border-radius:2px}.lb-el:hover{outline-color:rgba(12,192,223,.6)}
.lb-el.sel{outline:2px solid #0CC0DF;background:rgba(12,192,223,.06)}.lb-el .rz{position:absolute;right:-7px;bottom:-7px;width:14px;height:14px;border-radius:50%;background:#0CC0DF;border:2px solid #fff;cursor:nwse-resize;display:none}.lb-el.sel .rz{display:block}
.lb-tools{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0 0}.lb-warn{margin:10px 0 0;padding:10px 12px;border-radius:12px;background:#FBF0D6;color:#8A5A00;font-size:13px}
.lb-p{display:grid;gap:10px}.lb-p h3{margin:0;font-size:14px}.lb-row{display:grid;grid-template-columns:1fr 1fr;gap:8px}.lb-row4{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.lb-p label,.lb-fld{display:grid;gap:4px;font-size:12.5px;font-weight:600;color:var(--text-2,#52647A)}
.lb-p input,.lb-p select,.lb-fld input,.lb-fld select{min-height:40px;border:2px solid transparent;border-radius:12px;background:var(--surface-2,#F4F8FB);color:var(--ink,#0F1B2D);padding:0 10px;font:500 14px inherit;font-family:inherit;width:100%}
.lb-p input:focus,.lb-p select:focus,.lb-fld input:focus{outline:none;border-color:#0CC0DF}
.lb-chips{display:flex;flex-wrap:wrap;gap:6px}.lb-chip{border:2px solid transparent;border-radius:99px;padding:6px 12px;background:var(--surface-2,#F4F8FB);color:var(--ink,#0F1B2D);font:600 13px inherit;font-family:inherit;cursor:pointer}.lb-chip.on{border-color:#0CC0DF;background:rgba(12,192,223,.13)}
.lb-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}.lb-card{border:2px solid transparent;border-radius:16px;padding:14px;background:var(--surface-2,#F4F8FB);text-align:left;cursor:pointer;font-family:inherit;color:var(--ink,#0F1B2D)}
.lb-card.on{border-color:#0CC0DF;background:rgba(12,192,223,.1)}.lb-card b{display:block;font-size:14.5px}.lb-card span{display:block;font-size:12.5px;color:var(--text-2,#52647A);margin-top:3px;line-height:1.35}.lb-card em{font-style:normal;font-size:11px;font-weight:700;color:#C98400}
.lb-note{font-size:13px;color:var(--text-2,#52647A);background:var(--surface-2,#F4F8FB);border-radius:12px;padding:10px 12px;line-height:1.45}
.lb-sw{display:flex;align-items:center;gap:10px;font-size:14px}.lb-sw input{width:20px;height:20px;accent-color:#0CC0DF}
.lb-status{font-size:13px;font-weight:600}.lb-status.ok{color:#0F6E52}.lb-status.bad{color:#C42525}
.lb-pin{width:min(360px,100%);background:var(--surface,#fff);border-radius:24px;padding:24px;text-align:center;animation:lbS .2s}.lb-pin input{width:100%;min-height:56px;text-align:center;font-size:28px;letter-spacing:.4em;border:2px solid transparent;border-radius:14px;background:var(--surface-2,#F4F8FB);margin:14px 0}
.lb-pin input:focus{outline:none;border-color:#0CC0DF}
@media (max-width:820px){.lb-grid{grid-template-columns:1fr}.lb{border-radius:22px}}`;
const injectCss = () => { if (!document.getElementById("lb-css")) { const st = document.createElement("style"); st.id = "lb-css"; st.textContent = CSS; document.head.appendChild(st); } };

/** Pide el PIN; resuelve true si es correcto */
export function askPin(settings) {
  injectCss();
  return new Promise((resolve) => {
    const ov = document.createElement("div"); ov.className = "lb-ov";
    ov.innerHTML = `<form class="lb-pin"><h2 style="margin:0 0 4px">Configuración del Kiosko</h2><p style="margin:0;color:var(--text-2,#52647A);font-size:14px">Escribe el PIN de Calidad.</p><input type="password" inputmode="numeric" autocomplete="off" maxlength="8" aria-label="PIN"><div class="lb-status bad" style="min-height:18px"></div><div style="display:flex;gap:8px"><button type="button" class="lb-btn" style="flex:1">Cancelar</button><button class="lb-btn pri" style="flex:1">Entrar</button></div></form>`;
    document.body.appendChild(ov);
    const inp = ov.querySelector("input"), done = (v) => { ov.remove(); resolve(v); };
    setTimeout(() => inp.focus(), 50);
    ov.querySelector("button[type=button]").onclick = () => done(false);
    ov.querySelector("form").onsubmit = (e) => { e.preventDefault(); if (inp.value === String(settings.pin || "")) done(true); else { ov.querySelector(".lb-status").textContent = "PIN incorrecto"; inp.value = ""; inp.focus(); } };
  });
}

/** Abre el panel. onSaved(settings) se llama al guardar. */
export function openLabelSettings(current, onSaved) {
  injectCss();
  const s = clone(current); let tab = "label", sel = s.elements[0]?.id || null, status = "";
  const ov = document.createElement("div"); ov.className = "lb-ov";
  ov.innerHTML = `<div class="lb" role="dialog" aria-label="Configuración de etiquetas"><div class="lb-h"><span style="font-size:22px">⚙</span><h2>Etiquetas e impresora</h2><button class="lb-btn sm" data-x>Cerrar</button></div>
    <div class="lb-tabs">${[["label", "Etiqueta"], ["printer", "Impresora"], ["qr", "Ficha del QR"], ["svc", "Servicios"], ["sec", "Seguridad"]].map(([k, l]) => `<button class="lb-tab" data-tab="${k}">${l}</button>`).join("")}</div>
    <div class="lb-b"></div><div class="lb-f"><button class="lb-btn" data-x>Cancelar</button><button class="lb-btn pri" data-save>Guardar</button></div></div>`;
  document.body.appendChild(ov);
  const body = ov.querySelector(".lb-b"), close = () => ov.remove();
  ov.querySelectorAll("[data-x]").forEach((b) => (b.onclick = close));
  ov.querySelector("[data-save]").onclick = () => { saveSettings(s); onSaved?.(s); close(); };
  ov.querySelector(".lb-tabs").onclick = (e) => { const b = e.target.closest("[data-tab]"); if (b) { tab = b.dataset.tab; paint(); } };

  /* -------------------- Pestaña: Etiqueta (diseñador) -------------------- */
  const scale = () => Math.min(560 / s.size.w, 380 / s.size.h, 16);
  const selected = () => s.elements.find((x) => x.id === sel);
  function paintLabel() {
    const S = scale(), el = selected();
    body.innerHTML = `<div class="lb-grid"><div>
      <div class="lb-stage-wrap"><div class="lb-stage" style="width:${s.size.w * S}px;height:${s.size.h * S}px"><canvas></canvas>${s.elements.map((x) => `<div class="lb-el ${x.id === sel ? "sel" : ""}" data-id="${x.id}" style="left:${x.x * S}px;top:${x.y * S}px;width:${Math.max(x.w, .5) * S}px;height:${Math.max(x.h, .3) * S}px"><i class="rz" data-rz></i></div>`).join("")}</div></div>
      <div class="lb-tools"><b style="font-size:13px;align-self:center;margin-right:4px">Agregar:</b>${[["qr", "▦ QR"], ["barcode", "▮▯▮ Código de barras"], ["field", "Campo"], ["text", "Texto libre"], ["line", "Línea"], ["box", "Marco"]].map(([t, l]) => `<button class="lb-btn sm" data-add="${t}">${l}</button>`).join("")}</div>
      <div id="lb-warn"></div>
      <p class="lb-note" style="margin-top:10px">Arrastra los elementos para moverlos y el punto azul para cambiar su tamaño. Flechas del teclado: mover 0.2 mm (con Shift, 1 mm). El QR de la vista previa es de ejemplo: al imprimir lleva los datos reales de la solicitud.</p></div>
      <div class="lb-p">
        <h3>Tamaño de la etiqueta</h3>
        <div class="lb-chips">${PRESETS.map(([w, h]) => `<button class="lb-chip ${s.size.w === w && s.size.h === h ? "on" : ""}" data-preset="${w}x${h}">${w} × ${h} mm</button>`).join("")}</div>
        <div class="lb-row4"><label>Ancho mm<input type="number" step="1" min="15" max="120" data-size="w" value="${s.size.w}"></label><label>Alto mm<input type="number" step="1" min="10" max="150" data-size="h" value="${s.size.h}"></label>
          <label>Resolución<select data-size="dpi"><option value="203" ${s.size.dpi == 203 ? "selected" : ""}>203 dpi</option><option value="300" ${s.size.dpi == 300 ? "selected" : ""}>300 dpi</option></select></label><label>Separación mm<input type="number" step="0.5" min="0" max="10" data-size="gap" value="${s.size.gap ?? 2}"></label></div>
        ${el ? propsHTML(el) : `<p class="lb-note">Toca un elemento de la etiqueta para editarlo.</p>`}
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px"><button class="lb-btn sm" data-reset>Restablecer diseño</button><button class="lb-btn sm" data-test>🖨 Imprimir prueba</button></div>
        <div class="lb-status" id="lb-st">${esc(status)}</div>
      </div></div>`;
    drawCanvas();
    wireStage(S);
  }
  function propsHTML(el) {
    const fieldSel = (cur, allowCustom) => `<select data-p="field">${Object.entries(FIELDS).filter(([k]) => allowCustom || k !== "custom").map(([k, l]) => `<option value="${k}" ${cur === k ? "selected" : ""}>${l}</option>`).join("")}</select>`;
    const kind = { qr: "Código QR", barcode: "Código de barras", line: "Línea", box: "Marco", field: el.field === "custom" ? "Texto libre" : "Campo" }[el.type];
    return `<h3 style="margin-top:6px">${kind}</h3>
      ${el.type === "field" ? `<label>Dato${fieldSel(el.field, true)}</label>${el.field === "custom" ? `<label>Texto<input data-p="text" value="${esc(el.text || "")}"></label>` : `<label>Texto antes del dato (opcional)<input data-p="prefix" value="${esc(el.prefix || "")}" placeholder="Ej. Lote "></label>`}
        <div class="lb-row"><label>Tamaño de letra (pt)<input type="number" step="0.5" min="4" max="48" data-p="size" value="${el.size || 8}"></label><label>Alineación<select data-p="align">${[["left", "Izquierda"], ["center", "Centro"], ["right", "Derecha"]].map(([v, l]) => `<option value="${v}" ${el.align === v ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
        <label class="lb-sw"><input type="checkbox" data-p="bold" ${el.bold ? "checked" : ""}> Negritas</label>` : ""}
      ${el.type === "barcode" ? `<label>Dato del código${fieldSel(el.field, true)}</label>${el.field === "custom" ? `<label>Texto<input data-p="text" value="${esc(el.text || "")}"></label>` : ""}<label class="lb-sw"><input type="checkbox" data-p="showText" ${el.showText ? "checked" : ""}> Mostrar el texto debajo</label>` : ""}
      ${el.type === "qr" ? `<p class="lb-note">Al escanearlo, cualquier persona ve la ficha de la pieza (sin entrar al portal). Los datos que lleva se eligen en la pestaña «Ficha del QR».</p>` : ""}
      <div class="lb-row4"><label>X mm<input type="number" step="0.1" data-p="x" value="${r1(el.x)}"></label><label>Y mm<input type="number" step="0.1" data-p="y" value="${r1(el.y)}"></label><label>Ancho<input type="number" step="0.1" min="0.3" data-p="w" value="${r1(el.w)}"></label><label>Alto<input type="number" step="0.1" min="0.2" data-p="h" value="${r1(el.h)}"></label></div>
      <div style="display:flex;gap:8px"><button class="lb-btn sm" data-dup>Duplicar</button><button class="lb-btn sm danger" data-del>Eliminar</button></div>`;
  }
  function drawCanvas() {
    const stage = body.querySelector(".lb-stage"); if (!stage) return;
    const { canvas, warnings } = renderLabel(s, SAMPLE), cv = stage.querySelector("canvas");
    cv.width = canvas.width; cv.height = canvas.height; cv.getContext("2d").drawImage(canvas, 0, 0);
    body.querySelector("#lb-warn").innerHTML = warnings.map((w) => `<div class="lb-warn">⚠ ${esc(w)}</div>`).join("");
  }
  function wireStage(S) {
    const stage = body.querySelector(".lb-stage"), snap = (v) => Math.round(v * 5) / 5;
    stage.addEventListener("pointerdown", (e) => {
      const box = e.target.closest(".lb-el"); if (!box) return;
      const el = s.elements.find((x) => x.id === box.dataset.id), resize = !!e.target.closest("[data-rz]");
      sel = el.id; stage.querySelectorAll(".lb-el").forEach((b) => b.classList.toggle("sel", b === box));   // se elige y se arrastra en el mismo gesto
      e.preventDefault();
      const sx = e.clientX, sy = e.clientY, o = { ...el }; box.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const dx = (ev.clientX - sx) / S, dy = (ev.clientY - sy) / S;
        if (resize) { el.w = Math.max(0.5, snap(o.w + dx)); el.h = el.type === "qr" ? el.w : Math.max(0.3, snap(o.h + dy)); }
        else { el.x = Math.min(Math.max(snap(o.x + dx), -el.w + 1), s.size.w - 1); el.y = Math.min(Math.max(snap(o.y + dy), -el.h + 1), s.size.h - 1); }
        Object.assign(box.style, { left: el.x * S + "px", top: el.y * S + "px", width: el.w * S + "px", height: el.h * S + "px" });
      };
      const up = () => { box.removeEventListener("pointermove", move); box.removeEventListener("pointerup", up); paintLabel(); };
      box.addEventListener("pointermove", move); box.addEventListener("pointerup", up);
    });
  }
  body.addEventListener("click", (e) => {
    if (tab !== "label") return;
    const t = e.target;
    if (t.closest("[data-add]")) { const el = newElement(t.closest("[data-add]").dataset.add, s); s.elements.push(el); sel = el.id; paintLabel(); }
    else if (t.closest("[data-preset]")) { const [w, h] = t.closest("[data-preset]").dataset.preset.split("x").map(Number); resizeLabel(w, h); }
    else if (t.closest("[data-del]")) { s.elements = s.elements.filter((x) => x.id !== sel); sel = s.elements[0]?.id || null; paintLabel(); }
    else if (t.closest("[data-dup]")) { const el = { ...clone(selected()), id: "e" + Date.now().toString(36) }; el.x += 1; el.y += 1; s.elements.push(el); sel = el.id; paintLabel(); }
    else if (t.closest("[data-reset]")) { if (confirm("¿Volver al diseño original de 40 × 30 mm?")) { s.size = { ...s.size, w: 40, h: 30 }; s.elements = defaultElements(); sel = s.elements[0].id; paintLabel(); } }
    else if (t.closest("[data-test]")) testPrint();
  });
  /** Al cambiar de tamaño, los elementos se reacomodan en proporción */
  function resizeLabel(w, h) {
    const fx = w / s.size.w, fy = h / s.size.h;
    s.elements.forEach((el) => { el.x = r1(el.x * fx); el.w = r1(el.w * fx); el.y = r1(el.y * fy); if (el.type === "qr") el.h = el.w = r1(Math.min(el.w, el.h * fy)); else el.h = r1(el.h * fy); });
    s.size.w = w; s.size.h = h; paintLabel();
  }
  body.addEventListener("change", (e) => {
    const t = e.target;
    if (tab === "label" && t.dataset.size) { const v = Number(t.value); if (!v && t.dataset.size !== "gap") return; if (t.dataset.size === "w" || t.dataset.size === "h") resizeLabel(t.dataset.size === "w" ? v : s.size.w, t.dataset.size === "h" ? v : s.size.h); else { s.size[t.dataset.size] = v; paintLabel(); } return; }
    if (tab === "label" && t.dataset.p) {
      const el = selected(), k = t.dataset.p; if (!el) return;
      el[k] = t.type === "checkbox" ? t.checked : ["size", "x", "y", "w", "h"].includes(k) ? Number(t.value) : t.value;
      if (el.type === "qr" && (k === "w" || k === "h")) el.w = el.h = Number(t.value);
      paintLabel();
    }
    if (tab === "printer" && t.dataset.pr) { const k = t.dataset.pr; s.printer[k] = t.type === "checkbox" ? t.checked : ["density", "copies", "baud"].includes(k) ? Number(t.value) : t.value; paint(); }
    if (tab === "qr") { if (t.dataset.url) s.publicUrl = t.value.trim(); if (t.dataset.pf) s.pieceFields = [...body.querySelectorAll("[data-pf]:checked")].map((x) => x.dataset.pf); paint(); }
    if (tab === "sec" && t.dataset.pin != null) { const v = t.value.trim(); if (/^\d{4,8}$/.test(v)) { s.pin = v; status = "PIN actualizado (se guarda al pulsar Guardar)."; } else status = "El PIN debe tener de 4 a 8 números."; paint(); }
  });
  const onKey = (e) => {
    if (!ov.isConnected) { document.removeEventListener("keydown", onKey); return; }
    if (e.key === "Escape") { close(); return; }
    if (tab !== "label" || !selected() || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    const st = e.shiftKey ? 1 : 0.2, el = selected(), m = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
    if (m) { e.preventDefault(); el.x = r1(el.x + m[0]); el.y = r1(el.y + m[1]); paintLabel(); }
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); body.querySelector("[data-del]")?.click(); }
  };
  document.addEventListener("keydown", onKey);

  async function testPrint() {
    status = "Imprimiendo prueba…"; const st = body.querySelector("#lb-st"); if (st) { st.textContent = status; st.className = "lb-status"; }
    try { const { warnings } = await printLabel(s, { ...SAMPLE, created_at: new Date().toISOString() }); status = "✓ Etiqueta de prueba enviada" + (warnings.length ? " (revisa los avisos)" : ""); }
    catch (err) { status = "✕ " + err.message; }
    paint();
  }

  /* -------------------- Pestaña: Impresora -------------------- */
  function paintPrinter() {
    const p = s.printer, sup = support();
    const card = (mode, title, text, extra) => `<button class="lb-card ${p.mode === mode ? "on" : ""}" data-mode="${mode}"><b>${title}</b><span>${text}</span>${extra || ""}</button>`;
    body.innerHTML = `<div class="lb-p" style="max-width:780px">
      <h3>¿Cómo se conecta la impresora?</h3>
      <div class="lb-cards">
        ${card("system", "Impresora instalada", "Emparejada e instalada en Windows, Android o macOS. Imprime con el diálogo del sistema (o en silencio si el Kiosko se abre en modo quiosco).")}
        ${card("ble", "Bluetooth directo", "El Kiosko habla directo con la impresora por Bluetooth (BLE). Chrome o Edge en Android, Windows o macOS.", sup.ble ? "" : "<em>Este navegador no lo permite</em>")}
        ${card("serial", "Bluetooth clásico (puerto COM)", "Impresora emparejada en Windows que aparece como puerto COM (perfil SPP). Chrome o Edge en computadora.", sup.serial ? "" : "<em>Este navegador no lo permite</em>")}
      </div>
      ${p.mode !== "system" ? `<div class="lb-row"><label>Lenguaje de la impresora<select data-pr="lang"><option value="tspl" ${p.lang === "tspl" ? "selected" : ""}>TSPL (Xprinter, TSC, HPRT, iDPRT…)</option><option value="escpos" ${p.lang === "escpos" ? "selected" : ""}>ESC/POS (raster)</option></select></label>
        ${p.mode === "serial" ? `<label>Velocidad (baudios)<select data-pr="baud">${[9600, 19200, 38400, 57600, 115200].map((b) => `<option ${Number(p.baud) === b ? "selected" : ""}>${b}</option>`).join("")}</select></label>` : `<label>Densidad (oscuridad)<input type="number" min="1" max="15" data-pr="density" value="${p.density ?? 8}"></label>`}</div>` : ""}
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="lb-btn pri" data-pick>${p.mode === "system" ? "Usar impresora del sistema" : "Buscar impresora"}</button><span class="lb-status ${p.name ? "ok" : ""}">${p.name ? (p.mode === "system" ? "✓ " : "✓ Impresora predeterminada: ") + esc(p.name) : "Sin impresora elegida"}</span></div>
      <div class="lb-row"><label>Copias por solicitud<input type="number" min="1" max="10" data-pr="copies" value="${p.copies || 1}"></label><div></div></div>
      <label class="lb-sw"><input type="checkbox" data-pr="autoPrint" ${p.autoPrint ? "checked" : ""}> Imprimir automáticamente al enviar la solicitud</label>
      ${p.mode !== "system" ? `<label class="lb-sw"><input type="checkbox" data-pr="autoReconnect" ${p.autoReconnect !== false ? "checked" : ""}> Reconectar sola a la impresora predeterminada si se desconecta</label>` : ""}
      ${p.mode !== "system" ? `<label class="lb-sw"><input type="checkbox" data-pr="invert" ${p.invert ? "checked" : ""}> Invertir colores (si la etiqueta sale en negativo)</label>` : ""}
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="lb-btn" data-test2>🖨 Imprimir etiqueta de prueba</button><span class="lb-status">${esc(status)}</span></div>
      <p class="lb-note">${p.mode === "system" ? "Para que salga <b>sin ventana de impresión</b>: elige la impresora de etiquetas como predeterminada y abre el Kiosko en Chrome con la opción <code>--kiosk-printing</code> (modo quiosco). En el controlador de la impresora define el papel de " + s.size.w + " × " + s.size.h + " mm." : "La impresora debe estar encendida y cerca. El navegador pide elegirla <b>solo la primera vez</b>; queda como <b>Impresora predeterminada</b> y el Kiosko se reconecta solo cuando se apaga, se duerme o se aleja (al abrir, al volver a la pantalla y antes de imprimir). Si el navegador olvida el permiso, abajo a la izquierda aparece «Toca para conectar la impresora». Si la etiqueta sale cortada o en negativo, prueba el otro lenguaje o «Invertir colores»."}</p>
    </div>`;
  }
  body.addEventListener("click", async (e) => {
    if (tab !== "printer") return;
    const m = e.target.closest("[data-mode]"); if (m) { s.printer.mode = m.dataset.mode; s.printer.name = ""; paint(); return; }
    if (e.target.closest("[data-pick]")) { try { status = "✓ Lista: " + (await pickPrinter(s)); } catch (err) { status = err.name === "NotFoundError" ? "No se eligió ninguna impresora." : "✕ " + err.message; } paint(); }
    if (e.target.closest("[data-test2]")) testPrint();
  });

  /* -------------------- Pestaña: Ficha del QR -------------------- */
  function paintQr() {
    const link = qrContent(s, SAMPLE), local = new URL(PREVIEW_PAGE, location.href).href.split("#")[0] + "#" + link.split("#")[1];
    body.innerHTML = `<div class="lb-p" style="max-width:780px">
      <h3>Lo que ve quien escanea el QR</h3>
      <p class="lb-note">El QR lleva un enlace a una <b>ficha de la pieza</b> que se abre en cualquier celular, sin usuario ni contraseña, y se puede guardar como PDF. Los datos van dentro del propio enlace: no se consulta el portal ni la base de datos. Por eso no incluyas datos personales sensibles.</p>
      <label class="lb-fld">Dirección pública de la ficha<input data-url value="${esc(s.publicUrl)}" placeholder="https://quality.guvelsystems.com/pieza.html"></label>
      <h3 style="margin-top:4px">Datos que lleva el QR</h3>
      <div class="lb-chips" style="gap:10px">${PIECE_FIELDS.map(([k, l]) => `<label class="lb-sw" style="background:var(--surface-2,#F4F8FB);border-radius:12px;padding:8px 12px"><input type="checkbox" data-pf="${k}" ${s.pieceFields.includes(k) ? "checked" : ""}> ${l}</label>`).join("")}</div>
      <p class="lb-note">Entre más datos, más denso el QR (${link.length} caracteres con los datos de ejemplo). Para una etiqueta de 40 × 30 mm conviene un QR de al menos 16 mm.</p>
      <div><a class="lb-btn" style="display:inline-flex;align-items:center;text-decoration:none" href="${esc(local)}" target="_blank" rel="noopener">👁 Ver ficha de ejemplo</a></div>
    </div>`;
  }

  /* -------------------- Pestaña: Servicios de inspección -------------------- */
  if (!Array.isArray(s.services) || !s.services.length) s.services = DEFAULT_SERVICES.slice();
  function paintSvc() {
    body.innerHTML = `<div class="lb-p" style="max-width:620px">
      <h3>Servicios de inspección</h3>
      <p class="lb-note">Son las opciones que ve el operador en «Servicio de inspección». Puedes agregar, renombrar, ordenar o quitar. Se aplican al pulsar <b>Guardar</b>.</p>
      <div style="display:grid;gap:8px">${s.services.map((v, i) => `<div style="display:flex;gap:6px;align-items:center">
        <input data-svc="${i}" value="${esc(v)}" maxlength="60" style="flex:1;min-height:44px;border:2px solid transparent;border-radius:12px;background:var(--surface-2,#F4F8FB);color:var(--ink,#0F1B2D);padding:0 12px;font:500 15px inherit;font-family:inherit">
        <button class="lb-btn sm" data-svc-up="${i}" ${i === 0 ? "disabled" : ""} title="Subir">↑</button>
        <button class="lb-btn sm" data-svc-down="${i}" ${i === s.services.length - 1 ? "disabled" : ""} title="Bajar">↓</button>
        <button class="lb-btn sm danger" data-svc-del="${i}" title="Quitar">✕</button></div>`).join("")}</div>
      <form data-svc-add style="display:flex;gap:6px"><input name="svc" placeholder="Nuevo servicio, ej. Inspección de recibo" maxlength="60" style="flex:1;min-height:44px;border:2px solid transparent;border-radius:12px;background:var(--surface-2,#F4F8FB);color:var(--ink,#0F1B2D);padding:0 12px;font:500 15px inherit;font-family:inherit"><button class="lb-btn pri">+ Agregar</button></form>
      <div class="lb-status">${esc(status)}</div>
      <div><button class="lb-btn sm" data-svc-reset>Restablecer servicios de fábrica</button></div>
    </div>`;
  }
  body.addEventListener("input", (e) => { if (tab === "svc" && e.target.dataset.svc != null) s.services[Number(e.target.dataset.svc)] = e.target.value; });
  body.addEventListener("click", (e) => {
    if (tab !== "svc") return;
    const t = e.target.closest("button"); if (!t) return;
    const swap = (i, j) => { [s.services[i], s.services[j]] = [s.services[j], s.services[i]]; };
    if (t.dataset.svcUp != null) { const i = Number(t.dataset.svcUp); swap(i, i - 1); }
    else if (t.dataset.svcDown != null) { const i = Number(t.dataset.svcDown); swap(i, i + 1); }
    else if (t.dataset.svcDel != null) { if (s.services.length === 1) { status = "Deja al menos un servicio."; } else s.services.splice(Number(t.dataset.svcDel), 1); }
    else if (t.dataset.svcReset != null) s.services = DEFAULT_SERVICES.slice();
    else return;
    paint();
  });
  body.addEventListener("submit", (e) => {
    if (tab !== "svc" || !e.target.matches("[data-svc-add]")) return;
    e.preventDefault(); const v = e.target.svc.value.trim();
    if (!v) return;
    if (s.services.some((x) => x.trim().toLowerCase() === v.toLowerCase())) status = "Ese servicio ya existe.";
    else { s.services.push(v); status = ""; }
    paint(); body.querySelector("[data-svc-add] input")?.focus();
  });
  const saveBtn = ov.querySelector("[data-save]"), origSave = saveBtn.onclick;
  saveBtn.onclick = () => { s.services = [...new Set(s.services.map((x) => x.trim()).filter(Boolean))]; if (!s.services.length) s.services = DEFAULT_SERVICES.slice(); origSave(); };

  /* -------------------- Pestaña: Seguridad -------------------- */
  function paintSec() {
    body.innerHTML = `<div class="lb-p" style="max-width:520px"><h3>PIN del Kiosko</h3><p class="lb-note">El engrane ⚙ pide este PIN para que solo Calidad cambie la impresora o el diseño de la etiqueta. El PIN de fábrica es <b>1234</b>: cámbialo.</p>
      <label class="lb-fld">Nuevo PIN (4 a 8 números)<input type="password" inputmode="numeric" maxlength="8" data-pin="" placeholder="••••"></label><div class="lb-status">${esc(status)}</div>
      <p class="lb-note">Esta configuración se guarda en este equipo. Si cambias de tableta, vuelve a configurarla.</p></div>`;
  }

  function paint() {
    ov.querySelectorAll(".lb-tab").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
    ({ label: paintLabel, printer: paintPrinter, qr: paintQr, svc: paintSvc, sec: paintSec })[tab]();
  }
  paint();
  return { close };
}
