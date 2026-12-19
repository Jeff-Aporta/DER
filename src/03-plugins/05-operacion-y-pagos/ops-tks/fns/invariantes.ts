/**
 * invariantes.ts — los CASOS BASE de inconsistencia del plugin de tiquetes (el catálogo de invariantes de DER).
 *
 * Cada función mira UN caso sobre las filas que le dan y devuelve las VIOLACIONES: el detector NO repara,
 * solo observa y reporta. Las filas las trae el inspector (`agents/scripts/auditoria/invariantes.ts`), que las lee de la
 * base de datos de la app; aquí no hay SQL ni escritura (nunca se mueve un tiquete de estado ni se toca un historial).
 *
 * - `tk-estado-valido`: `ops_tks.estado` ∈ los estados que admite su tipo; y si es un estado de cierre, `bfinalizado=1`.
 * - `tk-cerrado-con-tareas-abiertas`: un tiquete cerrado no tiene pendientes sin hacer.
 * - `tk-historial-completo`: todo cambio de estado tiene su fila en `ops_tks_eventos` con su `estadoAnterior`.
 *
 * El catálogo de estados es el que declara la app: la fila de `ops_tks_tipos` (sus `estados` y sus `cierran`).
 * Si el tipo no declara, se usan los de fábrica (`ESTADOS_TK` y `ESTADOS_CIERRE_TK`): un estado que no está en
 * ninguno de los dos catálogos es un estado huérfano (un typo o un estado que se cambió sin migrar).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import type { ViolacionInvariante } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { EventoTk, Tk, TipoTkFila } from "../schemas.ts";
import { ESTADOS_CIERRE_TK, ESTADOS_TK } from "../schemas.ts";
import { normalizaEstado } from "./normas.ts";

/** El caso: el estado del tiquete es del catálogo y el cierre lleva su marca. */
const CASO_ESTADO = "tk-estado-valido";

/** El caso: un tiquete cerrado no tiene tareas abiertas. */
const CASO_TAREAS = "tk-cerrado-con-tareas-abiertas";

/** El caso: todo cambio de estado tiene su fila en el historial. */
const CASO_HISTORIAL = "tk-historial-completo";

/** La empresa global (la fila de tipos que aplica a todas). */
const EMPRESA_GLOBAL = "*";

/** La clase de evento que registra un cambio de estado. */
const CLASE_ESTADO = "estado";

/** La clase de evento que registra el alta. */
const CLASE_CREADO = "creado";

/** El tipo de un tiquete (el suyo o, si no hay, el global). */
function tipoDe(tk: Tk, tipos: TipoTkFila[]): TipoTkFila | null {
  const empresa = tk.iempresa ?? "";
  const propio = tipos.find((tipo) => tipo.tipo === tk.tipo && tipo.iempresa === empresa);
  if (propio) return propio;
  return tipos.find((tipo) => tipo.tipo === tk.tipo && tipo.iempresa === EMPRESA_GLOBAL) ?? null;
}

/** Los estados que admite el tiquete (los de su tipo y los de fábrica). */
function estadosPermitidos(tipo: TipoTkFila | null): Set<string> {
  const estados = new Set<string>(ESTADOS_TK.map((e) => normalizaEstado(e)));
  for (const estado of tipo?.estados ?? []) estados.add(normalizaEstado(estado));
  return estados;
}

/** Los estados que cierran el tiquete (los de su tipo y los de fábrica). */
function estadosDeCierre(tipo: TipoTkFila | null): Set<string> {
  const estados = new Set<string>(ESTADOS_CIERRE_TK.map((e) => normalizaEstado(e)));
  for (const estado of tipo?.cierran ?? []) estados.add(normalizaEstado(estado));
  return estados;
}

/**
 * `tk-estado-valido`: `ops_tks.estado` ∈ los estados que admite su tipo; y si ∈ estados de cierre, `bfinalizado=1`.
 *
 * La acción segura es REPORTAR Y MARCAR: la marca derivada es `bfinalizado` (nunca se mueve el tiquete de estado).
 *
 * @param tks Las filas de `ops_tks`.
 * @param tipos Las filas de `ops_tks_tipos` (el catálogo de estados de la empresa).
 * @returns Las violaciones encontradas (vacío si los estados están sanos).
 */
export function tkEstadoValido(tks: Tk[], tipos: TipoTkFila[]): ViolacionInvariante[] {
  const salida: ViolacionInvariante[] = [];
  for (const tk of tks) {
    const tipo = tipoDe(tk, tipos);
    const estado = normalizaEstado(String(tk.estado ?? ""));
    if (!estadosPermitidos(tipo).has(estado)) {
      salida.push({ caso: CASO_ESTADO, objeto: tk.id, detalle: `estado '${estado}' fuera del catálogo del tipo '${tk.tipo}'` });
      continue;
    }
    if (estadosDeCierre(tipo).has(estado) && !tk.bfinalizado) {
      salida.push({ caso: CASO_ESTADO, objeto: tk.id, detalle: `estado de cierre '${estado}' sin la marca derivada (bfinalizado)` });
    }
  }
  return salida;
}

/**
 * `tk-cerrado-con-tareas-abiertas`: un tiquete en estado de cierre no tiene pendientes sin hacer.
 *
 * @param tks Las filas de `ops_tks`.
 * @param tipos Las filas de `ops_tks_tipos` (el catálogo de estados de la empresa).
 * @returns Las violaciones encontradas (vacío si los cierres están sanos).
 */
export function tkCerradoConTareasAbiertas(tks: Tk[], tipos: TipoTkFila[]): ViolacionInvariante[] {
  const salida: ViolacionInvariante[] = [];
  for (const tk of tks) {
    const tipo = tipoDe(tk, tipos);
    const estado = normalizaEstado(String(tk.estado ?? ""));
    if (!estadosDeCierre(tipo).has(estado)) continue;
    const abiertas = (tk.jtodo ?? []).filter((pendiente) => !pendiente.hecho);
    if (abiertas.length) {
      salida.push({ caso: CASO_TAREAS, objeto: tk.id, detalle: `tiquete cerrado en '${estado}' con ${abiertas.length} tarea(s) abierta(s)` });
    }
  }
  return salida;
}

/**
 * `tk-historial-completo`: cada cambio de `ops_tks.estado` tiene fila en `ops_tks_eventos` con su `estadoAnterior`.
 *
 * Dos mitades del mismo caso: todo evento de clase `estado` guarda el estado anterior, y todo tiquete cuyo
 * estado ya no es el del alta tiene al menos un evento de clase `estado`.
 *
 * @param tks Las filas de `ops_tks`.
 * @param eventos Las filas de `ops_tks_eventos` (el historial).
 * @returns Las violaciones encontradas (vacío si el historial está sano).
 */
export function tkHistorialCompleto(tks: Tk[], eventos: EventoTk[]): ViolacionInvariante[] {
  const salida: ViolacionInvariante[] = [];
  const porTiquete = new Map<string, EventoTk[]>();
  for (const evento of eventos) {
    const lista = porTiquete.get(evento.itk) ?? [];
    lista.push(evento);
    porTiquete.set(evento.itk, lista);
    if (evento.clase !== CLASE_ESTADO) continue;
    if (!evento.estadoAnterior) {
      salida.push({ caso: CASO_HISTORIAL, objeto: `${evento.itk}#${evento.id}`, detalle: "cambio de estado sin el estado anterior en el historial" });
    }
  }
  for (const tk of tks) {
    const lista = porTiquete.get(tk.id) ?? [];
    const inicial = lista.find((evento) => evento.clase === CLASE_CREADO);
    const estadoInicial = normalizaEstado(String(inicial?.estado ?? "POR_HACER"));
    if (normalizaEstado(String(tk.estado ?? "")) === estadoInicial) continue;
    const hay = lista.some((evento) => evento.clase === CLASE_ESTADO);
    if (!hay) {
      salida.push({ caso: CASO_HISTORIAL, objeto: tk.id, detalle: `estado '${tk.estado}' sin fila de cambio de estado en el historial` });
    }
  }
  return salida;
}
