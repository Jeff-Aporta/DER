/**
 * operaciones.ts (plugin de permisos RBAC) — el catálogo de ESCRITURA del server: crear y editar roles, cambiar la
 * matriz, asignar roles a los usuarios y sembrar el catálogo de acciones y los roles que declara el consumidor.
 * Sin estado: recibe el plugin armado y escribe; el `server.ts` sólo cablea.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md
 */
import { HttpError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ahora, ctrl, fila, porPk } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { AccionFila, AccionInput, AsignarRolesInput, CrearRolInput, EditarRolInput, MatrizRol, PonerMatrizInput, RolFila, RolResumen, RolSemilla, UsuarioRolFila } from "../schemas.ts";
import { aplicarMatrizSemilla, cambiosDeRol, datosDeRol, desconocidasDe, exigirEditable, irolPara, motivoDeAsignacion, normalizarAmbito, resumenDe } from "./index.ts";
import { buscarRol, cfg, catalogo, clavesCatalogo, exigirAcciones, mapaDeRol, matrizDe, nivelActor, rolesUsuarioDe } from "./consultas.ts";
import { emitirSuceso, invalidaMemoria } from "./memoria.ts";

/**
 * Un cambio que puede alterar lo que se puede hacer: se INVALIDA la memoria de «quien puede que» y se avisa
 * (suceso `permisos`), para que quien tenga el canal abierto repida sus permisos sin sondeos.
 */
function cambioPermisos(p: ServerPlugin, empresa: string, iusuario: string | null): void {
  invalidaMemoria(p);
  emitirSuceso(p, { tipo: "permisos", empresa, iusuario });
}

/** Inserta o cambia una fila por llave. */
async function guardarFila(p: ServerPlugin, entidad: string, datos: Record<string, unknown>): Promise<void> {
  const c = ctrl(p, entidad);
  const pojo = c.pojo(datos);
  const existe = await porPk<unknown>(p, entidad, datos);
  if (existe) await c.put(pojo);
  else await c.post(pojo);
}

/**
 * Escribe las celdas de la matriz de un rol (true/false). Toda celda que se ENCIENDE tiene que existir en el
 * catalogo: una celda con una clave desconocida se guardaria pero no concederia nada (el permiso se resuelve
 * por ACCION del catalogo), asi que se avisa en vez de dejar al rol con menos permisos de los que cree.
 */
async function escribirMatriz(p: ServerPlugin, irol: string, celdas: { clave: string; permitido: boolean }[]): Promise<void> {
  if (!celdas.length) return;
  const desconocidas = desconocidasDe(celdas, await clavesCatalogo(p));
  if (desconocidas.length) throw new ValidationError("Acciones que no estan en el catalogo: " + desconocidas.join(", "));
  for (const celda of celdas) await guardarFila(p, "rolAccion", { irol, clave: celda.clave, permitido: celda.permitido === true });
}

/** Crea un rol (y su matriz inicial) en el ambito pedido. */
export async function crearRol(p: ServerPlugin, actor: string, empresaCtx: string, input: CrearRolInput): Promise<RolResumen> {
  const { empresaGlobal } = cfg(p);
  const actorNivel = await nivelActor(p, actor, empresaCtx);
  const ambito = normalizarAmbito(input.iempresa ?? empresaCtx, empresaGlobal);
  if (ambito === empresaGlobal && !actorNivel.comodin && !actorNivel.editaPermisos) throw new HttpError(403, "Solo quien puede editar los permisos crea roles globales");
  if (ambito !== empresaGlobal && ambito !== empresaCtx) throw new HttpError(403, "No puedes crear roles en otra empresa");
  const irol = irolPara(ambito, input.clave, empresaGlobal);
  const existente = await porPk<RolFila>(p, "roles", { irol });
  if (existente) throw new ValidationError("Ya existe el rol: " + irol);
  const permisos = input.permisos ?? [];
  await exigirAcciones(p, permisos);
  const datos = datosDeRol(irol, ambito, empresaGlobal, input, ahora());
  await ctrl(p, "roles").post(ctrl(p, "roles").pojo(datos));
  if (permisos.length) await escribirMatriz(p, irol, permisos.map((clave) => ({ clave, permitido: true })));
  cambioPermisos(p, ambito, null);
  return resumenDe(datos);
}

/** Edita los datos de un rol (no su matriz). */
export async function editarRol(p: ServerPlugin, actor: string, empresaCtx: string, irolOCLave: string, input: EditarRolInput): Promise<RolResumen> {
  const rol = await buscarRol(p, empresaCtx, irolOCLave);
  exigirEditable(await nivelActor(p, actor, empresaCtx), empresaCtx, rol, cfg(p).empresaGlobal);
  const cambios = cambiosDeRol(input);
  const datos = { ...fila(rol), ...cambios, irol: String(rol.irol) };
  await ctrl(p, "roles").put(ctrl(p, "roles").pojo(datos));
  cambioPermisos(p, empresaCtx, null);
  return resumenDe(datos);
}

/** Borra un rol de empresa (los de sistema no se borran) y sus asignaciones/matriz. */
export async function borrarRol(p: ServerPlugin, actor: string, empresaCtx: string, irolOCLave: string): Promise<{ borrado: boolean }> {
  const rol = await buscarRol(p, empresaCtx, irolOCLave);
  exigirEditable(await nivelActor(p, actor, empresaCtx), empresaCtx, rol, cfg(p).empresaGlobal);
  if (rol.sistema === true) throw new ValidationError("Los roles de sistema no se borran: cambiales la matriz");
  const irol = String(rol.irol);
  const cRolAccion = ctrl(p, "rolAccion");
  const celdas = await cRolAccion.query({ where: { irol }, pageSize: 1000 });
  if (celdas.length) await cRolAccion.deleteList(celdas);
  const cUsu = ctrl(p, "usuariosRoles");
  const asignaciones = await cUsu.query({ where: { irol }, pageSize: 1000 });
  if (asignaciones.length) await cUsu.deleteList(asignaciones);
  await ctrl(p, "roles").delete(ctrl(p, "roles").pojo({ irol }));
  cambioPermisos(p, empresaCtx, null);
  return { borrado: true };
}

/** Cambia celdas de la matriz de un rol. */
export async function ponerMatriz(p: ServerPlugin, actor: string, empresaCtx: string, irolOCLave: string, input: PonerMatrizInput): Promise<MatrizRol> {
  const rol = await buscarRol(p, empresaCtx, irolOCLave);
  exigirEditable(await nivelActor(p, actor, empresaCtx), empresaCtx, rol, cfg(p).empresaGlobal);
  const claves = input.acciones.map((a) => a.clave);
  await exigirAcciones(p, claves.filter((c) => c !== "*"));
  const irol = String(rol.irol);
  if (input.reemplazar) {
    const actuales = await mapaDeRol(p, irol);
    const pedidas = new Set(claves);
    const apagar = [...actuales.keys()].filter((c) => !pedidas.has(c)).map((clave) => ({ clave, permitido: false }));
    await escribirMatriz(p, irol, [...input.acciones, ...apagar]);
  } else {
    await escribirMatriz(p, irol, input.acciones);
  }
  cambioPermisos(p, empresaCtx, null);
  return matrizDe(p, rol);
}

/** Alta/edicion de una accion del catalogo (sin desplegar). */
export async function crearAccion(p: ServerPlugin, actor: string, empresaCtx: string, input: AccionInput): Promise<AccionFila> {
  const actorNivel = await nivelActor(p, actor, empresaCtx);
  if (!actorNivel.comodin) throw new HttpError(403, "Solo un rol con permiso total edita el catalogo de acciones");
  const datos: AccionFila = { clave: input.clave, grupo: input.grupo, descripcion: input.descripcion ?? null, orden: input.orden ?? 900, sistema: false };
  await guardarFila(p, "acciones", datos);
  cambioPermisos(p, empresaCtx, null);
  return datos;
}

/** Reemplaza los roles del usuario en la empresa. */
export async function asignarRoles(p: ServerPlugin, actor: string, empresaCtx: string, iusuario: string, input: AsignarRolesInput): Promise<{ roles: string[] }> {
  const { empresaGlobal } = cfg(p);
  const ambito = normalizarAmbito(input.iempresa ?? empresaCtx, empresaGlobal);
  if (ambito !== empresaCtx && ambito !== empresaGlobal) throw new HttpError(403, "No puedes asignar roles en otra empresa");
  const actorNivel = await nivelActor(p, actor, empresaCtx);
  const iroles: string[] = [];
  for (const pedido of input.roles) {
    const rol = await buscarRol(p, ambito, pedido);
    const motivo = motivoDeAsignacion(rol, ambito, empresaGlobal, actorNivel);
    if (motivo) throw new HttpError(403, motivo);
    iroles.push(String(rol.irol));
  }
  const c = ctrl(p, "usuariosRoles");
  const actuales = await c.query({ where: { iusuario, iempresa: ambito }, pageSize: 1000 });
  if (actuales.length) await c.deleteList(actuales);
  for (const irol of iroles) await c.post(c.pojo({ iusuario, iempresa: ambito, irol, fhcre: ahora(), fhasigno: ahora() }));
  cambioPermisos(p, ambito, iusuario);
  return { roles: iroles };
}

/** Pone los roles de un usuario SIN comprobar actor (semilla de la app o migracion de datos). */
export async function ponerRoles(p: ServerPlugin, iusuario: string, empresa: string, claves: string[]): Promise<void> {
  const { empresaGlobal } = cfg(p);
  const ambito = normalizarAmbito(empresa, empresaGlobal);
  const iroles: string[] = [];
  for (const clave of claves) {
    const rol = await buscarRol(p, ambito, clave);
    iroles.push(String(rol.irol));
  }
  const c = ctrl(p, "usuariosRoles");
  const previos = await c.query({ where: { iusuario, iempresa: ambito }, pageSize: 1000 });
  if (previos.length) await c.deleteList(previos);
  for (const irol of iroles) await c.post(c.pojo({ iusuario, iempresa: ambito, irol, fhcre: ahora(), fhasigno: ahora() }));
  cambioPermisos(p, ambito, iusuario);
}

/** Anade roles a un usuario SIN quitar los que ya tiene (lo usa la semilla: no pisa lo que el dueno haya cambiado). */
async function agregarRoles(p: ServerPlugin, iusuario: string, empresa: string, claves: string[]): Promise<void> {
  const { empresaGlobal } = cfg(p);
  const ambito = normalizarAmbito(empresa, empresaGlobal);
  const c = ctrl(p, "usuariosRoles");
  const actuales = await c.query({ where: { iusuario, iempresa: ambito }, pageSize: 1000 });
  const yaEsta = new Set(actuales.map((a) => String((fila(a) as UsuarioRolFila).irol)));
  for (const clave of claves) {
    const rol = await buscarRol(p, ambito, clave);
    const irol = String(rol.irol);
    if (yaEsta.has(irol)) continue;
    await c.post(c.pojo({ iusuario, iempresa: ambito, irol, fhcre: ahora(), fhasigno: ahora() }));
    yaEsta.add(irol);
  }
  cambioPermisos(p, ambito, iusuario);
}

/** Quita un rol concreto de un usuario. */
export async function quitarRol(p: ServerPlugin, actor: string, empresaCtx: string, iusuario: string, irolOCLave: string): Promise<{ roles: string[] }> {
  const { empresaGlobal } = cfg(p);
  const rol = await buscarRol(p, empresaCtx, irolOCLave);
  const actorNivel = await nivelActor(p, actor, empresaCtx);
  if (!actorNivel.comodin && Number(rol.nivel ?? 0) >= actorNivel.nivel) throw new HttpError(403, "No puedes quitar un rol de nivel igual o superior al tuyo");
  const c = ctrl(p, "usuariosRoles");
  for (const ambito of [empresaCtx, empresaGlobal]) {
    const filasP = await c.query({ where: { iusuario, iempresa: ambito, irol: String(rol.irol) }, pageSize: 10 });
    if (filasP.length) await c.deleteList(filasP);
  }
  cambioPermisos(p, empresaCtx, iusuario);
  return { roles: (await rolesUsuarioDe(p, iusuario, empresaCtx)).map((r) => String(r.irol)) };
}

/**
 * Semilla: el catalogo de acciones y los roles que DECLARA EL CONSUMIDOR (`cfg.acciones` y `cfg.roles`), con su
 * matriz, y (si se configuro) las asignaciones. Solo crea lo que falta: si la accion, el rol o la celda ya estan
 * en la base, no se tocan (el dueno puede cambiar cualquier permiso por API/base y no pierde sus cambios al
 * reiniciar). DER no trae NINGUN rol ni NINGUNA accion: el catalogo es dato de la app.
 */
export async function sembrar(p: ServerPlugin): Promise<void> {
  const { acciones, roles, accionesExtra } = cfg(p);
  const existentes = await catalogo(p);
  const conocidas = new Set(existentes.map((a) => a.clave));
  const orden = existentes.reduce((max, a) => Math.max(max, Number(a.orden ?? 0)), 0);
  let ordenSiguiente = orden + 10;
  const cAcc = ctrl(p, "acciones");
  // las acciones que declaran los plugins montados (`acciones` del PluginDef) se suman a la semilla
  const declaradas = (p.router?.plugins ?? []).flatMap((x) => x.def.acciones ?? []);
  const extra = [...accionesExtra, ...declaradas];
  const semilla = [...acciones.map((a) => ({ ...a, sistema: true })), ...extra.map((a) => ({ clave: a.clave, grupo: a.grupo, descripcion: a.descripcion ?? "", sistema: false }))];
  for (const a of semilla) {
    if (conocidas.has(a.clave)) continue;
    await cAcc.post(cAcc.pojo({ clave: a.clave, grupo: a.grupo, descripcion: a.descripcion || null, orden: ordenSiguiente, sistema: a.sistema }));
    conocidas.add(a.clave);
    ordenSiguiente += 10;
  }
  const cRoles = ctrl(p, "roles");
  const clavesCatalogoActuales = new Set((await catalogo(p)).map((a) => a.clave));
  for (const rol of roles as readonly RolSemilla[]) {
    const existe = await porPk<RolFila>(p, "roles", { irol: rol.clave });
    if (existe) continue;
    await cRoles.post(cRoles.pojo({ irol: rol.clave, iempresa: null, clave: rol.clave, nombre: rol.nombre, descripcion: rol.descripcion, etiqueta: rol.etiqueta, nivel: rol.nivel, sistema: true, bactivo: true, fhcre: ahora() }));
    const celdas = aplicarMatrizSemilla(rol, [...clavesCatalogoActuales]);
    await escribirMatriz(p, rol.clave, celdas);
  }
  const asignaciones = (p.cfg["asignaciones"] ?? []) as { iusuario: string; iempresa?: string | null; roles: string[] }[];
  for (const a of asignaciones) await agregarRoles(p, a.iusuario, a.iempresa ?? cfg(p).empresaGlobal, a.roles);
  const rolAdmin = cfg(p).rolAdmin;
  if (rolAdmin) {
    for (const admin of cfg(p).admins) await agregarRoles(p, admin, cfg(p).empresaGlobal, [rolAdmin]);
  }
  cambioPermisos(p, cfg(p).empresaGlobal, null);
}
