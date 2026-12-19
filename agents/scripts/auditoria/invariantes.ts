#!/usr/bin/env -S deno run -A
/**
 * invariantes.ts — el INSPECTOR del catálogo de invariantes de DER: mira los casos base de inconsistencia contra una
 * base de datos y dice cuáles están OK y cuáles están ROTOS (con su detalle y su evidencia).
 *
 * El INSPECTOR no repara: solo observa y reporta. La única excepción son los dos casos marcados «reportar y marcar»,
 * que solo tocan campos DERIVADOS (`fh_pago` del pago y `bfinalizado` del tiquete): nunca un saldo, una numeración ni
 * un historial. Marcar es opt-in (`--marcar`) y nunca se hace solo.
 *
 * El mecanismo PERIÓDICO (cada cuánto se comprueba, la reconfirmación a 1 min y a 2 min, el reporte al sistema de
 * errores y el despertar del admin) NO es de este script: lo construye el sistema de salud del kit ISWC (contexto
 * `consistencia`), que corre la suite de `agents/salud/der.json`. Este script es el COMANDO de esa suite: sale con
 * código 0 si el caso está sano y con código 1 si está roto (el runner de salud reconfirma y luego reporta).
 *
 * Uso:
 *   deno run -A agents/scripts/auditoria/invariantes.ts --sqlite datos/app.sqlite --todos
 *   deno run -A agents/scripts/auditoria/invariantes.ts --sqlite datos/app.sqlite --caso pago-en-mapa
 *
 * La base de datos se abre de SOLO LECTURA (salvo `--marcar`). Si no se dice `--sqlite`, se usa `DER_DB`.
 */
import { DatabaseSync } from "node:sqlite";
import type { ViolacionInvariante } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { errorAbiertoSinDueno } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/invariantes.ts";
import { embeddingUnaFilaPorRef } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/fns/invariantes.ts";
import { tkCerradoConTareasAbiertas, tkEstadoValido, tkHistorialCompleto } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/invariantes.ts";
import { pagoAbiertoObsoleto, pagoAprobadoConFecha, pagoAprobadoSinPedido, pagoEnMapa, pagoTransicionLegal } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/fns/invariantes.ts";
import type { EventoPago, IntentoPago } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/schemas.ts";
import type { EventoTk, Tk, TipoTkFila } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/schemas.ts";
import type { FilaCacheInvariante } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/schemas.ts";
import type { FilaErrorInvariante } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";

/** Los nombres que puede tener cada tabla (la de hoy y las viejas: el inspector las encuentra sola). */
const TABLA_INTENTOS = ["pag_intentos", "pagos_intentos"];
const TABLA_EVENTOS_PAGO = ["pag_eventos", "pagos_eventos"];
const TABLA_TKS = ["ops_tks", "tiquetes_tiquetes"];
const TABLA_TIPOS_TK = ["ops_tks_tipos", "tiquetes_tipos"];
const TABLA_EVENTOS_TK = ["ops_tks_eventos", "tiquetes_eventos"];
const TABLA_ERRORES = ["sis_errores", "ops_errores", "errores"];
const TABLA_CACHE = ["dat_embeddings_cache"];

/** El contexto de una comprobación: la base de datos (de solo lectura) y el reloj. */
type Contexto = { db: DatabaseSync; ahoraMs: number };

/** El veredicto de un caso: si está sano, qué se rompió y cuánto tardó. */
export type VeredictoCaso = { caso: string; ok: boolean; evaluable: boolean; detalle: string; violaciones: ViolacionInvariante[]; duracionMs: number };

/** Un caso del catálogo: qué mira, cómo lo mira y qué se puede hacer (la acción segura). */
export type CasoInvariante = { caso: string; descripcion: string; accion: string; tablas: string[][]; comprobar: (ctx: Contexto) => ViolacionInvariante[] };

/** Opción de la CLI (`--clave valor` o `--clave`). */
function opcion(nombre: string): string | undefined {
  const i = Deno.args.indexOf(`--${nombre}`);
  if (i < 0) return undefined;
  const valor = Deno.args[i + 1];
  if (valor === undefined || valor.startsWith("--")) return "";
  return valor;
}

/** ¿Está el flag puesto? */
function puesto(nombre: string): boolean { return Deno.args.includes(`--${nombre}`); }

/** El valor de una columna JSON (si no es JSON, el valor tal cual). */
function json<T>(valor: unknown): T | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor !== "string") return valor as T;
  try {
    return JSON.parse(valor) as T;
  } catch {
    return null;
  }
}

/** La tabla que existe de las candidatas (null si ninguna: el caso no es evaluable). */
function tablaDe(ctx: Contexto, candidatas: string[]): string | null {
  for (const tabla of candidatas) {
    const fila = ctx.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?").get(tabla);
    if (fila) return tabla;
  }
  return null;
}

/** Las filas de una tabla (vacía si la tabla no existe). */
function filas(ctx: Contexto, candidatas: string[]): Record<string, unknown>[] {
  const tabla = tablaDe(ctx, candidatas);
  if (!tabla) return [];
  return ctx.db.prepare(`SELECT * FROM "${tabla}"`).all() as Record<string, unknown>[];
}

/** Los intentos de pago (de `pag_intentos`). */
function intentos(ctx: Contexto): IntentoPago[] {
  return filas(ctx, TABLA_INTENTOS) as unknown as IntentoPago[];
}

/** Los eventos de pago (de `pag_eventos`). */
function eventosPago(ctx: Contexto): EventoPago[] {
  return filas(ctx, TABLA_EVENTOS_PAGO) as unknown as EventoPago[];
}

/** Los tiquetes (de `ops_tks`), con su lista de pendientes y su marca de cierre leídas. */
function tks(ctx: Contexto): Tk[] {
  const crudas = filas(ctx, TABLA_TKS);
  return crudas.map((fila) => ({
    ...fila,
    jtodo: json(fila["jtodo"]),
    bfinalizado: Boolean(fila["bfinalizado"]),
  })) as unknown as Tk[];
}

/** Los tipos de tiquete (de `ops_tks_tipos`): el catálogo de estados de la empresa. */
function tiposTk(ctx: Contexto): TipoTkFila[] {
  return filas(ctx, TABLA_TIPOS_TK) as unknown as TipoTkFila[];
}

/** Los eventos de tiquete (de `ops_tks_eventos`): el historial. */
function eventosTk(ctx: Contexto): EventoTk[] {
  return filas(ctx, TABLA_EVENTOS_TK) as unknown as EventoTk[];
}

/** Los errores de la cola (de `sis_errores`). */
function errores(ctx: Contexto): FilaErrorInvariante[] {
  const crudas = filas(ctx, TABLA_ERRORES);
  return crudas.map((fila) => ({
    ierror: String(fila["ierror"] ?? ""),
    estado: String(fila["estado"] ?? ""),
    asignado_a: fila["asignado_a"] === null || fila["asignado_a"] === undefined ? null : String(fila["asignado_a"]),
    fasignado: fila["fasignado"] === null || fila["fasignado"] === undefined ? null : String(fila["fasignado"]),
    resuelto_por: fila["resuelto_por"] === null || fila["resuelto_por"] === undefined ? null : String(fila["resuelto_por"]),
    fhresuelto: fila["fhresuelto"] === null || fila["fhresuelto"] === undefined ? null : String(fila["fhresuelto"]),
  }));
}

/** Las filas de la caché de embeddings (de `dat_embeddings_cache`). */
function cache(ctx: Contexto): FilaCacheInvariante[] {
  return filas(ctx, TABLA_CACHE).map((fila) => ({
    modelo: String(fila["modelo"] ?? ""),
    dims: Number(fila["dims"] ?? 0),
    tipo: String(fila["tipo"] ?? ""),
    entidad: String(fila["entidad"] ?? ""),
    id: String(fila["id"] ?? ""),
  }));
}

/** El CATÁLOGO de casos base de DER (los que vigila el inspector). */
export const CASOS: CasoInvariante[] = [
  {
    caso: "pago-en-mapa",
    descripcion: "Todo estado de pag_intentos es del catálogo y tiene su par en el mapa canónico",
    accion: "reportar",
    tablas: [TABLA_INTENTOS],
    comprobar: (ctx) => pagoEnMapa(intentos(ctx)),
  },
  {
    caso: "pago-transicion-legal",
    descripcion: "Todo (estadoAnterior, estado) de pag_eventos está en la tabla canónica de transiciones",
    accion: "reportar",
    tablas: [TABLA_EVENTOS_PAGO],
    comprobar: (ctx) => pagoTransicionLegal(eventosPago(ctx)),
  },
  {
    caso: "pago-aprobado-con-fecha",
    descripcion: "El pago aprobado tiene fecha de pago y transacción; el intento abierto no tiene fecha",
    accion: "reportar y marcar (limpiar fh_pago)",
    tablas: [TABLA_INTENTOS],
    comprobar: (ctx) => pagoAprobadoConFecha(intentos(ctx)),
  },
  {
    caso: "pago-aprobado-sin-pedido",
    descripcion: "El pago aprobado referencia un tiquete que existe",
    accion: "reportar",
    tablas: [TABLA_INTENTOS, TABLA_TKS],
    comprobar: (ctx) => pagoAprobadoSinPedido(intentos(ctx), tks(ctx).map((tk) => ({ id: tk.id }))),
  },
  {
    caso: "pago-abierto-obsoleto",
    descripcion: "El intento abierto (pendiente/en_verificacion) no lleva más de 72 h sin moverse",
    accion: "reportar",
    tablas: [TABLA_INTENTOS],
    comprobar: (ctx) => pagoAbiertoObsoleto(intentos(ctx), ctx.ahoraMs),
  },
  {
    caso: "tk-estado-valido",
    descripcion: "El estado del tiquete es del catálogo de su tipo y el cierre lleva su marca",
    accion: "reportar y marcar (marcar bfinalizado)",
    tablas: [TABLA_TKS],
    comprobar: (ctx) => tkEstadoValido(tks(ctx), tiposTk(ctx)),
  },
  {
    caso: "tk-cerrado-con-tareas-abiertas",
    descripcion: "El tiquete cerrado no tiene tareas abiertas",
    accion: "reportar",
    tablas: [TABLA_TKS],
    comprobar: (ctx) => tkCerradoConTareasAbiertas(tks(ctx), tiposTk(ctx)),
  },
  {
    caso: "tk-historial-completo",
    descripcion: "Todo cambio de estado del tiquete tiene su fila en el historial con su estado anterior",
    accion: "reportar",
    tablas: [TABLA_TKS],
    comprobar: (ctx) => tkHistorialCompleto(tks(ctx), eventosTk(ctx)),
  },
  {
    caso: "error-abierto-sin-dueno",
    descripcion: "El error asignado tiene dueño y fecha; el error resuelto tiene fecha y responsable",
    accion: "reportar",
    tablas: [TABLA_ERRORES],
    comprobar: (ctx) => errorAbiertoSinDueno(errores(ctx)),
  },
  {
    caso: "embedding-una-fila-por-ref",
    descripcion: "La caché de embeddings tiene una sola fila por referencia",
    accion: "reportar",
    tablas: [TABLA_CACHE],
    comprobar: (ctx) => embeddingUnaFilaPorRef(cache(ctx)),
  },
];

/** El caso del catálogo por su nombre (null si no existe). */
export function casoPorNombre(nombre: string): CasoInvariante | null {
  return CASOS.find((caso) => caso.caso === nombre) ?? null;
}

/**
 * Comprueba un caso contra la base de datos y devuelve su veredicto.
 *
 * @param caso El nombre del caso (el del catálogo).
 * @param db La base de datos (de solo lectura, salvo que se marque).
 * @param ahoraMs El reloj (epoch en milisegundos): lo inyecta el que llama.
 * @returns El veredicto del caso (ok si no hay violaciones).
 */
export function comprobarCaso(caso: string, db: DatabaseSync, ahoraMs: number): VeredictoCaso {
  const definicion = casoPorNombre(caso);
  const inicio = Date.now();
  if (!definicion) {
    return { caso, ok: false, evaluable: false, detalle: `caso desconocido: ${caso}`, violaciones: [], duracionMs: Date.now() - inicio };
  }
  const ctx: Contexto = { db, ahoraMs };
  const faltan: string[] = [];
  for (const candidatas of definicion.tablas) {
    if (!tablaDe(ctx, candidatas)) faltan.push(candidatas.join(" | "));
  }
  if (faltan.length) {
    return { caso, ok: true, evaluable: false, detalle: `no evaluable (sin ${faltan.join(", ")})`, violaciones: [], duracionMs: Date.now() - inicio };
  }
  const violaciones = definicion.comprobar(ctx);
  const duracionMs = Date.now() - inicio;
  const detalle = violaciones.length ? `${violaciones.length} violación(es)` : "sin violaciones";
  return { caso, ok: violaciones.length === 0, evaluable: true, detalle, violaciones, duracionMs };
}

/** Marca los campos DERIVADOS de los casos «reportar y marcar» (nunca un saldo, una numeración ni un historial). */
export function marcar(ctx: Contexto, veredictos: VeredictoCaso[]): number {
  let marcados = 0;
  for (const veredicto of veredictos) {
    if (veredicto.ok || !veredicto.evaluable) continue;
    if (veredicto.caso === "pago-aprobado-con-fecha") {
      const tabla = tablaDe(ctx, TABLA_INTENTOS);
      if (!tabla) continue;
      const cambio = ctx.db.prepare(`UPDATE "${tabla}" SET fh_pago = NULL WHERE fh_pago IS NOT NULL AND estado IN ('pendiente','en_verificacion')`).run();
      marcados += Number(cambio.changes ?? 0);
      continue;
    }
    if (veredicto.caso === "tk-estado-valido") {
      const tabla = tablaDe(ctx, TABLA_TKS);
      if (!tabla) continue;
      const cambio = ctx.db.prepare(`UPDATE "${tabla}" SET bfinalizado = 1 WHERE bfinalizado = 0 AND estado IN ('FINALIZADO','ENTREGADO','CERRADO','CANCELADO')`).run();
      marcados += Number(cambio.changes ?? 0);
    }
  }
  return marcados;
}

/** El admin de la suite (lo declara la suite de la API: el destino del reporte). */
export function adminDe(rutaSuite: string): string {
  try {
    const crudo = JSON.parse(Deno.readTextFileSync(rutaSuite)) as { admin?: string };
    return crudo.admin ?? "";
  } catch {
    return "";
  }
}

/** La ruta de la suite (la que dice la CLI o la de por defecto). */
function rutaSuite(): string {
  const dada = opcion("suite");
  if (dada) return dada;
  return "agents/salud/der.json";
}

/** Imprime el veredicto de un caso. */
function imprime(veredicto: VeredictoCaso, admin: string): void {
  const marca = !veredicto.evaluable ? "N/A " : veredicto.ok ? "OK  " : "ROTO";
  console.log(`  ${marca}  ${veredicto.caso.padEnd(30)} ${String(veredicto.duracionMs).padStart(5)} ms  ${veredicto.detalle}`);
  for (const violacion of veredicto.violaciones) {
    const destino = admin ? ` · admin: ${admin}` : "";
    console.log(`        · ${violacion.objeto}: ${violacion.detalle}${destino}`);
  }
}

/** La ayuda del inspector (qué mira y cómo se usa). */
function ayuda(): void {
  console.log(`[invariantes] el inspector del catálogo de invariantes de DER (${CASOS.length} casos base).

Uso:
  deno run -A agents/scripts/auditoria/invariantes.ts [--sqlite <ruta>] [--caso <nombre>]... [--todos] [--marcar]

  --sqlite <ruta>   la base de datos que se vigila (si no, se usa la variable DER_DB)
  --caso <nombre>   comprueba solo ese caso (se puede repetir)
  --todos           comprueba todos los casos (es lo de por defecto)
  --marcar          marca los campos DERIVADOS de los casos «reportar y marcar» (fh_pago y bfinalizado)

Salida: 0 si todo está sano · 1 si hay algún caso roto · 2 si no se puede comprobar (falta la base de datos).

Casos: ${CASOS.map((caso) => caso.caso).join(", ")}`);}

/** El programa (la CLI del inspector). */
function main(): number {
  if (puesto("ayuda")) {
    ayuda();
    return 0;
  }
  const ruta = opcion("sqlite") ?? Deno.env.get("DER_DB") ?? "";
  if (!ruta) {
    console.error("[invariantes] falta la base de datos: pasa --sqlite <ruta> o pon DER_DB");
    return 2;
  }
  const marcados = puesto("marcar");
  const db = new DatabaseSync(ruta, { readOnly: !marcados });
  const ctx: Contexto = { db, ahoraMs: Date.now() };
  const admin = adminDe(rutaSuite());
  const pedidos = Deno.args.reduce((lista: string[], arg, i) => {
    if (arg !== "--caso") return lista;
    const valor = Deno.args[i + 1];
    return valor && !valor.startsWith("--") ? [...lista, valor] : lista;
  }, []);
  const chosen = pedidos.length ? CASOS.filter((caso) => pedidos.includes(caso.caso)) : CASOS;
  if (!chosen.length) {
    console.error(`[invariantes] ningún caso pedido (los del catálogo: ${CASOS.map((caso) => caso.caso).join(", ")})`);
    db.close();
    return 2;
  }
  console.log(`[invariantes] ${chosen.length} caso(s) · base: ${ruta}${admin ? ` · admin: ${admin}` : ""}`);
  const veredictos: VeredictoCaso[] = [];
  const inicio = Date.now();
  for (const caso of chosen) {
    const veredicto = comprobarCaso(caso.caso, db, ctx.ahoraMs);
    veredictos.push(veredicto);
    imprime(veredicto, admin);
  }
  const total = Date.now() - inicio;
  const rotos = veredictos.filter((veredicto) => veredicto.evaluable && !veredicto.ok).length;
  const sinEvaluar = veredictos.filter((veredicto) => !veredicto.evaluable).length;
  let marcadosHechos = 0;
  if (marcados) marcadosHechos = marcar(ctx, veredictos);
  db.close();
  console.log(`[invariantes] ${veredictos.length - rotos - sinEvaluar} OK · ${rotos} roto(s) · ${sinEvaluar} no evaluable(s) · ${total} ms`);
  if (marcadosHechos) console.log(`[invariantes] ${marcadosHechos} campo(s) derivado(s) marcado(s)`);
  return rotos > 0 ? 1 : 0;
}

if (import.meta.main) {
  Deno.exit(main());
}
