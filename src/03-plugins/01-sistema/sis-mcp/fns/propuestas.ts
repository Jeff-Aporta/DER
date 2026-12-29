/**
 * Las PROPUESTAS del plugin MCP: una herramienta que escribe no toca la base, guarda lo que se haría y lo devuelve.
 *
 * - PROPONER valida todos los pasos (acción, entrada y permiso), lee cómo está hoy cada registro y guarda la propuesta.
 * - APROBAR es una ruta para la persona, nunca una herramienta del modelo. Vuelve a mirar el permiso, comprueba que nada
 *   cambió, toma la propuesta con una sola sentencia (dos clics no la ejecutan dos veces) y ejecuta los pasos en orden.
 * - EJECUTAR es lanzar la MISMA petición REST que haría la pantalla, por el mismo router: mismas puertas, mismo controller.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mcp.md
 */
import type { Ambito, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import type { Autorizacion, ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { catalogoDe } from "./ejecucion.ts";
import { esFalloMcp, esLectura, exigeAcciones, exigePermiso, falloMcp, textoResultado } from "./protocolo.ts";
import type { McpAprobacion, McpConfig, McpCtx, McpPaso, McpPasoPedido, McpPasoResultado, McpPropuesta, McpPropuestaFila, McpResuelto } from "../schemas.ts";
import { CODIGO_AUTOR, CODIGO_INTERNO, CODIGO_PARAMS, MCP_CABECERAS_FUERA, MCP_CABECERA_APP, MCP_CABECERA_CONTENIDO, MCP_ESTADO, MCP_ESTADO_PASO, MCP_MIME_JSON, MCP_MOTIVO, MCP_PREFIJO_CLAVE, MCP_PROPUESTA_MS, ZMcpProponer } from "../schemas.ts";

/** El JSON de un valor con las claves ordenadas (dos objetos iguales dan el mismo texto). */
function canonico(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonico).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${canonico(x)}`).join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

/** La huella de cómo estaba todo lo que la propuesta va a cambiar. */
async function huellaDe(antes: unknown[]): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonico(antes)));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Pone los datos en un patrón de ruta (`tk/{id}` → `tk/7`); `null` si falta alguno. */
function rutaCon(patron: string, datos: Record<string, unknown>): string | null {
  let falta = false;
  const ruta = patron.replace(/\{\*?(\w+)\}/g, (_m, k: string) => {
    const v = datos[k];
    if (v === undefined || v === null || v === "") falta = true;
    return encodeURIComponent(String(v ?? ""));
  });
  return falta ? null : ruta;
}

/** La petición REST de la persona: sus cabeceras (quién es y desde dónde), la ruta y el cuerpo de la acción. */
function peticionRest(plugin: ServerPlugin, req: Request, metodo: string, ruta: string, cuerpo?: Record<string, unknown>): Request {
  const headers = new Headers(req.headers);
  for (const k of MCP_CABECERAS_FUERA) headers.delete(k);
  const base = plugin.router?.basePathStr ?? "";
  const url = new URL(`${base}/${ruta}`.replace(/\/{2,}/g, "/"), new URL(req.url).origin);
  if (cuerpo === undefined) return new Request(url, { method: metodo, headers });
  headers.set(MCP_CABECERA_CONTENIDO, MCP_MIME_JSON);
  return new Request(url, { method: metodo, headers, body: JSON.stringify(cuerpo) });
}

/** La petición REST de un paso (los datos de su ruta van en la URL y el resto en el cuerpo). */
function peticionDePaso(plugin: ServerPlugin, req: Request, { h, datos }: McpResuelto): Request | null {
  if (!h.patron) return null;
  const ruta = rutaCon(h.patron, datos);
  if (ruta === null) return null;
  const deRuta = new Set(h.molde?.parametros ?? []);
  return peticionRest(plugin, req, h.metodo, ruta, Object.fromEntries(Object.entries(datos).filter(([k]) => !deRuta.has(k))));
}

/** Los datos no valen para esa acción: el motivo, o `null` si están bien. */
function motivoEntrada({ h, datos }: McpResuelto): string | null {
  const conocidos = h.herramienta.inputSchema.properties;
  if (h.molde && conocidos) {
    const ajenos = Object.keys(datos).filter((k) => !(k in conocidos));
    if (ajenos.length) return `no admite ${ajenos.map((k) => `«${k}»`).join(", ")}`;
  }
  const faltan = [...(h.molde?.parametros ?? []), ...(h.herramienta.inputSchema.required ?? [])].filter((k) => datos[k] === undefined || datos[k] === "");
  if (faltan.length) return `falta ${[...new Set(faltan)].map((k) => `«${k}»`).join(", ")}`;
  const deRuta = new Set(h.molde?.parametros ?? []);
  const r = h.molde?.cuerpo?.safeParse(Object.fromEntries(Object.entries(datos).filter(([k]) => !deRuta.has(k))));
  return r && !r.success ? zodMessage(r.error) : null;
}

/** Pregunta por el permiso a las puertas de la ruta (o a las de la herramienta, si no tiene ruta). */
async function autoriza(plugin: ServerPlugin, req: Request, paso: McpResuelto, sesion: SessionInfo): Promise<Autorizacion> {
  try {
    const rest = peticionDePaso(plugin, req, paso);
    if (!rest || !plugin.router) {
      await exigePermiso(paso.h, sesion);
      return { autorizada: true, status: 200, motivo: "", state: {} };
    }
    exigeAcciones(paso.h, sesion);
    return await plugin.router.autoriza(rest);
  } catch (err) {
    if (!esFalloMcp(err)) throw err;
    return { autorizada: false, status: err.status, motivo: err.mensaje, state: {} };
  }
}

/** Dónde vale la propuesta: la app y la empresa en las que se pidió (aprobarla desde otra no ejecuta nada). */
function alcanceDe(req: Request, state: Record<string, unknown>): string {
  const ambito = state["ambito"] as Ambito | undefined;
  return [ambito?.app ?? req.headers.get(MCP_CABECERA_APP) ?? "", ambito?.empresa ?? ""].join("/");
}

/** Cómo está hoy el registro que va a cambiar un paso, leído por su ruta GET con los permisos de la persona. */
async function leeAntes(plugin: ServerPlugin, req: Request, { h, datos }: McpResuelto): Promise<unknown> {
  const ruta = h.objetivo ? rutaCon(h.objetivo, datos) : null;
  if (ruta === null || !plugin.router) return null;
  const res = await plugin.router.fetch(peticionRest(plugin, req, "GET", ruta));
  if (!res.ok) {
    await res.body?.cancel();
    return null;
  }
  const texto = await res.text();
  try {
    return JSON.parse(texto);
  } catch {
    return texto;
  }
}

/** Cómo quedaría el registro si se aprueba. */
function despuesDe({ h, datos }: McpResuelto, antes: unknown): unknown {
  if (h.metodo === "DELETE") return null;
  const mezcla = h.metodo === "PUT" && antes && typeof antes === "object" && !Array.isArray(antes);
  return mezcla ? { ...antes, ...datos } : datos;
}

/** La frase de un paso, armada por el código con la ficha de la acción. */
function resumenDe({ h, datos }: McpResuelto, antes: unknown): string {
  const previos = antes && typeof antes === "object" ? antes as Record<string, unknown> : {};
  return (h.ficha?.resumen ?? h.herramienta.name).replace(/\{(\w+)\}/g, (_m, k: string) => {
    const v = datos[k] ?? previos[k];
    const texto = v === undefined || v === null ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return texto.length > 80 ? `${texto.slice(0, 79)}…` : texto;
  });
}

/** Busca cada acción en el catálogo (el mismo que ve el modelo) y descarta las que solo leen. */
function resuelve(plugin: ServerPlugin, cfg: McpConfig, soloPlugin: string | null, pasos: McpPasoPedido[]): McpResuelto[] {
  const catalogo = catalogoDe(plugin, cfg, soloPlugin);
  return pasos.map((p, i) => {
    const h = catalogo.find((x) => x.herramienta.name === p.accion);
    if (!h) throw falloMcp(404, CODIGO_PARAMS, `Paso ${i + 1}: la acción «${p.accion}» no existe.`);
    if (esLectura(h)) throw falloMcp(400, CODIGO_PARAMS, `Paso ${i + 1}: «${p.accion}» solo lee; llámala directamente.`);
    return { h, datos: p.datos ?? {} };
  });
}

/** ¿La sesión es de una persona? (una clave de máquina no propone ni aprueba). */
function esPersona(sesion: SessionInfo | null): sesion is SessionInfo { return sesion !== null && Boolean(sesion.id) && !sesion.id.startsWith(MCP_PREFIJO_CLAVE); }

/** El controller de la tabla de propuestas. */
function tabla(plugin: ServerPlugin) {
  const ctrl = plugin.controllers["propuestas"];
  if (!ctrl) throw falloMcp(500, CODIGO_INTERNO, "El plugin MCP no tiene su tabla de propuestas.");
  return ctrl;
}

/** Lo que se cuenta de una propuesta guardada. */
function vista(f: McpPropuestaFila): McpPropuesta {
  return { id: f.ipropuesta, estado: f.estado, pasos: f.pasos, caduca: new Date(f.caduca).toISOString(), alcance: f.alcance, ...(f.resultado ? { resultado: f.resultado } : {}) };
}

/**
 * Propone uno o varios pasos: los valida TODOS antes de guardar nada y devuelve la propuesta. No ejecuta ninguno.
 * Lanza un fallo MCP si una acción no existe, sus datos no valen o la persona no tiene su permiso.
 */
export async function proponer(plugin: ServerPlugin, req: Request, sesion: SessionInfo | null, cfg: McpConfig, pedidos: McpPasoPedido[], soloPlugin: string | null = null): Promise<McpPropuesta> {
  if (!sesion) throw falloMcp(401, CODIGO_AUTOR, "Para proponer un cambio hace falta la sesión de una persona.");
  if (!esPersona(sesion)) throw falloMcp(403, CODIGO_AUTOR, "Una clave de máquina no puede proponer cambios: los aprueba una persona con su sesión.");
  const leidos = ZMcpProponer.safeParse({ pasos: pedidos });
  if (!leidos.success) throw falloMcp(400, CODIGO_PARAMS, zodMessage(leidos.error));
  const pasos = resuelve(plugin, cfg, soloPlugin, leidos.data.pasos);
  for (const [i, paso] of pasos.entries()) {
    const motivo = motivoEntrada(paso);
    if (motivo) throw falloMcp(400, CODIGO_PARAMS, `Paso ${i + 1}, «${paso.h.herramienta.name}»: ${motivo}.`);
  }
  let alcance = "";
  for (const [i, paso] of pasos.entries()) {
    const permiso = await autoriza(plugin, req, paso, sesion);
    if (!permiso.autorizada) throw falloMcp(permiso.status, CODIGO_AUTOR, `Paso ${i + 1}, «${paso.h.herramienta.name}»: ${permiso.motivo}`);
    if (i === 0) alcance = alcanceDe(req, permiso.state);
  }
  const vistos: McpPaso[] = [];
  for (const paso of pasos) {
    const antes = await leeAntes(plugin, req, paso);
    vistos.push({ accion: paso.h.herramienta.name, datos: paso.datos, resumen: resumenDe(paso, antes), delicada: paso.h.ficha?.delicada === true, antes, despues: despuesDe(paso, antes) });
  }
  const ahora = Date.now();
  const fila: McpPropuestaFila = {
    ipropuesta: crypto.randomUUID(),
    iusuario: sesion.id,
    alcance,
    pasos: vistos,
    huella: await huellaDe(vistos.map((p) => p.antes)),
    estado: MCP_ESTADO.pendiente,
    caduca: new Date(ahora + (cfg.propuestaMs ?? MCP_PROPUESTA_MS)).toISOString(),
    fhcre: new Date(ahora).toISOString(),
    fhresuelta: null,
    resultado: null,
  };
  await tabla(plugin).insertOne(fila as never);
  return vista(fila);
}

/** La propuesta de esa persona (la de otra persona no existe para ella). */
async function leePropia(plugin: ServerPlugin, id: string, sesion: SessionInfo | null): Promise<McpPropuestaFila | null> {
  if (!esPersona(sesion)) return null;
  const ctrl = tabla(plugin);
  const fila = await ctrl.selectOne(ctrl.entity.pojoFromPks([id]), undefined) as unknown as McpPropuestaFila | null;
  return fila && fila.iusuario === sesion.id ? fila : null;
}

/** Cambia el estado solo si sigue en el esperado (una sentencia: de dos a la vez, gana una). */
async function pasaA(plugin: ServerPlugin, id: string, de: string, a: string, extra: Partial<McpPropuestaFila> = {}): Promise<boolean> {
  const ctrl = tabla(plugin);
  const hecho = await ctrl.updateOneWhere(ctrl.entity.pojoFromPks([id], { estado: a, fhresuelta: new Date().toISOString(), ...extra }), { estado: de });
  return hecho !== null;
}

/** Ejecuta un paso por el router (la petición REST de la persona) o, si la acción no tiene ruta, por su herramienta. */
async function ejecutaPaso(plugin: ServerPlugin, req: Request, ctx: ServerCtx, paso: McpResuelto): Promise<{ ok: boolean; valor: unknown }> {
  const rest = peticionDePaso(plugin, req, paso);
  if (!rest || !plugin.router) return { ok: true, valor: await paso.h.ejecutar(paso.datos, ctx as McpCtx) };
  const res = await plugin.router.fetch(rest);
  const texto = await res.text();
  let valor: unknown = texto;
  try {
    valor = texto ? JSON.parse(texto) : null;
  } catch { /* la ruta contesta texto: se queda como texto */ }
  return { ok: res.ok, valor };
}

/** El motivo de un fallo, como texto. */
function motivoDe(valor: unknown): string {
  if (valor instanceof Error) return valor.message;
  if (esFalloMcp(valor)) return valor.mensaje;
  const error = valor && typeof valor === "object" ? (valor as Record<string, unknown>)["error"] : undefined;
  return typeof error === "string" ? error : textoResultado(valor) || "La acción falló.";
}

/** Ejecuta los pasos en orden y para en el primero que falla: lo hecho, hecho queda, y lo que falta se dice. */
async function ejecutaTodos(plugin: ServerPlugin, req: Request, ctx: ServerCtx, fila: McpPropuestaFila, pasos: McpResuelto[]): Promise<McpPasoResultado[]> {
  const out: McpPasoResultado[] = [];
  let parado = false;
  for (const [i, paso] of pasos.entries()) {
    const base = { accion: paso.h.herramienta.name, resumen: fila.pasos[i]?.resumen ?? "" };
    if (parado) {
      out.push({ ...base, estado: MCP_ESTADO_PASO.sinHacer });
      continue;
    }
    try {
      const { ok, valor } = await ejecutaPaso(plugin, req, ctx, paso);
      out.push(ok ? { ...base, estado: MCP_ESTADO_PASO.hecho, resultado: valor } : { ...base, estado: MCP_ESTADO_PASO.fallo, error: motivoDe(valor) });
      parado = !ok;
    } catch (err) {
      out.push({ ...base, estado: MCP_ESTADO_PASO.fallo, error: motivoDe(err) });
      parado = true;
    }
  }
  return out;
}

/** Una respuesta JSON de las rutas de propuestas. */
function responde(status: number, cuerpo: McpAprobacion | McpPropuesta | { error: string }): Response { return Response.json(cuerpo, { status }); }

/** La propuesta que no existe (o es de otra persona, que es lo mismo para quien pregunta). */
function noExiste(): Response { return responde(404, { error: "Esa propuesta no existe." }); }

/** `POST mcp/propuestas/{id}/aprobar`: la persona aprueba y, solo entonces, se ejecuta. */
export async function aprobar(plugin: ServerPlugin, cfg: McpConfig, input: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
  const id = input.params["id"] ?? "";
  const sesion = ctx.session ?? null;
  const fila = await leePropia(plugin, id, sesion);
  if (!fila || !sesion) return noExiste();
  const niega = (status: number, estado: string, motivo: string, error: string, efectos?: string[]): Response => responde(status, { id, estado, motivo, error, ...(efectos ? { efectos } : {}) });
  if (fila.estado !== MCP_ESTADO.pendiente) return niega(409, fila.estado, MCP_MOTIVO.estado, "Esta propuesta ya se resolvió.");
  if (Date.parse(fila.caduca) <= Date.now()) {
    await pasaA(plugin, id, MCP_ESTADO.pendiente, MCP_ESTADO.caducada);
    return niega(409, MCP_ESTADO.caducada, MCP_MOTIVO.caducada, "La propuesta caducó. Pídela otra vez.");
  }
  let pasos: McpResuelto[];
  try {
    pasos = resuelve(plugin, cfg, null, fila.pasos);
  } catch (err) {
    if (!esFalloMcp(err)) throw err;
    return niega(409, fila.estado, MCP_MOTIVO.sinAccion, err.mensaje);
  }
  const permisos = await Promise.all(pasos.map((p) => autoriza(plugin, input.request, p, sesion)));
  const negado = permisos.findIndex((p) => !p.autorizada);
  if (negado >= 0) return niega(403, fila.estado, MCP_MOTIVO.permiso, `No tienes permiso para: ${fila.pasos[negado]?.resumen ?? ""}`);
  if (alcanceDe(input.request, permisos[0]?.state ?? {}) !== fila.alcance) return niega(409, fila.estado, MCP_MOTIVO.alcance, "La propuesta se hizo en otra app o empresa.");
  const efectos = fila.pasos.filter((p) => p.delicada).map((p) => p.resumen);
  const confirmada = (input.body as { confirmar?: unknown } | undefined)?.confirmar === true;
  if (efectos.length && !confirmada) return niega(409, fila.estado, MCP_MOTIVO.confirmar, "Confirma otra vez: esto no se deshace solo.", efectos);
  const hoy = await Promise.all(pasos.map((p) => leeAntes(plugin, input.request, p)));
  if (await huellaDe(hoy) !== fila.huella) {
    await pasaA(plugin, id, MCP_ESTADO.pendiente, MCP_ESTADO.caducada);
    return niega(409, MCP_ESTADO.caducada, MCP_MOTIVO.cambio, "Lo que se iba a cambiar ya cambió. Pide la propuesta otra vez.");
  }
  if (!await pasaA(plugin, id, MCP_ESTADO.pendiente, MCP_ESTADO.ejecutando)) return niega(409, MCP_ESTADO.ejecutando, MCP_MOTIVO.estado, "Esta propuesta ya se está ejecutando.");
  const resultado = await ejecutaTodos(plugin, input.request, ctx, fila, pasos);
  const hechos = resultado.filter((r) => r.estado === MCP_ESTADO_PASO.hecho).length;
  const estado = hechos === resultado.length ? MCP_ESTADO.hecha : hechos ? MCP_ESTADO.aMedias : MCP_ESTADO.fallida;
  await pasaA(plugin, id, MCP_ESTADO.ejecutando, estado, { resultado });
  return responde(200, { id, estado, pasos: resultado });
}

/** `POST mcp/propuestas/{id}/descartar`: deja de valer sin ejecutar nada. */
export async function descartar(plugin: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
  const id = input.params["id"] ?? "";
  const fila = await leePropia(plugin, id, ctx.session ?? null);
  if (!fila) return noExiste();
  const hecho = await pasaA(plugin, id, MCP_ESTADO.pendiente, MCP_ESTADO.descartada);
  return hecho ? responde(200, { id, estado: MCP_ESTADO.descartada }) : responde(409, { id, estado: fila.estado, motivo: MCP_MOTIVO.estado, error: "Esta propuesta ya se resolvió." });
}

/** `GET mcp/propuestas/{id}`: la propuesta de la persona, con su estado y sus pasos. */
export async function verPropuesta(plugin: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
  const fila = await leePropia(plugin, input.params["id"] ?? "", ctx.session ?? null);
  return fila ? responde(200, vista(fila)) : noExiste();
}
