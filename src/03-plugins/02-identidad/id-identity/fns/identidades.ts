/**
 * fns/identidades.ts (plugin de identidad) — con qué se reconoce a una persona en cada canal (`id_identidades`) y las
 * invitaciones de un solo uso que enlazan a quien oculta su teléfono (`id_invitaciones`).
 *
 * La llave de una identidad es su canal y su valor: la base no deja que sea de dos personas. Una sin verificar cede ante
 * quien la demuestre; una verificada no se le quita a nadie.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md
 */
import type { Kysely } from "kysely";
import { HttpError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { firmarHmac, randomId } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { CanjeInput, Identidad, IdentidadInput, InvitacionCreada, InvitacionInput } from "../schemas.ts";
import { ZCanjeInput, ZIdentidadInput, ZInvitacionInput } from "../schemas.ts";
import { dispositivoDe, marcaDeTiempo } from "./index.ts";
import { registrarEvento, state } from "./servidor.ts";

/** Letras del código de invitación: sin las que se confunden al leerlas (0, O, 1, I, L). */
const LETRAS_CODIGO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
/** Largo del código de invitación (unos 49 bits: no se adivina en 48 horas). */
const LARGO_CODIGO = 10;

/** La llave de una identidad. */
function llaveDe(canal: string, valor: string): string { return `${canal}:${valor}`; }

/** Una fila como la ve quien consulta. */
function identidadDe(f: Record<string, unknown>): Identidad { return { iusuario: String(f["iusuario"]), canal: String(f["canal"]), valor: String(f["valor"]), cuenta: f["cuenta"] == null ? null : String(f["cuenta"]), verificada: Boolean(f["bverificada"]) }; }

/** La identidad de un canal y un valor (`null` si nadie la tiene). */
export async function buscaIdentidad(p: ServerPlugin, canal: string, valor: string): Promise<Identidad | null> {
  const f = await p.controllers["identidades"]!.get({ iidentidad: llaveDe(canal, valor) });
  return f ? identidadDe(f as unknown as Record<string, unknown>) : null;
}

/** Las identidades de una persona. */
export async function identidadesDeUsuario(p: ServerPlugin, iusuario: string): Promise<Identidad[]> {
  const filas = await p.controllers["identidades"]!.select({ where: { iusuario }, orderBy: ["iidentidad"] });
  return filas.map((f) => identidadDe(f as unknown as Record<string, unknown>));
}

/** Enlaza una identidad a una persona. 409 si es de otra y está verificada, o si la que llega no lo está. */
export async function enlazaIdentidad(p: ServerPlugin, input: IdentidadInput, exec?: Kysely<any>): Promise<Identidad> {
  const leida = ZIdentidadInput.safeParse(input);
  if (!leida.success) throw new ValidationError(leida.error.issues[0]?.message ?? "Identidad inválida");
  const { iusuario, canal, valor, cuenta, verificada } = leida.data;
  const c = p.controllers["identidades"]!;
  const ctx = exec ? { exec, inTransaction: true } : {};
  const iidentidad = llaveDe(canal, valor);
  const previa = await c.get({ iidentidad }, ctx);
  const fila = c.pojo({ iidentidad, iusuario, canal, valor, cuenta: cuenta ?? previa?.cuenta ?? null, bverificada: verificada || (previa?.iusuario === iusuario && Boolean(previa.bverificada)), creado: new Date() });
  if (!previa) {
    await c.post(fila, ctx);
  } else {
    if (previa.iusuario !== iusuario && (previa.bverificada || !verificada)) throw new HttpError(409, "Ese número ya es de otra persona");
    if (!(await c.updateOneWhere(fila, { iusuario: previa.iusuario, bverificada: previa.bverificada }, exec))) throw new HttpError(409, "Ese número ya es de otra persona");
  }
  return identidadDe(fila as unknown as Record<string, unknown>);
}

/** Suelta una identidad de una persona (si es suya). */
export async function sueltaIdentidad(p: ServerPlugin, iusuario: string, canal: string, valor: string): Promise<boolean> {
  const actual = await buscaIdentidad(p, canal, valor);
  if (actual?.iusuario !== iusuario) return false;
  await p.controllers["identidades"]!.delete({ iidentidad: llaveDe(canal, valor) });
  await registrarEvento(p, "identidad_suelta", dispositivoDe(), { iusuario, entidad: canal });
  return true;
}

/** Un código al azar, sin sesgo. */
function codigoNuevo(): string {
  let codigo = "";
  while (codigo.length < LARGO_CODIGO) for (const b of crypto.getRandomValues(new Uint8Array(LARGO_CODIGO))) if (b < 248 && codigo.length < LARGO_CODIGO) codigo += LETRAS_CODIGO[b % LETRAS_CODIGO.length];
  return codigo;
}

/** La huella del código: lo único que queda en la base. */
function huellaDe(p: ServerPlugin, codigo: string): Promise<string> { return firmarHmac(state(p).pepper, `invitacion:${codigo.trim().toUpperCase()}`); }

/** Crea una invitación de un solo uso para una persona que ya existe. */
export async function creaInvitacion(p: ServerPlugin, input: InvitacionInput): Promise<InvitacionCreada> {
  const leida = ZInvitacionInput.safeParse(input);
  if (!leida.success) throw new ValidationError(leida.error.issues[0]?.message ?? "Invitación inválida");
  const { iusuario, canal, creadaPor, horas } = leida.data;
  if (!(await p.controllers["usuarios"]!.get({ iusuario }))) throw new HttpError(404, "Esa persona no existe");
  const codigo = codigoNuevo();
  const iinvitacion = randomId();
  const expira = new Date(Date.now() + horas * 3_600_000);
  await p.controllers["invitaciones"]!.post({ iinvitacion, huella: await huellaDe(p, codigo), iusuario, canal, creada_por: creadaPor, creado: new Date(), expira, estado: "viva" });
  await registrarEvento(p, "invitacion_creada", dispositivoDe(), { iusuario, entidad: "invitacion", entidadId: iinvitacion, jdata: { canal, creadaPor } });
  return { invitacion: iinvitacion, codigo, expira: expira.toISOString() };
}

/** Anula una invitación viva. `false` si ya se usó, se anuló o no existe. */
export async function anulaInvitacion(p: ServerPlugin, iinvitacion: string, por: string): Promise<boolean> {
  const c = p.controllers["invitaciones"]!;
  const f = await c.updateOneWhere(c.pojo({ iinvitacion, estado: "anulada" }), { estado: "viva" });
  if (f) await registrarEvento(p, "invitacion_anulada", dispositivoDe(), { iusuario: f.iusuario, entidad: "invitacion", entidadId: iinvitacion, jdata: { por } });
  return f !== null;
}

/**
 * Canjea una invitación: quien la manda por el canal queda enlazado, ya verificado, a la persona invitada. `null` si el
 * código no vale (no se dice por qué). Gastarla y enlazar van en una transacción: un choque no la quema.
 */
export async function canjeaInvitacion(p: ServerPlugin, input: CanjeInput): Promise<Identidad | null> {
  const leida = ZCanjeInput.safeParse(input);
  if (!leida.success) return null;
  const { codigo, canal, valor, cuenta } = leida.data;
  const c = p.controllers["invitaciones"]!;
  const [inv] = await c.select({ where: { huella: await huellaDe(p, codigo), canal }, limit: 1 });
  if (inv?.estado !== "viva" || marcaDeTiempo(inv.expira) <= Date.now()) return null;
  const enlazada = await p.db.kysely.transaction().execute(async (tx) => {
    const gastada = await c.updateOneWhere(c.pojo({ iinvitacion: inv.iinvitacion, estado: "usada", usada: new Date() }), { estado: "viva" }, tx);
    return gastada ? await enlazaIdentidad(p, { iusuario: inv.iusuario, canal, valor, cuenta, verificada: true }, tx) : null;
  });
  if (enlazada) await registrarEvento(p, "invitacion_usada", dispositivoDe(), { iusuario: inv.iusuario, entidad: "invitacion", entidadId: inv.iinvitacion, jdata: { canal } });
  return enlazada;
}
