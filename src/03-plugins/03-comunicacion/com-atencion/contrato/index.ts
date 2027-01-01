/**
 * contrato/index.ts (plugin de atención) — la entrada del CONTRATO del mensaje: sus columnas (`tablas.ts`), sus formas y
 * reglas (`schemas.ts`) y, aquí, lo que se calcula de ellas igual en el front, el API y el agente: qué cabe en cada canal,
 * qué tipo es un contenido y en qué estado va un mensaje según sus envíos.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import type { CanalAtencion, Capacidades, Contenido, Entrega, FaltaContenido, MensajeAtencion } from "./schemas.ts";

export * from "./schemas.ts";
export * from "./tablas.ts";

const MB = 1024 * 1024;

/** Lo que admite cada canal (tamaños en bytes, largos en caracteres). */
export const CAPACIDADES: Readonly<Record<CanalAtencion, Capacidades>> = {
  whatsapp: { canal: "whatsapp", texto: 4096, pie: 1024, archivos: { imagen: 5 * MB, audio: 16 * MB, video: 16 * MB, documento: 100 * MB, sticker: 0.5 * MB }, opciones: { maximo: 10, titulo: 24, descripcion: 72 }, cobro: true, ubicacion: true, contactos: true, reaccion: true, cita: true },
  telegram: { canal: "telegram", texto: 4096, pie: 1024, archivos: { imagen: 10 * MB, audio: 50 * MB, video: 50 * MB, documento: 50 * MB, sticker: 0.5 * MB }, opciones: { maximo: 100, titulo: 64, descripcion: 200 }, cobro: true, ubicacion: true, contactos: true, reaccion: true, cita: true },
  messenger: { canal: "messenger", texto: 2000, pie: 0, archivos: { imagen: 25 * MB, audio: 25 * MB, video: 25 * MB, documento: 25 * MB, sticker: 0 }, opciones: { maximo: 13, titulo: 20, descripcion: 0 }, cobro: true, ubicacion: false, contactos: false, reaccion: true, cita: false },
  instagram: { canal: "instagram", texto: 1000, pie: 0, archivos: { imagen: 8 * MB, audio: 25 * MB, video: 25 * MB, documento: 25 * MB, sticker: 0 }, opciones: { maximo: 13, titulo: 20, descripcion: 0 }, cobro: true, ubicacion: false, contactos: false, reaccion: true, cita: false },
};

/** Canales donde solo se contesta mientras dura la ventana desde lo último que escribió el cliente, y cómo se dice cuando se cierra. */
export const CANALES_CON_VENTANA: Readonly<Partial<Record<CanalAtencion, string>>> = {
  whatsapp: "La ventana de servicio de WhatsApp (24 h) está cerrada: hay que esperar a que el cliente vuelva a escribir",
  messenger: "Pasaron 24 h desde su último mensaje: Messenger solo deja escribirle cuando vuelva a escribir",
  instagram: "Pasaron 24 h desde su último mensaje: Instagram solo deja escribirle cuando vuelva a escribir",
};

/** El texto que acompaña a unas opciones tiene un tope propio, menor que el de un mensaje de texto. */
const bodyLimit = (c: Contenido, cap: Capacidades): number => c.opciones?.length ? Math.min(cap.texto, 1024) : cap.texto;

/**
 * Qué NO cabe de un contenido en un canal, y por qué, antes de enviarlo (lista vacía = cabe entero). Es la misma función en
 * el front, el API y el agente.
 */
export function ajustarA(contenido: Contenido, capacidades: Capacidades): FaltaContenido[] {
  const faults: FaltaContenido[] = [];
  const tooLong = (ruta: string, v: string | null | undefined, max: number): void => {
    if ((v?.length ?? 0) > max) faults.push({ ruta, motivo: `Tiene ${v!.length} caracteres y ${capacidades.canal} admite ${max}` });
  };
  const unsupported = (ruta: "cobro" | "ubicacion" | "contactos" | "reaccion" | "ireply", present: boolean, allowed: boolean): void => {
    if (present && !allowed) faults.push({ ruta, motivo: `${capacidades.canal} no permite ${ruta === "ireply" ? "citar un mensaje" : ruta}` });
  };
  tooLong("texto", contenido.texto, bodyLimit(contenido, capacidades));
  for (const [i, a] of (contenido.archivos ?? []).entries()) {
    const max = capacidades.archivos[a.clase];
    if (!max) faults.push({ ruta: `archivos[${i}].clase`, motivo: `${capacidades.canal} no permite archivos de clase ${a.clase}` });
    else if ((a.bytes ?? 0) > max) faults.push({ ruta: `archivos[${i}].bytes`, motivo: `Pesa ${(a.bytes! / MB).toFixed(1)} MB y ${capacidades.canal} admite ${max / MB} MB` });
    tooLong(`archivos[${i}].pie`, a.pie, capacidades.pie);
  }
  const options = contenido.opciones ?? [];
  if (options.length > capacidades.opciones.maximo) faults.push({ ruta: "opciones", motivo: capacidades.opciones.maximo ? `Hay ${options.length} opciones y ${capacidades.canal} admite ${capacidades.opciones.maximo}` : `${capacidades.canal} no permite opciones` });
  for (const [i, o] of options.entries()) {
    tooLong(`opciones[${i}].titulo`, o.titulo, capacidades.opciones.titulo);
    tooLong(`opciones[${i}].descripcion`, o.descripcion, capacidades.opciones.descripcion);
  }
  unsupported("cobro", Boolean(contenido.cobro), capacidades.cobro);
  unsupported("ubicacion", Boolean(contenido.ubicacion), capacidades.ubicacion);
  unsupported("contactos", Boolean(contenido.contactos?.length), capacidades.contactos);
  unsupported("reaccion", Boolean(contenido.reaccion), capacidades.reaccion);
  unsupported("ireply", Boolean(contenido.ireply), capacidades.cita);
  return faults;
}

/** Qué es un mensaje según lo que lleva. Un cobro manda sobre las opciones, y estas sobre el archivo. */
export function tipoDe(c: Partial<Contenido>): MensajeAtencion["tipo"] {
  if (c.reaccion) return "reaccion";
  if (c.cobro) return "cobro";
  if (c.opciones?.length) return "opciones";
  if (c.archivos?.length) return c.archivos[0]!.clase;
  if (c.ubicacion) return "ubicacion";
  return c.contactos?.length ? "contacto" : "texto";
}

/** El contenido de un mensaje ya guardado, listo para componer otro igual. */
export function contenidoDe(m: MensajeAtencion): Contenido {
  const pick = <T extends object, K extends keyof T>(o: T, keys: readonly K[]): Pick<T, K> => Object.fromEntries(keys.filter((k) => o[k] !== null).map((k) => [k, o[k]])) as Pick<T, K>;
  return {
    ...(m.texto === null ? {} : { texto: m.texto }),
    ...(m.archivos.length ? { archivos: m.archivos.map((a) => pick(a, ["iarchivo", "clase", "pie", "segundos", "nombre", "mime", "bytes"])) } : {}),
    ...(m.opciones.length ? { opciones: m.opciones.map((o) => pick(o, ["titulo", "descripcion", "seccion"])) } : {}),
    ...(m.cobro ? { cobro: pick(m.cobro, ["ipedido", "valor", "moneda", "asume", "enlace"]) } : {}),
    ...(m.ubicacion ? { ubicacion: pick(m.ubicacion, ["lat", "lng", "nombre", "direccion"]) } : {}),
    ...(m.contactos.length ? { contactos: m.contactos.map((c) => pick(c, ["nombre", "telefono"])) } : {}),
    ...(m.reaccion ? { reaccion: pick(m.reaccion, ["idestino", "emoji"]) } : {}),
    ...(m.ireply ? { ireply: m.ireply } : {}),
  };
}

/** Avance de cada estado: el del mensaje es el menos avanzado de sus envíos. */
const RANK: Readonly<Record<string, number>> = { fallido: 0, sin_confirmar: 1, pendiente: 2, recibido: 3, enviado: 3, entregado: 4, leido: 5 };

/** El último intento de cada parte del mensaje, en orden. */
export function entregasVigentes<T extends Pick<Entrega, "orden" | "intento">>(entregas: readonly T[]): T[] {
  const last = new Map<number, T>();
  for (const e of entregas) if ((last.get(e.orden)?.intento ?? 0) < e.intento) last.set(e.orden, e);
  return [...last.values()].sort((a, b) => a.orden - b.orden);
}

/** El estado de un mensaje según sus envíos: el menos avanzado de los vigentes (`null` si no hay ninguno). */
export function estadoDeEntregas(entregas: readonly Pick<Entrega, "orden" | "intento" | "estado">[]): MensajeAtencion["estado"] | null {
  const current = entregasVigentes(entregas);
  return current.length ? current.reduce((a, b) => (RANK[b.estado] ?? 0) < (RANK[a.estado] ?? 0) ? b : a).estado : null;
}

/** El fallo que explica por qué un mensaje no salió: el del primer envío vigente que lo tenga. */
export const falloDeEntregas = (entregas: readonly Entrega[]): Entrega | null => entregasVigentes(entregas).find((e) => e.motivo !== null || e.error !== null) ?? null;
