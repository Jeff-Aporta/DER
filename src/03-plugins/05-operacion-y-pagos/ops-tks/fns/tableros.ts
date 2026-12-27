/**
 * fns/tableros.ts (plugin `tks`) — los TABLEROS: la vista que junta uno o varios flujos. Un tablero es DATO (lo declara
 * la app, sin codigo): que flujos lo forman, que se ve en la tarjeta y que filtros tiene.
 *
 * - Las COLUMNAS salen de los flujos del tablero: las columnas con la misma clave se UNEN (las de varios flujos).
 * - Los TIQUETES son los que ve la sesion (los que creo, los que tiene asignados y los de su rol o grupo) y los de
 *   las columnas que su rol puede ver (`ven`).
 * - Por TARJETA va lo que la sesion puede hacer con ese tiquete (la interfaz solo lo refleja: el permiso se comprueba
 *   en la ruta y en el controller).
 *
 * Aqui no hay SQL: la logica habla con la FUENTE que le pasa el server (`FuenteTks`: sus controllers con filas planas).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { NotFoundError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { PerfilAsignado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import type { Accion, ColumnaTablero, FilaTablero, FuenteTks, TarjetaTiquete, TableroInput, VistaTablero } from "../schemas.ts";
import { EMPRESA_GLOBAL_TK } from "../schemas.ts";
import { flujoDe, normalizaFlujo, normalizaPaso, pasosDe } from "./flujos.ts";
import { visibleEnTablero } from "./normas.ts";

/** La clave de un tablero normalizada: MAYUSCULAS, sin espacios y con _ (asi "Ventas" y "ventas" son el mismo). */
function normalizaTablero(v: string): string {
  return v.trim().toUpperCase().replace(/\s+/g, "_").slice(0, 40);
}

/** Los tableros de la empresa (los declara la app: `cfg.tableros` o `PUT tks/s/tableros/{clave}`). */
export async function tablerosDe(fuente: FuenteTks, iempresa: string | null): Promise<FilaTablero[]> {
  const empresa = iempresa ?? EMPRESA_GLOBAL_TK;
  const propias = await fuente.consultarTableros({ where: { iempresa: empresa }, pageSize: 200 });
  return propias.filter((t) => t.bactivo !== false).sort((a, b) => a.tablero.localeCompare(b.tablero));
}

/** El tablero de la empresa (o null si no lo tiene). */
async function tableroDe(fuente: FuenteTks, iempresa: string | null, tablero: string): Promise<FilaTablero | null> {
  const clave = normalizaTablero(tablero);
  const empresa = iempresa ?? EMPRESA_GLOBAL_TK;
  const propias = await fuente.consultarTableros({ where: { iempresa: empresa, tablero: clave }, pageSize: 1 });
  if (propias.length) return propias[0]!;
  const globales = await fuente.consultarTableros({ where: { iempresa: "*", tablero: clave }, pageSize: 1 });
  return globales.length ? globales[0]! : null;
}

/** Define o cambia un tablero de la empresa (declarativo, sin codigo): sus flujos tienen que existir. */
export async function definirTablero(fuente: FuenteTks, iempresa: string | null, tablero: string, input: TableroInput): Promise<FilaTablero> {
  const clave = normalizaTablero(tablero);
  if (!clave) throw new ValidationError("El tablero no tiene nombre");
  const empresa = iempresa ?? EMPRESA_GLOBAL_TK;
  const previos = await fuente.leerTablero({ iempresa: empresa, tablero: clave });
  const flujos = [...new Set((input.flujos ?? []).map(normalizaFlujo))];
  if (!flujos.length) throw new ValidationError("El tablero necesita al menos un flujo");
  for (const flujo of flujos) {
    const definicion = await flujoDe(fuente, iempresa, flujo);
    if (!definicion) throw new ValidationError("La empresa no tiene el flujo «" + flujo + "»");
  }
  const tarjeta = input.tarjeta ?? previos?.tarjeta ?? { titulo: "titulo", subtitulo: "", datos: [], items: false, pago: false, reloj: true };
  return fuente.guardarTablero({ iempresa: empresa, tablero: clave }, { nombre: input.nombre, icono: input.icono ?? previos?.icono ?? "", flujos, tarjeta, filtros: input.filtros ?? previos?.filtros ?? [], bactivo: input.bactivo ?? previos?.bactivo ?? true, fhcre: previos?.fhcre ?? fuente.ahora(), fhact: previos ? fuente.ahora() : null });
}

/** Une los valores de una lista sin repetir (el orden es el del primero). */
function une<T>(a: T[], b: T[]): T[] {
  const out = [...a];
  for (const v of b) if (!out.includes(v)) out.push(v);
  return out;
}

/** Las columnas del tablero: los pasos de sus flujos, unidos por clave. */
async function columnasDeTablero(fuente: FuenteTks, iempresa: string | null, flujos: string[]): Promise<ColumnaTablero[]> {
  const columnas = new Map<string, ColumnaTablero>();
  for (const flujo of flujos) {
    const definicion = await flujoDe(fuente, iempresa, flujo);
    if (!definicion) continue;
    for (const paso of pasosDe(definicion)) {
      const clave = normalizaPaso(paso.clave);
      const previa = columnas.get(clave);
      if (!previa) {
        columnas.set(clave, { clave, etiqueta: paso.etiqueta, icono: paso.icono ?? null, tono: paso.tono ?? null, slaMin: paso.slaMin ?? null, mueven: [...(paso.mueven ?? [])], ven: [...(paso.ven ?? [])], requiere: [...(paso.requiere ?? [])], acciones: [...(paso.acciones ?? [])], flujos: [flujo] });
        continue;
      }
      const acciones = [...previa.acciones];
      for (const accion of paso.acciones ?? []) if (!acciones.some((a) => a.clave === accion.clave)) acciones.push(accion);
      columnas.set(clave, { clave, etiqueta: previa.etiqueta || paso.etiqueta, icono: previa.icono ?? paso.icono ?? null, tono: previa.tono ?? paso.tono ?? null, slaMin: previa.slaMin ?? paso.slaMin ?? null, mueven: une(previa.mueven, paso.mueven ?? []), ven: une(previa.ven, paso.ven ?? []), requiere: une(previa.requiere, paso.requiere ?? []), acciones, flujos: une(previa.flujos, [flujo]) });
    }
  }
  return [...columnas.values()];
}

/** Los roles que ven todo (root y admin): el plan dice que root puede todo, siempre. */
function veTodo(perfil: PerfilAsignado): boolean {
  return perfil.roles.includes("root") || perfil.roles.includes("admin");
}

/** ¿La sesion puede ver esta columna? Sin `ven`, la ven todos los que ven el tablero. */
function veColumna(columna: ColumnaTablero, perfil: PerfilAsignado): boolean {
  if (!columna.ven.length) return true;
  if (veTodo(perfil)) return true;
  return columna.ven.some((r) => perfil.roles.includes(r));
}

/** Las acciones de boton que la sesion puede usar en esta columna (las que declaran roles, solo si los tiene). */
function accionesPermitidas(columna: ColumnaTablero, perfil: PerfilAsignado): Accion[] {
  return columna.acciones.filter((a) => {
    if ((a.cuando ?? "boton") !== "boton") return false;
    if (!a.roles || !a.roles.length) return true;
    if (veTodo(perfil)) return true;
    return a.roles.some((r) => perfil.roles.includes(r));
  });
}

/** Lo que la sesion puede hacer con un tiquete en esta columna (la interfaz solo lo refleja). */
function puedeEnColumna(columna: ColumnaTablero, perfil: PerfilAsignado): TarjetaTiquete["puede"] {
  const acciones = accionesPermitidas(columna, perfil);
  const tiene = (controller: string) => acciones.some((a) => a.controller === controller);
  const puedeMover = !columna.mueven.length || veTodo(perfil) || columna.mueven.some((r) => perfil.roles.includes(r));
  return { mover: puedeMover, regresar: tiene("tiquete.regresar"), asignar: tiene("tiquete.asignar"), item: tiene("tiquete.item"), comentar: tiene("tiquete.comentar"), cancelar: tiene("tiquete.cancelar") };
}

/**
 * La vista del tablero: sus columnas unidas, los tiquetes que ve la sesion y, por tarjeta, lo que puede hacer con ella.
 */
export async function vistaDeTablero(fuente: FuenteTks, iempresa: string | null, tablero: string, perfil: PerfilAsignado): Promise<VistaTablero> {
  const fila = await tableroDe(fuente, iempresa, tablero);
  if (!fila) throw new NotFoundError("Ese tablero no existe");
  const flujos = (fila.flujos ?? []).map(normalizaFlujo);
  const columnas = await columnasDeTablero(fuente, iempresa, flujos);
  const visibles = columnas.filter((c) => veColumna(c, perfil));
  const claves = new Set(visibles.map((c) => c.clave));
  const where: Record<string, unknown> = { bactivo: true };
  if (iempresa) where["iempresa"] = iempresa;
  if (flujos.length) where["$or"] = flujos.map((f) => ({ flujo: f }));
  const filas = await fuente.consultarTks({ where, orderBy: ["-fhcre"] });
  const tarjetas: TarjetaTiquete[] = [];
  for (const t of filas) {
    if (!visibleEnTablero(t, perfil)) continue;
    const clave = normalizaPaso(t.paso ?? t.estado ?? "");
    if (!claves.has(clave)) continue;
    const columna = visibles.find((c) => c.clave === clave);
    if (!columna) continue;
    tarjetas.push({ id: t.id, titulo: t.titulo, estado: t.estado, paso: t.paso, flujo: t.flujo, fhsla: t.fhsla, revision: t.nrevision, datos: t.datos, jtodo: t.jtodo, iusuarioAsignado: t.iusuarioAsignado, acciones: accionesPermitidas(columna, perfil), puede: puedeEnColumna(columna, perfil) });
  }
  return { tablero: fila, columnas: visibles, tarjetas };
}
