{
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const main = $("#main"), MAX = 8000, PRIV = "No registres datos confidenciales del trabajo.";
const lleno = s => typeof s === "string" && s.trim() !== "";
const plano = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const p2 = n => String(n).padStart(2, "0");
const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const fechaOk = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ""); if (!m) return false; const d = new Date(+m[1], m[2] - 1, +m[3]); return d.getMonth() === m[2] - 1 && d.getDate() === +m[3]; };
const fechaTxt = s => { const [a, m, d] = s.split("-").map(Number); return new Date(a, m - 1, d).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", year: "numeric" }); };

/* ---------- temario ---------- */
const NIV = RUTAS.flatMap(r => r.niveles.map((v, i) => ({ ...v, r, k: i + 1, id: `${r.n}-${i + 1}`, pasos: (v.pasos || []).map((p, j) => ({ id: "p" + (j + 1), t: p[0], d: p[1] })) })));
NIV.forEach((v, i) => v.i = i);
const porId = Object.fromEntries(NIV.map(v => [v.id, v]));
const CAMPOS = ["prediccion", "resultado", "explicacion", "elegi", "descarte", "porque", "evidencia"];
const OBLIG = CAMPOS.slice(0, 6);
const BIT = ["hice", "entendi", "confundio"];
const BIT_T = { hice: "Qué hice", entendi: "Qué entendí", confundio: "Qué me confundió" };

/* ---------- datos: docs = lo confirmado, pend = cambios sin subir ---------- */
let docs = {}, pend = {}, base = {}, uid = null, col = null, visto = false, confirmado = false, muerto = false, importando = false, subiendo = false, temp = 0, fallos = 0;
const LS = "temario-pendiente", LSB = "temario-borrador";
const lee = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const pon = (k, v) => { try { v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k); return true; } catch { return false; } };
const hot = window.claude?.hot, previo = hot?.data?.t ? hot.data : null;
const obj = x => x && typeof x === "object" && !Array.isArray(x);
const mezcla = (a, b) => { const o = { ...a }; for (const k in b) o[k] = obj(b[k]) && obj(o[k]) ? mezcla(o[k], b[k]) : b[k]; return o; };
const ver = id => pend[id] === null ? undefined : pend[id] ? mezcla(docs[id], pend[id]) : docs[id];
const nivel = v => ver("n-" + v.id) || {};
const entradas = () => [...new Set([...Object.keys(docs), ...Object.keys(pend)])].filter(id => id.startsWith("b-") && ver(id)).map(id => ({ ...ver(id), id })).sort((a, b) => (b.fecha || "").localeCompare(a.fecha || "") || (b.creado || "").localeCompare(a.creado || ""));
const guardaPend = () => pon(LS, Object.keys(pend).length ? { uid, pend, base } : null);
const estado = t => { if ($("#estado").textContent !== t) $("#estado").textContent = t; };

function guardar(id, cambio) {
  if (cambio !== null) for (const f in cambio) if (!obj(cambio[f]) && !(pend[id] && f in pend[id])) (base[id] ||= {})[f] = docs[id]?.[f] ?? "";
  pend[id] = cambio === null ? null : mezcla(pend[id] || {}, cambio);
  estado(guardaPend() ? "Guardando…" : "Guardando… no cierres la página");
  clearTimeout(temp); temp = setTimeout(subir, 500);
}
async function subir() {
  if (subiendo || importando || muerto || !confirmado) return;
  subiendo = true;
  try {
    for (let id; !importando && (id = Object.keys(pend)[0]);) {
      const p = pend[id], envio = p && JSON.parse(JSON.stringify(p)), ref = col.doc(id);
      if (!p) await ref.delete();
      else if (docs[id]) {
        try { await ref.update(envio); }
        catch (e) { if (e?.code !== "invalid_argument" || (await ref.get()).exists) throw e; await ref.set(mezcla(docs[id], envio)); }
      } else await ref.set(envio);
      if (!p) delete docs[id]; else docs = { ...docs, [id]: mezcla(docs[id], envio) };
      // conserva lo que se escribió mientras viajaba el envío
      if (pend[id] === p) { delete pend[id]; delete base[id]; }
      else if (obj(pend[id]) && envio) {
        const q = {}; for (const f in pend[id]) if (JSON.stringify(pend[id][f]) !== JSON.stringify(envio[f])) { q[f] = pend[id][f]; (base[id] ||= {})[f] = envio[f] ?? ""; }
        if (Object.keys(q).length) pend[id] = q; else { delete pend[id]; delete base[id]; }
      }
      guardaPend(); fallos = 0;
    }
    if (!Object.keys(pend).length) estado("Guardado");
  } catch (e) {
    if (["revoked", "not_granted", "capability_disabled", "capability_removed"].includes(e?.code)) { muerto = true; estado("Se perdió la conexión. Recarga la página"); }
    else if (e?.code === "quota_exceeded") estado("No queda espacio: exporta tus datos");
    else if (e?.code === "invalid_argument") estado("Tu cuenta no puede guardar en esta página");
    else { estado("Sin conexión. Reintentando…"); clearTimeout(temp); temp = setTimeout(subir, Math.min(30000, 2000 * 2 ** fallos++)); }
  } finally { subiendo = false; }
}
// Al volver con cambios sin subir: si otro dispositivo cambió el mismo texto, se conservan ambos.
function reconciliar() {
  for (const id in pend) for (const f in pend[id] || {}) {
    const s = docs[id]?.[f], mio = pend[id][f];
    if ([...CAMPOS, ...BIT].includes(f) && f !== "evidencia" && lleno(s) && lleno(mio) && s !== mio && s !== (base[id]?.[f] ?? "")) pend[id][f] = s + "\n\n[Escrito en otro dispositivo sin conexión]\n" + mio;
  }
}
const espera = t => { const e = $("#esperaTxt"); if (e) e.textContent = t; else estado(t); };
async function conectar() {
  const reloj = setTimeout(() => espera(visto ? "Sin conexión: puede faltar lo más reciente" : "Todavía no puedo leer tu progreso. No se ha perdido nada; sigo intentando."), 10000);
  const sinCuenta = "No puedo leer tu progreso. Abre esta página con tu sesión de Claude iniciada y recárgala.";
  try {
    const [db, user] = await Promise.all([window.claude?.use?.("db"), window.claude?.use?.("user")]);
    uid = await user?.id();
    if (!db || !uid) { clearTimeout(reloj); return espera(sinCuenta); }
    col = db.collection("data/users/" + uid);
  } catch { clearTimeout(reloj); return espera(sinCuenta); }
  const g = previo?.p || lee(LS);
  if (g && g.uid === uid && obj(g.pend)) { pend = g.pend; base = g.base || {}; }
  col.onSnapshot(s => {
    if (importando) return;
    docs = Object.fromEntries(s.docs.map(d => [d.id, d.data()]));
    if (!s.metadata.fromCache && !confirmado) {
      confirmado = true; clearTimeout(reloj); reconciliar();
      if (Object.keys(pend).length) subir(); else estado("Guardado");
    }
    if (!visto) { visto = true; ruta(); } else refrescar();
  }, () => { clearTimeout(reloj); muerto = true; espera("Se perdió la conexión con tu progreso. Recarga la página."); });
}

/* ---------- progreso ---------- */
const decisionOk = n => lleno(n.elegi) && lleno(n.descarte) && lleno(n.porque);
function piezas(v, n = nivel(v)) {
  if (!v.pasos.length) return [];
  return [...v.pasos.map(p => ({ tipo: "paso", p, ok: n.pasos?.[p.id] === true })),
    { tipo: "prediccion", ok: lleno(n.prediccion), falta: "tu predicción" }, { tipo: "resultado", ok: lleno(n.resultado), falta: "lo que pasó en el reto" },
    { tipo: "explicacion", ok: lleno(n.explicacion), falta: "tu explicación" }, { tipo: "decision", ok: decisionOk(n), falta: "tu decisión de diseño" }];
}
const cumple = (v, n) => { const p = piezas(v, n); return p.length > 0 && p.every(x => x.ok); };
const hecho = v => !!nivel(v).completado && cumple(v);
const abierto = v => NIV.slice(0, v.i).every(hecho);
const actual = () => NIV.find(v => !hecho(v)) || null;
const avance = v => { if (hecho(v)) return 1; const p = piezas(v); return p.length ? p.filter(x => x.ok).length / (p.length + 1) : 0; };

function completar(v) {
  if (!abierto(v) || hecho(v) || !cumple(v)) return;
  guardar("n-" + v.id, { completado: new Date().toISOString() });
  const s = NIV[v.i + 1];
  $("#fiestaT").textContent = `Completaste «${v.nombre}»`;
  $("#fiestaP").textContent = !s ? "Terminaste las tres rutas." : s.r !== v.r ? `Se abre la ruta ${s.r.n}: ${s.r.nombre}.` : `Se abre el nivel ${s.k}: ${s.nombre}.`;
  $("#toast").hidden = true; $("#fiesta").showModal(); refrescar();
}
function marcar(v, pid, val) { if (abierto(v) && !hecho(v)) guardar("n-" + v.id, { pasos: { [pid]: val } }); }

/* ---------- avisos ---------- */
let tt = 0;
function toast(t, deshacer) {
  const b = $("#toast button"); $("#toast span").textContent = t; b.hidden = !deshacer;
  b.onclick = () => { $("#toast").hidden = true; deshacer(); };
  $("#toast").hidden = false; clearTimeout(tt); tt = setTimeout(() => $("#toast").hidden = true, deshacer ? 7000 : 3000);
}
async function copiar(t, ok) {
  try { await navigator.clipboard.writeText(t); toast(ok); }
  catch { $("#textoCaja").value = t; $("#texto").showModal(); $("#textoCaja").select(); }
}

/* ---------- hoy ---------- */
function escena(ps) {
  const H = 92, B = 250, cx = z => 200 + 78 * (1 - 1 / z) ** 2, y = z => H + (B - H) / z, zs = Array.from({ length: 25 }, (_, i) => 14 ** (i / 24));
  const franja = (a, b, w) => { const s = Array.from({ length: 7 }, (_, i) => a * (b / a) ** (i / 6)), pt = (z, m) => `${(cx(z) + m * w / z).toFixed(1)},${y(z).toFixed(1)}`; return [...s.map(z => pt(z, -1)), ...s.reverse().map(z => pt(z, 1))].join(" "); };
  const lado = m => zs.map(z => `${(cx(z) + m * 165 / z).toFixed(1)},${y(z).toFixed(1)}`), n = ps.length, q = 12.5;
  const raya = ps.map((p, i) => `<polygon points="${franja(1.06 * q ** (i / n), 1.06 * q ** ((i + .62) / n), 9)}" fill="var(${p.ok ? "--lit" : "--off"})"/>`).join("");
  const hechas = ps.filter(p => p.ok).length;
  return `<svg class="escena" viewBox="0 0 400 250" preserveAspectRatio="xMidYMax meet" role="img" aria-label="Camino del nivel: ${hechas} de ${n} tramos iluminados">
  <defs><linearGradient id="cielo" x2="0" y2="1"><stop stop-color="var(--sky1)"/><stop offset=".42" stop-color="var(--sky2)"/></linearGradient></defs>
  <rect x="-900" y="-400" width="2200" height="650" fill="url(#cielo)"/><circle cx="292" cy="84" r="27" fill="var(--sun)"/>
  <path d="M-900 96C-500 40-200 66-40 74S70 34 128 52s74 34 132 32 88-34 160-20 480-30 880 32v160H-900z" fill="var(--hill1)"/>
  <path d="M-900 120C-300 70-60 88 60 92s150 2 220-1 90-18 150-9 500-10 870 38v140H-900z" fill="var(--hill2)"/>
  <polygon points="${[...lado(-1), ...lado(1).reverse()].join(" ")}" fill="var(--asphalt)"/>${raya}</svg>`;
}
const SIG = {
  prediccion: ["Escribe tu predicción", v => v.reto, "Escribir predicción"],
  resultado: ["Rómpelo y anota qué pasó", v => v.reto, "Anotar resultado"],
  explicacion: ["Explícalo sin IA", v => v.explica, "Escribir explicación"],
  decision: ["Registra tu decisión de diseño", v => "Qué elegiste, qué descartaste y por qué. " + v.decision, "Registrar decisión"] };
function vHoy() {
  const v = actual();
  if (!v) return `<div class="hoy"><div class="w"><h1>Terminaste las tres rutas</h1><p>Todas tus respuestas siguen en el mapa y en la bitácora.</p><div class="row"><a class="btn main" href="#mapa">Ver el mapa</a></div></div></div>`;
  const pie = `<div class="w aviso"><p>${PRIV}</p></div>`;
  if (!v.pasos.length) return `<div class="hoy"><div class="w"><p class="soft">Ruta ${v.r.n}, nivel ${v.k}: ${esc(v.nombre)}</p><h1>Pide que se escriba este nivel</h1><p class="det">Ya está abierto, pero todavía solo tiene objetivo y conceptos. Copia el contexto y pídele a Claude que escriba sus pasos y su reto en esta app.</p><div class="row"><button class="btn main" data-a="contexto" data-id="${v.id}">Copiar contexto para la IA</button><a class="btn" href="#nivel-${v.id}">Abrir nivel</a></div></div></div>${pie}`;
  const ps = piezas(v), i = ps.findIndex(p => !p.ok), p = ps[i];
  let t, d, b;
  if (!p) { t = "Cierra el nivel"; d = "Ya tienes los pasos, el reto, la explicación y la decisión."; b = `<button class="btn main" data-a="completar" data-id="${v.id}">Completar nivel</button>`; }
  else if (p.tipo === "paso") { t = p.p.t; d = p.p.d; b = `<button class="btn main" data-a="paso" data-id="${v.id}" data-p="${p.p.id}">Ya lo hice</button>`; }
  else { const s = SIG[p.tipo]; t = s[0]; d = s[1](v); b = `<a class="btn main" href="#nivel-${v.id}" data-ir="${p.tipo === "decision" ? ["elegi", "descarte", "porque"].find(f => !lleno(nivel(v)[f])) : p.tipo}">${s[2]}</a>`; }
  return `<div class="hoyg">${escena(ps)}<div class="hoy"><div class="w"><p class="soft">Nivel ${v.k}: ${esc(v.nombre)}${p?.tipo === "paso" ? `, paso ${i + 1} de ${v.pasos.length}` : ""}</p><h1>${esc(t)}</h1><p class="det">${esc(d)}</p><div class="row">${b}<a class="btn" href="#nivel-${v.id}">Abrir nivel</a></div></div></div></div>${pie}`;
}

/* ---------- mapa ---------- */
const CAND = `<svg viewBox="0 0 24 24"><path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3"/></svg>`, PALOMA = `<svg viewBox="0 0 24 24"><path d="M5 12.500l5 5L19.500 7"/></svg>`;
const X = [32, 92, 62, 32, 92, 62], PASO = 100;
function vMapa() {
  const act = actual();
  return `<div class="w"><h1 style="padding-top:14px">Mapa</h1><div class="rutas">${RUTAS.map(r => {
    const vs = NIV.filter(v => v.r === r), ab = abierto(vs[0]);
    const seg = vs.slice(0, -1).map((v, i) => { const y = PASO * i + 50, d = `M${X[i]} ${y}C${X[i]} ${y + 50} ${X[i + 1]} ${y + 50} ${X[i + 1]} ${y + PASO}`, a = avance(v); return `<path d="${d}"/>` + (a ? `<path class="luz" pathLength="1" stroke-dasharray="${a.toFixed(3)} 2" d="${d}"/>` : ""); }).join("");
    const nota = ab ? r.lema : `Se abre al terminar la ruta ${r.n - 1}.`;
    return `<section aria-label="Ruta ${r.n}"><h2>Ruta ${r.n}. ${esc(r.nombre)}</h2><p class="soft small" style="margin-top:4px">${esc(nota)}</p><div class="camino"><svg viewBox="0 0 124 600" height="600" aria-hidden="true">${seg}</svg>${vs.map((v, i) => {
      const h = hecho(v), a = v === act, ps = piezas(v), ok = ps.filter(p => p.ok).length;
      const sub = h ? "Completado" : a ? (!ps.length ? "Abierto" : ok ? `${ok} de ${ps.length} partes listas` : "Empieza aquí") : "Bloqueado";
      return `<a class="parada ${h ? "hecho" : a ? "actual" : "cerrada"}" href="#nivel-${v.id}"><i style="left:${X[i]}px" aria-hidden="true">${h ? PALOMA : a ? v.k : CAND}</i><span><b>${v.k}. ${esc(v.nombre)}</b><span>${sub}</span></span></a>`; }).join("")}</div></section>`; }).join("")}</div></div>`;
}

/* ---------- nivel ---------- */
const area = (f, et, ph = "") => `<div class="campo"><label for="f-${f}">${et}</label><textarea id="f-${f}" data-f="${f}" maxlength="${MAX}" placeholder="${esc(ph)}"></textarea></div>`;
function vNivel(v) {
  const ab = abierto(v), comp = `<section><h2>Conceptos clave</h2><dl class="con">${v.conceptos.map(c => `<div><dt>${esc(c[0])}</dt><dd>${esc(c[1])}</dd></div>`).join("")}</dl></section>`;
  const ana = v.analogia ? `<section><h2>Una analogía</h2><p class="analogia">${esc(v.analogia)}</p></section>` : "";
  const cab = `<div class="cab"><div class="w"><p class="soft">Ruta ${v.r.n}, nivel ${v.k}</p><h1>${esc(v.nombre)}</h1><p class="obj">${esc(v.objetivo)}</p><div class="trazos" id="trazos" aria-hidden="true"></div><p class="soft small" id="resumen"></p></div></div>`;
  if (!ab) { const a = actual(); return `${cab}<div class="w cuerpo">${ana}${comp}<div class="row"><a class="btn" href="#nivel-${a.id}">Ir al nivel actual</a></div></div>`; }
  const ctx = `<button class="btn" data-a="contexto" data-id="${v.id}">Copiar contexto para la IA</button>`;
  if (!v.pasos.length) return `${cab}<div class="w cuerpo">${comp}<section><h2>Falta escribir este nivel</h2><p>Sus pasos y su reto se escriben cuando llegas aquí, para que partan de lo que ya construiste. Copia el contexto y pídeselo a Claude.</p></section><div class="row">${ctx}</div></div>`;
  return `${cab}<div class="w cuerpo">${ana}${comp}
  <section><h2>Pasos</h2><ul class="pasos">${v.pasos.map(p => `<li><label><input type="checkbox" id="c-${p.id}" data-p="${p.id}"><span><b>${esc(p.t)}</b><span>${esc(p.d)}</span></span></label></li>`).join("")}</ul></section>
  <section class="reto"><h2>Rómpelo</h2><p>${esc(v.reto)}</p>${area("prediccion", "Mi predicción")}${area("resultado", "Lo que pasó", "Primero escribe tu predicción")}</section>
  <section><h2>Explícalo sin IA</h2><p>${esc(v.explica)}</p>${area("explicacion", "Con mis palabras")}</section>
  <section><h2>Decisión de diseño</h2><p>${esc(v.decision)}</p>${area("elegi", "Qué elegí")}${area("descarte", "Qué descarté")}${area("porque", "Por qué")}</section>
  <section><h2>Mi evidencia</h2><p>Opcional: enlace a tu repo, captura o documento.</p><div class="campo"><label for="f-evidencia">Enlace</label><input type="url" id="f-evidencia" data-f="evidencia" maxlength="2000" placeholder="https://" autocapitalize="off" autocorrect="off" spellcheck="false"></div><p id="evi" style="margin-top:8px"></p></section>
  <section><h2>Mis dudas de este nivel</h2><div id="dudas"></div><a class="link" style="display:inline-block" href="#bitacora" data-bit="${v.id}">Anotar una duda en la bitácora</a></section>
  <section class="cierre"><p id="falta" role="status"></p><button class="btn main" id="completar" data-a="completar" data-id="${v.id}">Completar nivel</button>${ctx}<p class="priv small">${PRIV}</p></section></div>`;
}
const https = s => /^https:\/\/[^\s]+$/i.test(s || "");
function sincNivel(v) { // actualiza en su sitio, sin tocar el campo en uso
  const n = nivel(v), h = hecho(v), ps = piezas(v, n), ok = ps.filter(p => p.ok).length, tr = $("#trazos"); if (!tr) return;
  tr.innerHTML = abierto(v) ? ps.map(p => `<i class="${p.ok ? "si" : ""}"></i>`).join("") : "";
  const ant = NIV[v.i - 1];
  $("#resumen").textContent = h ? `Completado el ${new Date(n.completado).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" })}` : !abierto(v) ? (ant.r === v.r && v.r === actual().r ? `Bloqueado. Se abre al completar «${ant.nombre}».` : v.r === actual().r ? "Bloqueado." : `Bloqueado. Primero termina la ruta ${v.r.n - (v.k === 1 || !abierto(NIV.find(x => x.r === v.r)) ? 1 : 0)}.`) : ps.length ? `${ok} de ${ps.length} partes listas` : "";
  if (!$("#falta")) return;
  for (const c of $$("[data-p][type=checkbox]")) { c.checked = n.pasos?.[c.dataset.p] === true; c.disabled = h; }
  for (const f of $$("[data-f]")) if (f !== document.activeElement && f.value !== (n[f.dataset.f] ?? "")) f.value = n[f.dataset.f] ?? "";
  $("#f-resultado").disabled = !lleno(n.prediccion) && !lleno(n.resultado);
  $("#evi").innerHTML = https(n.evidencia) ? `<a href="${esc(n.evidencia)}" target="_blank" rel="noopener noreferrer">Abrir mi evidencia</a>` : lleno(n.evidencia) ? "Para poder abrirlo, el enlace debe empezar con https://" : "";
  const du = entradas().filter(e => e.nivel === v.id && lleno(e.confundio));
  $("#dudas").innerHTML = du.length ? du.map(e => `<p class="duda" style="margin-top:8px">${esc(e.confundio)}</p>`).join("") : `<p class="soft">Aquí aparece lo que anotes como «Qué me confundió».</p>`;
  const np = ps.filter(p => p.tipo === "paso" && !p.ok).length, fal = [np && (np === 1 ? "1 paso" : np + " pasos"), ...ps.filter(p => !p.ok && p.falta).map(p => p.falta)].filter(Boolean);
  $("#falta").textContent = h ? "Este nivel está completo. Puedes seguir afinando tus respuestas." : fal.length ? "Para completarlo falta: " + new Intl.ListFormat("es").format(fal) + "." : "Está todo listo.";
  $("#completar").hidden = h; $("#completar").disabled = fal.length > 0;
}
function contexto(v) {
  const n = nivel(v), val = s => lleno(s) ? s.trim() : "(sin escribir)", du = entradas().filter(e => e.nivel === v.id && lleno(e.confundio));
  const L = ["# Contexto de mi aprendizaje", "", `Ruta ${v.r.n}: ${v.r.nombre}`, `Nivel ${v.k}: ${v.nombre}${hecho(v) ? " (completado)" : ""}`, `Objetivo: ${v.objetivo}`, "", "## Conceptos clave", ...v.conceptos.map(c => `- ${c[0]}: ${c[1]}`)];
  if (v.pasos.length) L.push("", "## Pasos", ...v.pasos.map(p => `- [${n.pasos?.[p.id] ? "x" : " "}] ${p.t}. ${p.d}`), "", "## Reto «Rómpelo»", v.reto, `Mi predicción: ${val(n.prediccion)}`, `Lo que pasó: ${val(n.resultado)}`, "", "## Explícalo sin IA", v.explica, `Mi explicación: ${val(n.explicacion)}`, "", "## Decisión de diseño", `Elegí: ${val(n.elegi)}`, `Descarté: ${val(n.descarte)}`, `Por qué: ${val(n.porque)}`, "", `Evidencia: ${val(n.evidencia)}`);
  L.push("", "## Mis dudas", ...(du.length ? du.map(e => `- (${e.fecha}) ${e.confundio.trim()}`) : ["(ninguna anotada)"]), "", "## Cómo ayudarme");
  L.push(...(v.pasos.length ? ["- Guíame paso a paso, con dificultad progresiva, desde el primer paso sin marcar.", "- Usa analogías cuando aparezca un concepto nuevo.", "- No escribas por mí la predicción ni la explicación: hazme preguntas y señala lo que esté mal o incompleto."]
    : ["- Escribe el contenido de este nivel para mi app «Mi temario»: analogía, 3 a 5 pasos pequeños, reto «Rómpelo», pregunta de «Explícalo sin IA» y ejemplo de decisión de diseño.", "- Sigue el formato de la ruta 1 y no cambies los ids ni borres mi progreso guardado."]));
  return L.join("\n");
}

/* ---------- bitácora ---------- */
let borr = previo?.b || lee(LSB) || {}, busca = "";
const guardaBorr = () => pon(LSB, Object.keys(borr).length ? borr : null);
function vBit() {
  return `<div class="w bit"><section><h1 id="bitT"></h1><form id="fb" novalidate>${BIT.map(f => area(f, BIT_T[f])).join("")}
  <div class="dos"><div class="campo"><label for="f-fecha">Fecha</label><input type="date" id="f-fecha"></div><div class="campo"><label for="f-nivel">Nivel</label><select id="f-nivel"><option value="">Ninguno</option>${RUTAS.map(r => `<optgroup label="Ruta ${r.n}. ${esc(r.nombre)}">${NIV.filter(v => v.r === r).map(v => `<option value="${v.id}">${v.k}. ${esc(v.nombre)}</option>`).join("")}</optgroup>`).join("")}</select></div></div>
  <p class="priv small" style="margin-top:16px">${PRIV}</p><p id="fbMsg" role="alert"></p><div class="row" style="margin-top:12px"><button class="btn main" id="fbOk"></button><button type="button" class="btn" id="fbNo">Cancelar</button></div></form></section>
  <section><h2>Entradas</h2><div class="campo"><label for="busca">Buscar</label><input type="search" id="busca" autocomplete="off"></div><div id="lista"></div></section></div>`;
}
function llenaForm() {
  const e = borr.id ? ver(borr.id) : null; if (borr.id && !e) borr = {};
  $("#bitT").textContent = borr.id ? "Editar entrada" : "Bitácora"; $("#fbOk").textContent = borr.id ? "Guardar cambios" : "Guardar entrada"; $("#fbNo").hidden = !borr.id;
  for (const f of BIT) $("#f-" + f).value = borr[f] ?? e?.[f] ?? "";
  $("#f-fecha").value = borr.fecha ?? e?.fecha ?? hoyISO(); $("#f-nivel").value = borr.nivel ?? e?.nivel ?? actual()?.id ?? "";
}
function lista() {
  const el = $("#lista"); if (!el) return;
  const q = plano(busca).split(/\s+/).filter(Boolean), todas = entradas();
  const es = todas.filter(e => { const v = porId[e.nivel], t = plano([e.hice, e.entendi, e.confundio, e.fecha, fechaTxt(e.fecha), v ? `${v.nombre} ${v.r.nombre}` : ""].join(" ")); return q.every(p => t.includes(p)); });
  if (!es.length) { el.innerHTML = `<p class="soft" style="margin-top:20px">${todas.length ? "Ninguna entrada coincide con tu búsqueda." : "Aún no hay entradas. La primera puede ser una sola línea."}</p>`; return; }
  const dias = Map.groupBy ? Map.groupBy(es, e => e.fecha) : es.reduce((m, e) => m.set(e.fecha, [...(m.get(e.fecha) || []), e]), new Map());
  el.innerHTML = [...dias].map(([f, xs]) => `<div class="dia"><h3>${esc(fechaTxt(f))}</h3>${xs.map(e => `<article class="ent">${porId[e.nivel] ? `<p class="small soft">Ruta ${porId[e.nivel].r.n}, nivel ${porId[e.nivel].k}: ${esc(porId[e.nivel].nombre)}</p>` : ""}${BIT.filter(k => lleno(e[k])).map(k => `<div><strong>${BIT_T[k]}</strong><p>${esc(e[k])}</p></div>`).join("")}<div class="row"><button class="link" data-a="editar" data-id="${esc(e.id)}">Editar</button><button class="link" data-a="borrar" data-id="${esc(e.id)}">Borrar</button></div></article>`).join("")}</div>`).join("");
}
function enviaBit(ev) {
  ev.preventDefault();
  const d = Object.fromEntries(BIT.map(f => [f, $("#f-" + f).value.trim()])), fe = borr.fecha ?? (borr.id ? ver(borr.id).fecha : hoyISO());
  if (!BIT.some(f => d[f])) { $("#fbMsg").textContent = "Escribe al menos uno de los tres campos."; return; }
  if (!fechaOk(fe)) { $("#fbMsg").textContent = "Elige una fecha."; return; }
  Object.assign(d, { fecha: fe, nivel: $("#f-nivel").value });
  if (!borr.id) d.creado = new Date().toISOString();
  guardar(borr.id || "b-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), d);
  toast(borr.id ? "Cambios guardados" : "Entrada guardada"); borr = {}; guardaBorr(); $("#fbMsg").textContent = ""; document.activeElement?.blur(); llenaForm(); lista();
}

/* ---------- rutas de pantalla ---------- */
let vista = "", vAct = null;
function pantalla() {
  const h = location.hash.slice(1), m = /^nivel-(\d-\d)$/.exec(h);
  if (m && porId[m[1]]) return ["nivel", porId[m[1]]];
  if (h === "nivel") return ["nivel", actual() || NIV.at(-1)];
  return [["mapa", "bitacora"].includes(h) ? h : "hoy", null];
}
function pinta() {
  main.innerHTML = vista === "hoy" ? vHoy() : vista === "mapa" ? vMapa() : vista === "nivel" ? vNivel(vAct) : vBit();
  if (vista === "nivel") { sincNivel(vAct); main.dataset.ab = abierto(vAct); }
  if (vista === "bitacora") { llenaForm(); $("#busca").value = busca; lista(); $("#fb").onsubmit = enviaBit; }
  for (const a of $$("nav a")) a.dataset.v === vista ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
}
function ruta() { if (!visto) return; $("#toast").hidden = true; [vista, vAct] = pantalla(); pinta(); scrollTo(0, 0); }
function refrescar() {
  if (!visto) return;
  if (vista === "nivel") String(abierto(vAct)) === main.dataset.ab ? sincNivel(vAct) : pinta();
  else if (vista === "bitacora") lista(); else pinta();
}
addEventListener("hashchange", () => { for (const d of $$("dialog[open]")) d.close(); ruta(); if (ir) { const e = $("#f-" + ir); ir = null; e?.scrollIntoView({ block: "center" }); e?.focus({ preventScroll: true }); } });
let ir = null;

document.addEventListener("click", ev => {
  const e = ev.target.closest("button,a"); if (!e) return;
  if (e.dataset.cerrar !== undefined) return e.closest("dialog").close();
  if (e.id === "fiestaSig" && location.hash === "#mapa") $("#fiesta").close();
  if (e.dataset.ir) ir = e.dataset.ir;
  if (e.dataset.bit) { borr = { nivel: e.dataset.bit }; guardaBorr(); ir = "confundio"; }
  const v = porId[e.dataset.id];
  switch (e.dataset.a) {
    case "paso": { const p = e.dataset.p; marcar(v, p, true); refrescar(); toast("Paso listo", () => { marcar(v, p, false); refrescar(); }); break; }
    case "completar": completar(v); break;
    case "contexto": copiar(contexto(v), "Contexto copiado"); break;
    case "editar": borr = { id: e.dataset.id }; guardaBorr(); llenaForm(); scrollTo(0, 0); $("#f-hice").focus({ preventScroll: true }); break;
    case "borrar": { const id = e.dataset.id, { ...c } = ver(id); guardar(id, null); if (borr.id === id) { borr = {}; guardaBorr(); llenaForm(); } lista(); toast("Entrada borrada", () => { restaura(id, c); }); }
  }
  if (e.id === "fbNo") { borr = {}; guardaBorr(); llenaForm(); }
});
function restaura(id, c) { if (pend[id] === null) delete pend[id]; guardar(id, c); refrescar(); }
main.addEventListener("change", ev => {
  const t = ev.target;
  if (t.dataset.p && vAct) { marcar(vAct, t.dataset.p, t.checked); sincNivel(vAct); }
});
main.addEventListener("input", ev => {
  const t = ev.target;
  if (t.id === "busca") { busca = t.value; lista(); }
  else if (vista === "bitacora" && t.id.startsWith("f-")) { borr[t.id.slice(2)] = t.value; guardaBorr(); }
  else if (vista === "nivel" && t.dataset.f) {
    // un nivel completado no puede quedarse sin sus respuestas
    if (hecho(vAct) && OBLIG.includes(t.dataset.f) && !lleno(t.value)) return toast("Un nivel completo necesita esta respuesta");
    guardar("n-" + vAct.id, { [t.dataset.f]: t.value }); sincNivel(vAct);
  }
});
main.addEventListener("focusout", ev => { if (vista === "nivel" && ev.target.dataset.f) setTimeout(() => vista === "nivel" && sincNivel(vAct)); });
addEventListener("visibilitychange", () => { if (document.hidden) subir(); });
addEventListener("online", () => subir());

/* ---------- exportar e importar ---------- */
let porImportar = null;
const msg = t => { $("#datosMsg").textContent = t; $("#datosMsg").hidden = !t; };
$("#abrirDatos").onclick = () => { porImportar = null; $("#confirmar").hidden = true; msg(""); $("#exportar").disabled = !visto; $("#elegir").disabled = !confirmado; $("#datos").showModal(); };
const todo = () => ({ app: "mi-temario", version: 1, exportado: new Date().toISOString(),
  niveles: Object.fromEntries(NIV.filter(v => ver("n-" + v.id)).map(v => [v.id, nivel(v)])), bitacora: entradas() });
$("#exportar").onclick = async () => {
  const t = JSON.stringify(todo(), null, 2), d = await window.claude?.use?.("downloads").catch(() => null);
  const manual = () => { $("#datos").close(); $("#textoCaja").value = t; $("#texto").showModal(); $("#textoCaja").select(); };
  if (!d) return manual();
  try { await d.save({ filename: `mi-temario-${hoyISO()}.json`, data: t }); msg("Archivo exportado."); }
  catch (e) { e?.code === "declined" ? msg("No se guardó el archivo.") : e?.code === "rate_limited" ? msg("Espera un momento y vuelve a intentarlo.") : manual(); }
};
$("#elegir").onclick = () => $("#archivo").click();
function valida(j) { // devuelve {id: doc} o lanza un error con el motivo
  const mal = m => { throw Error(m); };
  if (!obj(j) || j.app !== "mi-temario" || j.version !== 1 || !obj(j.niveles) || !Array.isArray(j.bitacora)) mal("Este archivo no es una exportación de Mi temario.");
  const txt = (o, f, lim = MAX) => { const s = o[f] ?? ""; if (typeof s !== "string") mal(`El campo «${f}» no es texto.`); if (s.length > lim) mal(`El campo «${f}» es demasiado largo.`); return s; }, r = {};
  for (const id in j.niveles) {
    const v = porId[id], n = j.niveles[id]; if (!v || !obj(n)) mal(`El nivel «${id.slice(0, 20)}» no existe.`);
    const o = { pasos: {} }; for (const p of v.pasos) if (n.pasos?.[p.id] === true) o.pasos[p.id] = true;
    for (const f of CAMPOS) o[f] = txt(n, f);
    if (n.completado) { if (typeof n.completado !== "string" || isNaN(Date.parse(n.completado)) || !cumple(v, o)) mal(`El nivel ${id} dice estar completo, pero le faltan partes.`); o.completado = n.completado; }
    r["n-" + id] = o;
  }
  for (const e of j.bitacora) {
    if (!obj(e) || !fechaOk(e.fecha) || !/^b-[a-z0-9]{1,40}$/.test(e.id)) mal("Hay una entrada de bitácora con fecha o id inválidos.");
    if (r[e.id]) mal("Hay entradas de bitácora repetidas.");
    r[e.id] = { ...Object.fromEntries(BIT.map(f => [f, txt(e, f)])), fecha: e.fecha, nivel: porId[e.nivel] ? e.nivel : "", creado: txt(e, "creado", 40) };
  }
  return r;
}
$("#archivo").onchange = async ev => {
  const f = ev.target.files[0]; ev.target.value = ""; $("#confirmar").hidden = true; porImportar = null; if (!f) return;
  try {
    let j; try { j = JSON.parse(await f.text()); } catch { throw Error("El archivo no es un JSON válido."); }
    porImportar = valida(j);
    const c = (n, b) => `${n} ${n === 1 ? "nivel" : "niveles"} con avance y ${b} ${b === 1 ? "entrada" : "entradas"} de bitácora`, k = Object.keys(porImportar), n = k.filter(x => x[0] === "n").length, a = todo();
    msg(`El archivo tiene ${c(n, k.length - n)}. Va a reemplazar lo que hay ahora: ${c(Object.keys(a.niveles).length, a.bitacora.length)}. Exporta primero si quieres conservarlo.`);
    $("#confirmar").hidden = false;
  } catch (e) { msg(e.message + " No se cambió nada."); }
};
$("#confirmar").onclick = async () => {
  const nuevo = porImportar; if (!nuevo) return;
  $("#confirmar").disabled = $("#elegir").disabled = true; importando = true; clearTimeout(temp);
  const intento = async f => { for (let i = 0; ; i++) try { return await f(); } catch (e) { if (i > 3 || !["unavailable", "resource_exhausted"].includes(e?.code)) throw e; await new Promise(r => setTimeout(r, 1500 * 2 ** i)); } };
  try {
    while (subiendo) await new Promise(r => setTimeout(r, 100));
    const ids = Object.keys(nuevo); let i = 0;
    for (const id of ids) { msg(`Importando ${++i} de ${ids.length}…`); await intento(() => col.doc(id).set(nuevo[id])); }
    for (const id of Object.keys(docs)) if (!nuevo[id]) await intento(() => col.doc(id).delete());
    docs = nuevo; pend = {}; base = {}; borr = {}; guardaPend(); guardaBorr(); porImportar = null; $("#confirmar").hidden = true;
    msg("Importación terminada."); estado("Guardado"); pinta();
  } catch { msg("La importación se interrumpió. No se borró nada, pero puede estar incompleta: vuelve a importar el mismo archivo."); }
  finally { importando = false; $("#confirmar").disabled = $("#elegir").disabled = false; subir(); }
};

hot?.snapshot?.(() => ({ t: 1, b: borr, p: { uid, pend, base } }));
conectar();
}
