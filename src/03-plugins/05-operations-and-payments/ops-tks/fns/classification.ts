/**
 * fns/classification.ts (plugin `tks`) — Discriminacion DETERMINISTA de reportes: un reporte del cliente es (a) algo que
 * resuelve un humano -> TIQUETE, o (b) un error del SISTEMA -> cola de errores. Sin modelo, sin azar y sin red: el mismo
 * texto da el mismo veredicto.
 *
 * Criterio (en orden; gana el primero que se cumple):
 *   1. Telemetria con HTTP >= 500 o una traza: ERROR del sistema.
 *   2. Texto con un fallo tecnico y un sujeto del sistema (app, web, formulario, login, bot, pantalla...): ERROR.
 *   3. Texto con un fallo sobre un sujeto del negocio (pedido, entrega, reserva, plato, producto...): TIQUETE.
 *   4. Texto con una peticion de negocio o de atencion (quiero, necesito, reservar, comprar, cotizar...): TIQUETE.
 *   5. Sin senales concluyentes: TIQUETE por defecto (el humano decide y, si es del sistema, lo escala).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import type { ClassificationContext, ClassificationVerdict } from "../schemas.ts";
import { RULES_CLASSIFICATION } from "../schemas.ts";

/** Fallos tecnicos (lo que dice el cliente cuando algo no anda). */
const FALLA = /\b(no (?:funciona|sirve|carga|abre|guarda|responde|deja|permite|puedo|me deja|me permite)|se (?:cae|cerro|traba)|se queda (?:cargando|en blanco|pegado)|error|falla|fallo|bug|excepcion|crash|roto|rota|colgado|500|502|503)\b/g;

/** Sujeto tecnico: si el fallo lo menciona, es del SISTEMA. */
const SUJETO_SYSTEM = /\b(app|aplicacion|pagina|web|sitio|sistema|plataforma|software|portal|formulario|login|sesion|pantalla|bot|carrito|pasarela|checkout|interfaz|panel|dashboard|api|usuario y clave|contrasena)\b/g;

/** Sujeto del negocio: si el fallo lo menciona, lo resuelve un HUMANO. */
const SUJETO_NEGOCIO = /\b(pedido|pedidos|pedir|compra|comprar|entrega|entregar|domicilio|reserva|reservas|reservar|habitacion|habitaciones|mesa|mesas|cita|agendar|turno|cotizacion|solicitud|reclamo|devolucion|factura|plato|platos|producto|productos|servicio|servicios|menu|stock|inventario|envio)\b/g;

/** Peticion de atencion humana (aunque no haya un sujeto explicito). */
const REQUEST_HUMANO = /\b(quiero|necesito|solicito|deseo|me gustaria|pueden|podrian|ayuda|ayudarme|informacion|precio|precios|disponibilidad|consultar|consulto)\b/g;

/** Minusculas, sin acentos y con los espacios normalizados. */
export function normalizeReport(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
}
/** @deprecated Renombrado a `normalizeReport` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const normalizarReporte = normalizeReport;


/** Los terminos del texto que cumplen una expresion (sin repetir). */
function signalsOf(text: string, re: RegExp): string[] {
  return [...new Set([...text.matchAll(re)].map((m) => m[0]))];
}

/** El veredicto con su motivo, sus senales y el criterio completo. */
function verdictOfClassification(target: "tiquete" | "error", reason: string, signals: string[]): ClassificationVerdict {
  return { destino: target, motivo: reason, senales: signals, reglas: [...RULES_CLASSIFICATION] };
}

/**
 * Decide si un reporte del cliente es un TIQUETE (lo resuelve un humano) o un ERROR del sistema (cola de errores).
 * Funcion pura y determinista: no consulta la base, no llama a un modelo y no depende del reloj.
 */
export function classifyReport(text: string, context: ClassificationContext = {}): ClassificationVerdict {
  const normalized = normalizeReport(text);
  const fallas = signalsOf(normalized, FALLA);
  const systems = signalsOf(normalized, SUJETO_SYSTEM);
  const negocios = signalsOf(normalized, SUJETO_NEGOCIO);
  const requests = signalsOf(normalized, REQUEST_HUMANO);
  const http = context.codigoHttp ?? 0;
  if (http >= 500) return verdictOfClassification("error", "La telemetria trae HTTP " + http + ": es un fallo del sistema.", ["codigoHttp=" + http]);
  if (context.traza && context.traza.trim()) return verdictOfClassification("error", "La telemetria trae una traza de error: es un fallo del sistema.", ["traza"]);
  const tecnico = [...systems, ...(context.pantalla ? ["pantalla=" + context.pantalla] : []), ...(context.ruta ? ["ruta=" + context.ruta] : [])];
  if (fallas.length && tecnico.length) return verdictOfClassification("error", "Fallo tecnico sobre un componente del sistema: va a la cola de errores.", [...fallas, ...tecnico]);
  if (fallas.length && negocios.length) return verdictOfClassification("tiquete", "Fallo sobre un pedido, entrega o reserva: lo resuelve un humano.", [...fallas, ...negocios]);
  if (negocios.length) return verdictOfClassification("tiquete", "Peticion de negocio: la atiende un humano con un tiquete.", negocios);
  if (requests.length) return verdictOfClassification("tiquete", "Peticion de atencion humana: se abre un tiquete.", requests);
  if (fallas.length) return verdictOfClassification("tiquete", "El reporte no alcanza a probar un fallo del sistema: un humano lo revisa.", fallas);
  return verdictOfClassification("tiquete", "Sin senales de fallo del sistema: se abre un tiquete para atencion humana.", []);
}
/** @deprecated Renombrado a `classifyReport` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const clasificarReporte = classifyReport;

