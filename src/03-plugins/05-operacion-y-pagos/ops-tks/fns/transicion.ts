/**
 * fns/transicion.ts (plugin `tks`) — la TRANSICION de un tiquete por su flujo: las condiciones del paso que se deja,
 * las acciones que se corren (las de `salir` y las de `entrar`, una vez cada una), el cambio de paso con su SLA y el
 * CONFLICTO cuando dos personas mueven el mismo tiquete a la vez (gana una y la otra recibe 409 con el estado de ahora).
 *
 * Aqui no hay SQL: la logica habla con la FUENTE que le pasa el server (`FuenteTks`: sus controllers con filas planas).
 *
 * - El CONFLICTO se resuelve con la REVISION de la fila (`nrevision`): quien llega reclama la fila (comparacion y
 *   escritura atomicas) antes de correr las acciones, asi que solo una transicion se ejecuta y las demas reciben 409.
 * - Las CONDICIONES son las que el paso declara (`requiere`): las del tiquete las comprueba el servidor y las que no
 *   (como `pago`) las responde el gancho de la app.
 * - Las ACCIONES son piezas repetibles: las corre el controller que el paso declara (las de DER y las que la app
 *   registra con su Zod). Si una falla, el paso NO cambia y el error dice cual fue.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { HttpError, NotFoundError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { Accion, PulsarAccion, ContextoAcciones, CondicionTk, EntradaControlador, FuenteTks, MomentoAccionTk, PasoFlujo, Tk, TransicionInput } from "../schemas.ts";
import { esFinalDe, flujoDe, normalizaPaso, pasoDe, pasosDe, siguientesDe, venceEnDe } from "./flujos.ts";
import { estimadoDe } from "./normas.ts";

/** El tiquete de ESTA empresa (404 si no existe o es de otra: nunca se distingue). */
export async function leerTique(fuente: FuenteTks, iempresa: string | null, id: string): Promise<Tk> {
  const t = await fuente.leerTque({ id });
  if (!t) throw new NotFoundError("Ese tiquete no existe");
  if (iempresa && t.iempresa && t.iempresa !== iempresa) throw new NotFoundError("Ese tiquete no existe");
  return t;
}

/** El conflicto de dos personas que mueven el mismo tiquete: 409 con el estado de ahora. */
function conflictoDe(tk: Tk, mensaje: string): HttpError {
  return new HttpError(409, mensaje, { id: tk.id, estado: tk.estado, paso: tk.paso, revision: tk.nrevision });
}

/** El paso anterior en la lista del flujo (el que puede pedir `tiquete.regresar`). */
export function pasoAnteriorDe(pasos: PasoFlujo[], clave: string): string {
  const i = pasos.findIndex((x) => normalizaPaso(x.clave) === normalizaPaso(clave));
  if (i <= 0) return "";
  const anterior = pasos[i - 1];
  return anterior ? normalizaPaso(anterior.clave) : "";
}

/** Las condiciones que el tiquete puede cumplir por si mismo (las demas las responde la app). */
async function condicionDelTiquete(fuente: FuenteTks, tk: Tk, condicion: CondicionTk): Promise<{ ok: boolean; mensaje: string }> {
  if (condicion === "items") {
    const pendientes = Array.isArray(tk.jtodo) ? tk.jtodo : [];
    if (!pendientes.length) return { ok: false, mensaje: "El tiquete no tiene items" };
    const hechos = pendientes.filter((p) => p.hecho === true).length;
    if (hechos < pendientes.length) return { ok: false, mensaje: "Faltan " + (pendientes.length - hechos) + " items por marcar" };
    return { ok: true, mensaje: "" };
  }
  if (condicion === "asignado") {
    if (tk.iusuarioAsignado) return { ok: true, mensaje: "" };
    const asignados = tk.jasignados;
    const tiene = !!asignados && (asignados.usuarios.length > 0 || asignados.roles.length > 0 || asignados.grupos.length > 0);
    return tiene ? { ok: true, mensaje: "" } : { ok: false, mensaje: "El tiquete no tiene responsable" };
  }
  if (condicion === "nota" || condicion === "adjunto") {
    const eventos = await fuente.consultarEventos({ where: { itk: tk.id }, pageSize: 200 });
    if (condicion === "nota") {
      const hay = eventos.some((e) => e.clase === "comentario" && !!e.texto);
      return hay ? { ok: true, mensaje: "" } : { ok: false, mensaje: "Falta una nota en el tiquete" };
    }
    const hay = eventos.some((e) => Array.isArray(e.adjuntos) && e.adjuntos.length > 0);
    return hay ? { ok: true, mensaje: "" } : { ok: false, mensaje: "Faltan adjuntos en el tiquete" };
  }
  return { ok: false, mensaje: "La condición «" + condicion + "» la tiene que responder la app" };
}

/**
 * Las condiciones para SALIR del paso: las del tiquete las comprueba el server y las que no (como `pago`) las
 * responde el gancho de la app. Si alguna falta, el paso no cambia y el error dice que falta.
 */
async function compruebaCondiciones(fuente: FuenteTks, tk: Tk, paso: PasoFlujo, opciones: ContextoAcciones, iusuario: string, iempresa: string | null): Promise<void> {
  for (const condicion of paso.requiere ?? []) {
    if (condicion === "pago") {
      if (!opciones.condiciones) throw new ValidationError("El paso exige la condición «pago» y la app no la responde");
      const r = await opciones.condiciones(condicion, { tk, iusuario, iempresa });
      if (!r.ok) throw new ValidationError(r.mensaje ?? "El tiquete no cumple la condición «pago»");
      continue;
    }
    const r = await condicionDelTiquete(fuente, tk, condicion);
    if (!r.ok) throw new ValidationError(r.mensaje);
  }
}

/** El mensaje de un error que lanzo un controller (el que sea). */
function motivoDe(e: unknown): string {
  if (e instanceof Error) return e.message;
  return String(e);
}

/**
 * Corre las acciones de un momento (`salir` o `entrar`): una vez cada una, en el orden que el paso las declara.
 * Si una falla, el error dice cual fue (y el paso no cambia: el que llama no escribe).
 */
async function ejecutaAcciones(acciones: Accion[], momento: MomentoAccionTk, opciones: ContextoAcciones, entrada: EntradaControlador, ejecutadas: Set<string>): Promise<void> {
  for (const accion of acciones) {
    const cuando = accion.cuando ?? "boton";
    if (cuando !== momento) continue;
    const marca = cuando + ":" + accion.clave + ":" + accion.controller;
    if (ejecutadas.has(marca)) continue;
    const controlador = opciones.registro[accion.controller];
    if (!controlador) throw new ValidationError("La acción «" + accion.clave + "» no tiene el controller «" + accion.controller + "»");
    const datos = accion.datos ?? {};
    if (controlador.esquema) {
      const r = controlador.esquema.safeParse(datos);
      if (!r.success) throw new ValidationError("La acción «" + accion.clave + "» no tiene los datos válidos: " + r.error.issues.map((i) => i.message).join("; "));
    }
    ejecutadas.add(marca);
    try {
      await controlador.ejecutar({ ...entrada, datos });
    } catch (e) {
      if (e instanceof HttpError) throw new HttpError(e.status, "Falló la acción «" + accion.clave + "»: " + motivoDe(e), e.datos);
      throw new ValidationError("Falló la acción «" + accion.clave + "»: " + motivoDe(e));
    }
  }
}

/**
 * Corre la accion de boton que alguien pulsa en la tarjeta (la del paso en el que esta el tiquete). Los datos que
 * llegan se juntan con los que la accion declara.
 */
export async function ejecutarAccion(fuente: FuenteTks, iempresa: string | null, iusuario: string, id: string, input: PulsarAccion, opciones: ContextoAcciones): Promise<Tk> {
  const t = await leerTique(fuente, iempresa, id);
  if (!t.flujo) throw new ValidationError("Ese tiquete no tiene flujo: sus acciones son las del tablero");
  const definicion = await flujoDe(fuente, iempresa, t.flujo);
  if (!definicion) throw new ValidationError("El tiquete pertenece a un flujo que ya no existe: «" + t.flujo + "»");
  const paso = pasoDe(definicion, t.paso ?? "");
  const encontrada = (paso?.acciones ?? []).find((a) => a.clave === input.clave && (a.cuando ?? "boton") === "boton");
  if (!encontrada) throw new NotFoundError("Ese tiquete no tiene la acción «" + input.clave + "»");
  const accion: Accion = { ...encontrada, datos: { ...(encontrada.datos ?? {}), ...(input.datos ?? {}) } };
  const entrada: EntradaControlador = { tk: t, datos: accion.datos ?? {}, iusuario, iempresa, fuente, opciones };
  await ejecutaAcciones([accion], "boton", opciones, entrada, new Set<string>());
  return await leerTique(fuente, iempresa, id);
}

/**
 * Mueve el tiquete al paso que el flujo permite: comprueba las condiciones del paso que se deja, corre las acciones de
 * `salir` y las de `entrar` (una vez cada una) y escribe el paso nuevo con su SLA. Si dos personas mueven el mismo
 * tiquete a la vez, gana una y la otra recibe 409 con el estado de ahora.
 */
export async function aplicarPaso(fuente: FuenteTks, iempresa: string | null, iusuario: string, id: string, input: TransicionInput, opciones: ContextoAcciones): Promise<Tk> {
  const t = await leerTique(fuente, iempresa, id);
  if (!t.flujo) throw new ValidationError("Ese tiquete no tiene flujo: su estado lo manda el tablero, no un flujo");
  const definicion = await flujoDe(fuente, iempresa, t.flujo);
  if (!definicion) throw new ValidationError("El tiquete pertenece a un flujo que ya no existe: «" + t.flujo + "»");
  const pasos = pasosDe(definicion);
  const actual = normalizaPaso(t.paso ?? "");
  if (!actual) throw new ValidationError("El tiquete no tiene paso: no se puede transicionar");
  const destino = normalizaPaso(input.paso);
  // la revision que vio quien pide: si ya no es la misma, otra persona movio el tiquete antes (409 con el estado de ahora)
  if (input.revision !== undefined && input.revision !== t.nrevision) throw conflictoDe(await leerTique(fuente, iempresa, id), "El tiquete ya lo movió otra persona");
  if (actual === destino) return t;
  const permitidos = opciones.haciaAtras ? [pasoAnteriorDe(pasos, actual)].filter((p) => !!p) : siguientesDe(pasos, actual);
  if (!permitidos.includes(destino)) throw new ValidationError("No se puede pasar de «" + actual + "» a «" + destino + "»");
  const paso = pasoDe(definicion, destino);
  if (!paso) throw new ValidationError("El flujo «" + definicion.flujo + "» no tiene el paso «" + destino + "»");
  const pasoActual = pasoDe(definicion, actual);
  if (!opciones.ignorarCondiciones) await compruebaCondiciones(fuente, t, pasoActual ?? { clave: actual, etiqueta: actual }, opciones, iusuario, iempresa);
  // reclamar la fila: la comparacion y la escritura son atomicas (si otro la movio, no hay transicion)
  const revision = t.nrevision;
  const reclamado = await fuente.actualizarTqueSi({ id: t.id }, { nrevision: revision + 1 }, { nrevision: revision });
  if (!reclamado) throw conflictoDe(await leerTique(fuente, iempresa, id), "El tiquete ya lo movió otra persona");
  // las acciones: las de salir del paso actual y las de entrar en el de destino (una vez cada una)
  const entrada: EntradaControlador = { tk: t, datos: {}, iusuario, iempresa, fuente, opciones };
  const ejecutadas = new Set<string>();
  await ejecutaAcciones(pasoActual?.acciones ?? [], "salir", opciones, entrada, ejecutadas);
  await ejecutaAcciones(paso.acciones ?? [], "entrar", opciones, entrada, ejecutadas);
  // el cambio de paso, con su SLA (el estimado del tiquete si el paso lo pide)
  const ahora = fuente.ahora();
  const cambios: Partial<Tk> = { paso: destino, estado: destino, fhsla: venceEnDe(paso, ahora, estimadoDe(t)), fhact: ahora, nrevision: (reclamado.nrevision ?? revision + 1) + 1 };
  if (paso.asignacion) cambios.iusuarioAsignado = paso.asignacion;
  if (esFinalDe(pasos, destino)) cambios.bfinalizado = true;
  const guardado = await fuente.actualizarTqueSi({ id: t.id }, cambios, { nrevision: revision + 1 });
  if (!guardado) throw conflictoDe(await leerTique(fuente, iempresa, id), "El tiquete ya lo movió otra persona");
  await fuente.crearEvento({ iempresa, itk: t.id, clase: "estado", estadoAnterior: actual, estado: destino, iusuario, texto: input.comentario ?? "Cambio de paso", datos: { flujo: definicion.flujo, paso: destino }, adjuntos: input.adjuntos ?? null });
  return guardado;
}
