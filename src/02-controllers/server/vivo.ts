/**
 * vivo.ts — el AVISO en vivo de una entidad: lo que declara su JSON (`vivo`) y lo que sale al escribir.
 *
 * La entidad lo declara UNA vez, en su JSON, y de ahi sale todo:
 *
 * - La FORMA se comprueba con el molde Zod (`ZVivo`): lo que no encaja no arranca.
 * - El SENTIDO se comprueba al montar el controller (el server): una accion que no existe, un `lleva` con un campo
 *   que no existe o un aviso cuya accion no lleva permiso son ERRORES al arrancar, no sorpresas en produccion.
 * - Al ESCRIBIR, el aviso sale cuando la escritura ya quedo guardada (si la transaccion se deshace, no avisa) y lleva
 *   solo lo que la entidad declaro (`lleva`).
 * - En un lote hay UN aviso, con los ids de todos los registros.
 * - `si` compara la fila de antes con la de despues: si no cambio ninguno de esos campos, no se avisa (y no se relee
 *   la fila si la escritura ya la habia leido).
 *
 * Quien reparte los avisos es el canal (el socket): aqui solo se publican. Si a alguien le falla al avisar, la
 * escritura NO se deshace: se registra el error y se sigue.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/servidor.md
 */
import type { AvisoVivo, PublicadorAviso, VivoLeido } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZVivo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import type { Pojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";

/** Las acciones de lectura de una entidad (las unicas que se pueden pedir por el socket). */
const READ_ACTIONS: readonly string[] = ["get", "list", "query"];
/** Las acciones que avisan al escribir (una escritura en lote avisa una vez, con todos sus ids). */
const WRITE_ACTIONS: readonly string[] = ["post", "put", "delete"];
/** La seguridad EFECTIVA de una accion (la del controller): dice si el aviso lleva permiso o no. */
export type SecurityOf = (accion: string) => { permissions: boolean };
/** Una fila escrita y la que habia antes (la que se necesita para el `si`: solo si cambio, avisa). */
export type NoticeRow = { row: Pojo; before: Pojo | null };

/** Los suscriptores del canal en vivo (los que reparten los avisos). */
const suscriptores = new Set<PublicadorAviso>();
/** Los avisos que esperan a que su transaccion se confirme (si se deshace, no avisan). */
const pendientes = new WeakMap<object, AvisoVivo[]>();
/** Las transacciones que DER abre: de ellas sabemos cuando se confirman (y cuando se deshacen). */
const transacciones = new WeakSet<object>();

/** Dos valores de una fila son el mismo (los motores devuelven los numeros como texto). */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || a === undefined || b === null || b === undefined) return false;
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na === nb;
  return String(a) === String(b);
}

/** Los valores de una fila, como objeto plano. */
function valuesOf(row: Pojo): Record<string, unknown> {
  return (row.toJSON() ?? {}) as Record<string, unknown>;
}

/** El id de una fila (sus llaves, separadas por `/`). */
function idOf(row: Pojo): string {
  return row.pkValues().map((v) => String(v ?? "")).join("/");
}

/** Los campos que viajan en el aviso (`lleva`), tal como quedaron en la fila. */
function payloadOf(fields: readonly string[], row: Pojo): Record<string, unknown> {
  const values = valuesOf(row);
  const out: Record<string, unknown> = {};
  for (const field of fields) out[field] = values[field];
  return out;
}

/** Cambio alguno de los campos de `si` entre la fila de antes y la de despues. */
function changedIn(fields: readonly string[], item: NoticeRow): boolean {
  if (!item.before) return true;
  const before = valuesOf(item.before);
  const after = valuesOf(item.row);
  return fields.some((field) => !sameValue(before[field], after[field]));
}

/**
 * Valida lo que la entidad declara en `vivo` y devuelve la declaracion ya comprobada (`null` si no declara nada).
 *
 * Lanza con un mensaje que dice la entidad, el dato y lo que sobra: estos errores salen AL ARRANCAR (al montar el
 * controller), nunca en medio de una escritura.
 *
 * - `lee`: solo acciones de lectura que existen (`get`, `list`, `query`).
 * - `ve`: la accion que hay que poder hacer para recibir el aviso (por defecto, `get`).
 * - `avisa`: la accion que avisa (`post`, `put`, `delete` o un endpoint propio) y los campos que lleva (`lleva`, `si`).
 * - `notifica`: el momento en que se notifica (tiene que avisar de algo) y la accion que lo protege.
 * - El aviso necesita PERMISO: la accion que lo protege no puede ser publica (si lo fuera, el aviso llegaria a todos).
 */
export function validateVivo(entity: Entity<any>): VivoLeido | null {
  const declarado = entity.def.vivo;
  if (!declarado) return null;
  const parse = ZVivo.safeParse(declarado);
  if (!parse.success) throw new Error(`"${entity.name}": vivo no cumple el molde: ${zodMessage(parse.error)}`);
  const vivo = parse.data;
  const endpoints = Object.keys(entity.endpoints);
  for (const accion of vivo.lee ?? []) {
    if (!READ_ACTIONS.includes(accion)) throw new Error(`"${entity.name}": vivo.lee: la acción "${accion}" no existe (las lecturas son: ${READ_ACTIONS.join(", ")})`);
  }
  const ve = vivo.ve ?? "get";
  if (!READ_ACTIONS.includes(ve) && !endpoints.includes(ve)) throw new Error(`"${entity.name}": vivo.ve: la acción "${ve}" no existe en la entidad`);
  for (const [accion, conf] of Object.entries(vivo.avisa ?? {})) {
    if (!WRITE_ACTIONS.includes(accion) && !endpoints.includes(accion)) throw new Error(`"${entity.name}": vivo.avisa: la acción "${accion}" no existe (las que avisan son: ${WRITE_ACTIONS.join(", ")})`);
    for (const field of [...(conf.lleva ?? []), ...(conf.si ?? [])]) {
      if (!entity.meta.columns[field]) throw new Error(`"${entity.name}": vivo.avisa.${accion}: el campo "${field}" no existe en la entidad`);
    }
  }
  for (const notificacion of vivo.notifica ?? []) {
    const cuando = notificacion.cuando;
    if (!cuando) continue;
    if (!vivo.avisa?.[cuando]) throw new Error(`"${entity.name}": vivo.notifica: el momento "${cuando}" no avisa de nada (no está en vivo.avisa)`);
    const protege = notificacion.ve ?? ve;
    if (!READ_ACTIONS.includes(protege) && !endpoints.includes(protege)) throw new Error(`"${entity.name}": vivo.notifica: la acción "${protege}" no existe en la entidad`);
  }
  return vivo;
}

/**
 * El aviso necesita PERMISO: la accion que lo protege no puede ser publica (si lo fuera, el aviso llegaria a todos).
 *
 * Lo comprueba el server al montar el router (arrancar el server), con la seguridad EFECTIVA de cada accion.
 */
export function validateVivoPermission(entity: Entity<any>, vivo: VivoLeido | null, securityOf: SecurityOf): void {
  if (!vivo?.avisa && !vivo?.notifica) return;
  const ve = vivo.ve ?? "get";
  for (const accion of [ve, ...(vivo.notifica ?? []).map((n) => n.ve ?? ve)]) {
    if (!securityOf(accion).permissions) throw new Error(`"${entity.name}": vivo.ve: la acción "${accion}" es pública: un aviso sin permiso llegaría a todos`);
  }
}

/**
 * El aviso de una escritura: que cambio, que id y lo que viaja (`lleva`).
 *
 * - Con `si`, solo avisan las filas en las que cambio alguno de esos campos (comparando la de antes con la de despues).
 * - Una escritura suelta lleva `id`; una en lote lleva `ids` (todos los registros, en un solo aviso).
 * - Sin `lleva`, el aviso solo dice la entidad, la accion y el id.
 */
export function buildNotice(entity: Entity<any>, vivo: VivoLeido, accion: string, rows: NoticeRow[]): AvisoVivo | null {
  const conf = vivo.avisa?.[accion];
  if (!conf) return null;
  const fields = conf.si ?? [];
  const changes = fields.length ? rows.filter((f) => changedIn(fields, f)) : rows;
  const first = changes[0];
  if (!first) return null;
  const aviso: AvisoVivo = { entidad: entity.plural, accion, ve: vivo.ve ?? "get" };
  const payload = conf.lleva ?? [];
  if (changes.length === 1) {
    aviso.id = idOf(first.row);
    if (payload.length) aviso.lleva = payloadOf(payload, first.row);
  } else {
    aviso.ids = changes.map((f) => idOf(f.row));
    if (payload.length) aviso.lleva = changes.map((f) => payloadOf(payload, f.row));
  }
  if (vivo.sala?.length) aviso.sala = [...vivo.sala];
  return aviso;
}

/** Suscribe al canal en vivo (quien reparte los avisos). Devuelve la funcion para dejar de recibir. */
export function subscribeNotices(fn: PublicadorAviso): () => void {
  suscriptores.add(fn);
  return () => {
    suscriptores.delete(fn);
  };
}

/**
 * Publica los avisos en el canal. Si a un suscriptor le falla, se registra el error y se sigue con los demas: la
 * escritura ya quedo guardada y no se deshace por avisar mal.
 */
export async function publishNotices(notices: readonly AvisoVivo[]): Promise<void> {
  for (const aviso of notices) {
    for (const fn of [...suscriptores]) {
      try {
        await fn(aviso);
      } catch (err) {
        console.error(`[vivo] no se pudo avisar de "${aviso.entidad}": ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
}

/**
 * Encola un aviso hasta que su transaccion se confirme (si se deshace, no avisa).
 *
 * Si el ejecutor no es una transaccion que DER abre (una que abrio el consumidor por su cuenta), no hay quien
 * confirme el aviso: se publica de inmediato, para no perderlo.
 */
export async function enqueueNotice(exec: object, aviso: AvisoVivo): Promise<void> {
  if (!transacciones.has(exec)) {
    await publishNotices([aviso]);
    return;
  }
  const pending = pendientes.get(exec) ?? [];
  pending.push(aviso);
  pendientes.set(exec, pending);
}

/** La transaccion es de las que DER abre: sus avisos esperan a que se confirme. */
export function registrarTransaccion(exec: object): void {
  transacciones.add(exec);
}

/** Publica los avisos que esperaban a una transaccion ya confirmada. */
export async function flushPendingNotices(exec: object | undefined): Promise<void> {
  if (!exec) return;
  const pending = pendientes.get(exec);
  if (!pending?.length) return;
  pendientes.delete(exec);
  await publishNotices(pending);
}
