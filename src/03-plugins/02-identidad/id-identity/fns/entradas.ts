/**
 * fns/entradas.ts (plugin de identidad) — entrar con la clave corta y con un usuario local (apodo y contraseña de una app).
 *
 * La clave corta es corta: la protege el servidor. Cada intento se apunta ANTES de mirar la clave, y una cuenta que no
 * existe recorre el mismo camino (mismas esperas, mismo mensaje y mismo trabajo de hash) que una que sí.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md
 */
import { HttpError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { deviceInfo, firmarHmac, hashPassword, randomId, servicioDe, verifyPassword } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { AvisoIdentidad, ClaveCortaConfig, DeviceInfo, FilaUsuario, LocalCreado, LocalInput, LoginResult, MotivoEntrada, UsuarioLocal } from "../schemas.ts";
import { CLAVE_INVALIDA, CREDENCIALES_INVALIDAS, ZCambiarClaveInput, ZLocalInput, ZLoginClaveInput, ZLoginLocalInput } from "../schemas.ts";
import { apodoNormal, claveNormal, estaCerrada, reparoDeClave, trasIntento, trasVentana } from "./clave.ts";
import { apunta, devuelve, frenoDe, limpiaFreno } from "./frenos.ts";
import { buscaIdentidad, identidadesDeUsuario } from "./identidades.ts";
import { dispositivoDe, motivoDeLogin, phoneE164 } from "./index.ts";
import { bloqueoRestante, cfg, dispositivoNuevo, openSession, registrarEvento, registrarIntento, state, userByPhone, viajeImposible } from "./servidor.ts";

/** El equipo de una petición (o uno desconocido si la entrada es en proceso). */
async function equipoDe(p: ServerPlugin, req?: Request): Promise<DeviceInfo> { return req ? await deviceInfo(req, state(p).trustProxy) : dispositivoDe(); }

/** La app a la que va una petición, según el servicio `appDe` del consumidor. */
export async function appDePeticion(p: ServerPlugin, req?: Request): Promise<string | null> {
  const appDe = servicioDe<(r: Request) => string | null | Promise<string | null>>(p, "appDe");
  return req && appDe ? await appDe(req) : null;
}

/** Un hash de nadie: comparar contra él cuesta lo mismo que contra uno de verdad. */
function hashDeNadie(p: ServerPlugin): Promise<string> {
  const st = state(p);
  st.hashDeNadie ??= hashPassword(randomId(), st.pepper, st.iterations);
  return st.hashDeNadie;
}

/** El error de una entrada que no pasa, con su motivo para la pantalla. */
function rechazo(status: number, mensaje: string, motivo: MotivoEntrada, datos: Record<string, unknown> = {}): HttpError { return new HttpError(status, mensaje, { motivo, ...datos }); }

// ------------------------------------------------------------------------------------- clave corta

/** La configuración de la clave corta, o 404 si la app no la usa. */
function claveDe(p: ServerPlugin): ClaveCortaConfig {
  const c = cfg(p).clave;
  if (!c) throw new HttpError(404, "El acceso con clave no está configurado");
  return c as ClaveCortaConfig;
}

/** El contador de una cuenta. */
const frenoCuenta = (cuenta: string): string => `cuenta:${cuenta}`;

/** De quién es un teléfono o una referencia: por su identidad en los canales de la app o, si no, por el teléfono del usuario. */
async function usuarioDe(p: ServerPlugin, identificador: string): Promise<string | null> {
  const c = claveDe(p);
  const telefono = phoneE164(identificador, c.pais);
  for (const canal of c.canales) {
    for (const valor of new Set([telefono, identificador])) {
      const i = valor ? await buscaIdentidad(p, canal, valor) : null;
      if (i) return i.iusuario;
    }
  }
  return telefono ? (await userByPhone(p, telefono, "telefono"))?.iusuario ?? null : null;
}

/** Avisa de un tope a la app. Que el aviso falle no abre ni cierra nada. */
async function avisa(p: ServerPlugin, aviso: AvisoIdentidad): Promise<void> {
  try {
    await servicioDe<(a: AvisoIdentidad) => void | Promise<void>>(p, "avisar")?.(aviso);
  } catch (e) {
    console.warn("[identity] el aviso del tope falló:", e instanceof Error ? e.message : String(e));
  }
}

/** Apunta el intento en los topes de red y de app. Devuelve cómo deshacerlo si la entrada es buena. */
async function apuntaTopes(p: ServerPlugin, dev: DeviceInfo, app: string): Promise<() => Promise<void>> {
  const c = claveDe(p);
  const ahora = Date.now();
  const red = `red:${dev.ip}`.slice(0, 200);
  const deApp = `app:${app}`;
  const enRed = await apunta(p, red, (f) => trasVentana(f, c.ventana * 1000, ahora));
  if (enRed.nuevo.cuenta > c.topeRed) throw rechazo(429, "Demasiados intentos desde esta conexión. Espera un rato o entra por WhatsApp", "espera");
  const enApp = await apunta(p, deApp, (f) => trasVentana(f, c.ventana * 1000, ahora));
  if (enApp.nuevo.cuenta === c.topeApp + 1) {
    await registrarEvento(p, "tope_app", dev, { entidad: "app", entidadId: app, jdata: { fallos: c.topeApp } });
    await avisa(p, { tipo: "tope_app", app, fallos: c.topeApp });
  }
  if (enApp.nuevo.cuenta > c.topeApp) throw rechazo(429, "Hay demasiados intentos en este momento. Entra por WhatsApp", "espera");
  return async () => {
    await devuelve(p, red);
    await devuelve(p, deApp);
  };
}

/** Comprueba una clave: apunta, mira si hay espera o cierre y solo entonces compara. Lanza si no pasa. */
async function comprueba(p: ServerPlugin, cuenta: string, iusuario: string | null, clave: string): Promise<void> {
  const { esperas } = claveDe(p);
  const st = state(p);
  const ahora = Date.now();
  const { previo, nuevo } = await apunta(p, frenoCuenta(cuenta), (f) => trasIntento(f, esperas, ahora));
  const cerrada = estaCerrada(nuevo.cuenta, esperas);
  const espera = Math.max(0, Math.ceil((nuevo.hasta - ahora) / 1000));
  if (estaCerrada(previo?.cuenta ?? 0, esperas)) throw rechazo(429, "La clave está cerrada. Entra por WhatsApp para volver a usarla", "cerrada");
  if (previo && previo.hasta > ahora) throw cerrada ? rechazo(429, "La clave se cerró. Entra por WhatsApp para volver a usarla", "cerrada") : rechazo(429, `Espera ${espera} segundos para volver a intentarlo`, "espera", { espera });
  const fila = iusuario ? await p.controllers["claves"]!.get({ iusuario }) : null;
  const buena = await verifyPassword(claveNormal(clave), fila?.hash ?? await hashDeNadie(p), st.pepper);
  if (!buena || !fila) throw rechazo(401, CLAVE_INVALIDA, cerrada ? "cerrada" : "clave", espera > 0 && !cerrada ? { espera } : {});
}

/** La huella de un equipo conocido por una cuenta. */
function huellaEquipo(p: ServerPlugin, iusuario: string, secreto: string): Promise<string> { return firmarHmac(state(p).pepper, `equipo:${iusuario}:${secreto}`); }

/** Entra con el teléfono y la clave corta, desde un equipo que ya entró con esa cuenta. */
export async function entraConClave(p: ServerPlugin, input: unknown, req?: Request): Promise<LoginResult> {
  claveDe(p);
  const leida = ZLoginClaveInput.safeParse(input);
  if (!leida.success) throw new ValidationError(leida.error.issues[0]?.message ?? "Datos inválidos");
  const { identificador, clave, equipo } = leida.data;
  const dev = await equipoDe(p, req);
  const devolver = await apuntaTopes(p, dev, await appDePeticion(p, req) ?? "");
  const iusuario = await usuarioDe(p, identificador);
  const cuenta = iusuario ?? await firmarHmac(state(p).pepper, `nadie:${identificador}`);
  try {
    await comprueba(p, cuenta, iusuario, clave);
  } catch (e) {
    await registrarIntento(p, "fallo", "credenciales", dev, iusuario);
    throw e;
  }
  const id = iusuario!;
  const [u] = await p.controllers["usuarios"]!.select({ fields: ["iusuario", "bactivo"], where: { iusuario: id } });
  if (!u || u.bactivo === false) throw rechazo(403, "Tu usuario está inactivo. Habla con tu administrador", "inactivo");
  // sin equipo conocido la clave no basta; el intento queda apuntado para que esto no sirva de adivinador
  if (!equipo || !(await p.controllers["equipos"]!.get({ iequipo: await huellaEquipo(p, id, equipo) }))) throw rechazo(403, "Es la primera vez que entras desde este equipo. Entra por WhatsApp", "equipo_nuevo");
  await limpiaFreno(p, frenoCuenta(id));
  await devolver();
  await registrarIntento(p, "ok", null, dev, id);
  return openSession(p, id, dev, "clave");
}

/** Pone la clave corta de una persona. Entrar por WhatsApp y ponerla otra vez es la forma de recuperarla. */
export async function poneClave(p: ServerPlugin, iusuario: string, clave: string): Promise<void> {
  const c = claveDe(p);
  const st = state(p);
  const [u] = await p.controllers["usuarios"]!.select({ fields: ["iusuario", "telefono"], where: { iusuario } });
  if (!u) throw new HttpError(404, "Esa persona no existe");
  const telefonos = [...(await identidadesDeUsuario(p, iusuario)).map((i) => i.valor), ...(u.telefono ? [String(u.telefono)] : [])];
  const reparo = reparoDeClave(clave, telefonos, c.comunes);
  if (reparo) throw new ValidationError(reparo);
  const claves = p.controllers["claves"]!;
  const fila = { iusuario, hash: await hashPassword(claveNormal(clave), st.pepper, st.iterations), fhmod: new Date() };
  if (await claves.get({ iusuario })) await claves.put(fila);
  else await claves.post(fila);
  await registrarEvento(p, "clave_corta", dispositivoDe(), { iusuario });
}

/** ¿Esta persona ya tiene clave corta? */
export async function tieneClaveCorta(p: ServerPlugin, iusuario: string): Promise<boolean> { return (await p.controllers["claves"]!.get({ iusuario })) !== null; }

/** Cambia la clave corta de la sesión: si ya hay una, exige la actual y sus fallos cuentan igual que al entrar. */
export async function cambiaClave(p: ServerPlugin, sesion: SessionInfo, input: unknown): Promise<{ ok: true }> {
  const leida = ZCambiarClaveInput.safeParse(input);
  if (!leida.success) throw new ValidationError(leida.error.issues[0]?.message ?? "Datos inválidos");
  if (await tieneClaveCorta(p, sesion.id)) {
    if (!leida.data.actual) throw new ValidationError("Falta la clave actual");
    await comprueba(p, sesion.id, sesion.id, leida.data.actual);
    await limpiaFreno(p, frenoCuenta(sesion.id));
  }
  await poneClave(p, sesion.id, leida.data.nueva);
  return { ok: true };
}

/** Reabre la clave de quien acaba de entrar por WhatsApp (borra sus fallos y su espera). */
export async function reabreClave(p: ServerPlugin, iusuario: string): Promise<void> { await limpiaFreno(p, frenoCuenta(iusuario)); }

/** ¿La clave está cerrada o en espera? (para que la pantalla lo diga antes de probar, en proceso). */
export async function estadoDeClave(p: ServerPlugin, iusuario: string): Promise<{ fallos: number; cerrada: boolean; espera: number }> {
  const f = await frenoDe(p, frenoCuenta(iusuario));
  return { fallos: f?.cuenta ?? 0, cerrada: estaCerrada(f?.cuenta ?? 0, claveDe(p).esperas), espera: Math.max(0, Math.ceil(((f?.hasta ?? 0) - Date.now()) / 1000)) };
}

/** Recuerda el equipo de quien acaba de entrar por WhatsApp. El secreto lo guarda el navegador; aquí queda su huella. */
export async function recuerdaEquipo(p: ServerPlugin, iusuario: string): Promise<string> {
  const secreto = randomId(32);
  await p.controllers["equipos"]!.post({ iequipo: await huellaEquipo(p, iusuario, secreto), iusuario, creado: new Date() });
  return secreto;
}

/** Lo que suma una entrada por WhatsApp si la app usa clave corta: la reabre y recuerda el equipo. */
export async function trasWhatsapp(p: ServerPlugin, iusuario: string): Promise<{ equipo?: string }> {
  if (!cfg(p).clave) return {};
  await reabreClave(p, iusuario);
  return { equipo: await recuerdaEquipo(p, iusuario) };
}

/** Olvida todos los equipos de una persona: la próxima vez entra por WhatsApp. */
export async function olvidaEquipos(p: ServerPlugin, iusuario: string): Promise<number> {
  const c = p.controllers["equipos"]!;
  const filas = await c.select({ fields: ["iequipo"], where: { iusuario } });
  for (const f of filas) await c.delete({ iequipo: f.iequipo });
  return filas.length;
}

// ------------------------------------------------------------------------------------- contraseña

/** Entra con usuario y contraseña. `antesDeAbrir` corre con la contraseña ya comprobada y antes de que haya sesión. */
export async function entraConPassword(p: ServerPlugin, usuario: string, password: string, req?: Request, opts: { app?: string; via?: string; antesDeAbrir?: (iusuario: string) => Promise<void> } = {}): Promise<LoginResult> {
  const st = state(p);
  const dev = req ? await deviceInfo(req, st.trustProxy) : { ...dispositivoDe(), huella: randomId(8) };
  const restante = await bloqueoRestante(p, dev, usuario);
  if (restante > 0) {
    await registrarIntento(p, "bloqueado", "bloqueo", dev, usuario);
    await registrarEvento(p, "bloqueo", dev, { iusuario: usuario, jdata: { restante } });
    throw new HttpError(429, `Demasiados intentos fallidos. Reintenta en ${restante} segundos`);
  }
  const [encontrado] = await p.controllers["usuarios"]!.select({ fields: ["iusuario", "nombre", "hash", "bactivo"], where: { iusuario: usuario } });
  // un usuario local solo entra por la puerta de su app: por la general es como si no existiera
  const u = encontrado && opts.app === undefined && await filaLocalDe(p, usuario) ? undefined : encontrado;
  const valido = await verifyPassword(password, u?.hash ?? await hashDeNadie(p), st.pepper);
  const motivo = motivoDeLogin(u as FilaUsuario | undefined, valido);
  if (motivo) {
    await registrarIntento(p, "fallo", motivo, dev, usuario);
    if (motivo === "usuario_inactivo" && opts.app !== undefined) throw rechazo(403, "Tu usuario está inactivo. Habla con tu administrador", "inactivo");
    throw new HttpError(401, CREDENCIALES_INVALIDAS);
  }
  const iusuario = String(u.iusuario);
  const nuevo = await dispositivoNuevo(p, iusuario, dev);
  if (nuevo) await registrarEvento(p, "dispositivo_nuevo", dev, { iusuario, jdata: { huella: dev.huella, so: dev.so, navegador: dev.navegador } });
  if (nuevo && st.blockNewDevice) {
    await registrarIntento(p, "bloqueado", "dispositivo_nuevo", dev, usuario);
    throw new HttpError(403, "Dispositivo no reconocido. Inicia sesión desde un equipo autorizado");
  }
  if (await viajeImposible(p, iusuario, dev, Date.now())) {
    await registrarEvento(p, "viaje_imposible", dev, { iusuario, jdata: { ip: dev.ip } });
    if (st.travelBlock) {
      await registrarIntento(p, "bloqueado", "viaje_imposible", dev, usuario);
      throw new HttpError(403, "Inicio de sesión desde una ubicación inesperada");
    }
  }
  await opts.antesDeAbrir?.(iusuario);
  await registrarIntento(p, "ok", null, dev, usuario);
  return openSession(p, iusuario, dev, opts.via ?? "password", { dispositivoNuevo: nuevo }, opts.app);
}

// ------------------------------------------------------------------------------------- usuarios locales

/** 404 si la app no usa usuarios locales. */
function exigeLocales(p: ServerPlugin): void { if (!cfg(p).locales) throw new HttpError(404, "Los usuarios con apodo no están configurados"); }

/** La llave de un usuario local: su app y su apodo (la base no deja que se repita). */
const llaveLocal = (app: string, apodo: string): string => `${app}:${apodo}`;

/** La fila local de una persona (`null` si no es local). */
async function filaLocalDe(p: ServerPlugin, iusuario: string): Promise<Record<string, unknown> | null> {
  if (!cfg(p).locales) return null;
  const [f] = await p.controllers["locales"]!.select({ where: { iusuario }, limit: 1 });
  return (f as unknown as Record<string, unknown> | undefined) ?? null;
}

/** Crea un usuario local. La contraseña inicial (la dada o una al azar) se devuelve una vez y hay que cambiarla al entrar. */
export async function creaLocal(p: ServerPlugin, input: LocalInput): Promise<LocalCreado> {
  exigeLocales(p);
  const leida = ZLocalInput.safeParse(input);
  if (!leida.success) throw new ValidationError(leida.error.issues[0]?.message ?? "Datos inválidos");
  const { app, nombre, telefono } = leida.data;
  const apodo = apodoNormal(leida.data.apodo);
  if (!apodo) throw new ValidationError("El apodo va de 3 a 40 letras, cifras, puntos o guiones");
  const password = leida.data.password ?? randomId(9);
  const iusuario = `local_${randomId()}`;
  const locales = p.controllers["locales"]!;
  if (await locales.get({ ilocal: llaveLocal(app, apodo) })) throw new HttpError(409, "Ese apodo ya está en uso");
  try {
    await p.db.kysely.transaction().execute(async (tx) => {
      const ctx = { exec: tx, inTransaction: true };
      // el teléfono va en `contacto`, no en la columna `telefono`: esa sirve para entrar y recibir códigos
      await p.controllers["usuarios"]!.post({ iusuario, nombre: nombre ?? null, password, ...(telefono ? { jdata: { contacto: { telefono } } } : {}) }, ctx);
      await locales.post({ ilocal: llaveLocal(app, apodo), iapp: app, apodo, iusuario, bcambiar: true, creado: new Date() }, ctx);
    });
  } catch (e) {
    if (await locales.get({ ilocal: llaveLocal(app, apodo) })) throw new HttpError(409, "Ese apodo ya está en uso");
    throw e;
  }
  await registrarEvento(p, "local_creado", dispositivoDe(), { iusuario, entidad: "app", entidadId: app });
  return { iusuario, apodo, password };
}

/** Los usuarios locales de una app. */
export async function listaLocales(p: ServerPlugin, app: string): Promise<UsuarioLocal[]> {
  exigeLocales(p);
  const filas = await p.controllers["locales"]!.select({ where: { iapp: app }, orderBy: ["apodo"] });
  return filas.map((f) => ({ iusuario: String(f.iusuario), app: String(f.iapp), apodo: String(f.apodo), debeCambiar: Boolean(f.bcambiar) }));
}

/** Pone otra contraseña a un usuario local (nunca se ve la actual): cierra sus sesiones y tendrá que cambiarla al entrar. */
export async function reponeLocal(p: ServerPlugin, iusuario: string, password: string = randomId(9)): Promise<string> {
  exigeLocales(p);
  const fila = await filaLocalDe(p, iusuario);
  if (!fila) throw new HttpError(404, "Ese usuario no es de una app");
  if (password.length < state(p).minLength) throw new ValidationError(`La contraseña debe tener al menos ${state(p).minLength} caracteres`);
  await p.controllers["locales"]!.put({ ilocal: String(fila["ilocal"]), bcambiar: true });
  await p.controllers["usuarios"]!.put({ iusuario, password });
  await p["logoutAll"]({ id: iusuario });
  await registrarEvento(p, "local_repuesto", dispositivoDe(), { iusuario });
  return password;
}

/** Entra con apodo y contraseña a la app de la petición. En la primera entrada exige una contraseña nueva. */
export async function entraLocal(p: ServerPlugin, input: unknown, req?: Request): Promise<LoginResult> {
  exigeLocales(p);
  const leida = ZLoginLocalInput.safeParse(input);
  if (!leida.success) throw new ValidationError(leida.error.issues[0]?.message ?? "Datos inválidos");
  const app = await appDePeticion(p, req);
  if (!app) throw new HttpError(400, "No se sabe a qué app quieres entrar");
  const { password, nueva } = leida.data;
  const ilocal = llaveLocal(app, apodoNormal(leida.data.apodo) ?? leida.data.apodo.slice(0, 40));
  const fila = await p.controllers["locales"]!.get({ ilocal });
  const antesDeAbrir = async (iusuario: string): Promise<void> => {
    if (!fila?.bcambiar) return;
    if (!nueva) throw rechazo(403, "Cambia la contraseña para entrar por primera vez", "debe_cambiar");
    if (nueva === password) throw new ValidationError("La nueva contraseña debe ser distinta de la actual");
    if (nueva.length < state(p).minLength) throw new ValidationError(`La contraseña debe tener al menos ${state(p).minLength} caracteres`);
    await p.controllers["usuarios"]!.put({ iusuario, password: nueva });
    await p.controllers["locales"]!.put({ ilocal, bcambiar: false });
  };
  // quien no existe entra al mismo camino con un id que nadie tiene
  return await entraConPassword(p, fila ? String(fila.iusuario) : `local:${ilocal}`.slice(0, 120), password, req, { app, via: "local", antesDeAbrir });
}
