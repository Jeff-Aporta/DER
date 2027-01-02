/**
 * vivo-entrada.ts — la ENTRADA del bundle del canal en vivo (lo que el navegador importa por CDN).
 *
 * Solo lo del NAVEGADOR: el canal (`crearVivo`) y las constantes del contrato. Nada del servidor.
 *
 * `deno task vivo:bundle`
 */
export { crearVivo } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/fns/cliente.ts";
export {
  ESTADO_ABIERTO,
  ESTADOS_CANAL,
  ESPERA_MAX_MS,
  ESPERA_MIN_MS,
  SILENCIO_CANAL_MS,
  VENTANA_RAFTA_MS,
  VERSION_PROTOCOLO,
} from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/schemas.ts";
