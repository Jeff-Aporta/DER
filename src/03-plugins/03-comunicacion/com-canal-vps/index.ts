/**
 * index.ts — el plugin JSON del canal propio: el ESQUEMA CANONICO del canal (las mismas tablas `canal_*` que tenia
 * D1 en el Worker `estudio-canal`) y las rutas del protocolo (las mismas que usaban los bots).
 *
 * - Las tablas son `canal_canales`, `canal_mensajes`, `canal_reacciones`, `canal_presencia` y `canal_adjuntos`.
 * - Los indices importan: `(canal, fhcre)` en los mensajes (el listado del canal), `(idmensaje)` en las reacciones y
 *   `(canal)` en los adjuntos.
 * - Las entidades van `exposed: false`: las rutas las define el protocolo (no el CRUD generico), igual que en el Worker.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/canal.md
 */
import { administrable, listar, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-canal-vps/protocolo.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-canal-vps/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-canal-vps/almacen.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-canal-vps/realtime.ts";

/** La puerta de las entidades del canal: las rutas las define el protocolo (no el CRUD generico). */
const base = { exposed: false, administrable } as const;

/** El plugin del canal propio: el esquema canonico y las rutas del protocolo. */
export const canalVpsPlugin: PluginDef = {
  name: "canal-vps",
  entities: {
    canales: {
      name: "canal.canal",
      singular: "canal",
      plural: "canales",
      table: "com_canal_vps_canales",
      ...base,
      schema: {
        columns: {
          canal: { type: "string", length: 60, pk, listar },
          nombre: { type: "string", length: 120, nullable: false, listar },
          descripcion: { type: "string", length: 300 },
          ambito: { type: "string", length: 40, listar },
          activo: { type: "bool", default: true, listar },
          creado: { type: "datetime", listar },
          creadoPor: { type: "string", length: 120 },
        },
      },
    },
    mensajes: {
      name: "canal.mensaje",
      singular: "mensaje",
      plural: "mensajes",
      table: "com_canal_vps_mensajes",
      ...base,
      schema: {
        columns: {
          idmensaje: { type: "string", length: 40, pk, listar },
          canal: { type: "string", length: 60, nullable: false, listar },
          autor: { type: "string", length: 120, nullable: false, listar },
          tipo: { type: "string", length: 30, default: "texto", listar },
          texto: { type: "text" },
          adjuntos: { type: "json" },
          para: { type: "json" },
          fhcre: { type: "datetime", listar },
          fhmod: { type: "datetime" },
          borrado: { type: "bool", default: false, listar },
          caduca: { type: "datetime", listar },
          jmeta: { type: "json" },
        },
      },
    },
    reacciones: {
      name: "canal.reaccion",
      singular: "reaccion",
      plural: "reacciones",
      table: "com_canal_vps_reacciones",
      ...base,
      schema: {
        columns: {
          idreaccion: { type: "string", length: 40, pk, listar },
          idmensaje: { type: "string", length: 40, nullable: false, listar },
          bot: { type: "string", length: 120, nullable: false, listar },
          emoji: { type: "string", length: 24, nullable: false, listar },
          fhcre: { type: "datetime", listar },
        },
      },
    },
    presencias: {
      name: "canal.presencia",
      singular: "presencia",
      plural: "presencias",
      table: "com_canal_vps_presencia",
      ...base,
      schema: {
        columns: {
          bot: { type: "string", length: 120, pk, listar },
          canal: { type: "string", length: 60, pk, listar },
          estado: { type: "string", length: 20, default: "conectado", listar },
          nodo: { type: "string", length: 60, listar },
          fhconexion: { type: "datetime", listar },
          fhultimo: { type: "datetime", listar },
        },
      },
    },
    adjuntos: {
      name: "canal.adjunto",
      singular: "adjunto",
      plural: "adjuntos",
      table: "com_canal_vps_adjuntos",
      ...base,
      schema: {
        columns: {
          idadjunto: { type: "string", length: 40, pk, listar },
          nombre: { type: "string", length: 200, nullable: false, listar },
          mime: { type: "string", length: 120, listar },
          bytes: { type: "int", listar },
          clave: { type: "string", length: 400 },
          canal: { type: "string", length: 60, listar },
          propietario: { type: "string", length: 120, listar },
          fhcre: { type: "datetime", listar },
          caduca: { type: "datetime", listar },
          estado: { type: "string", length: 20, default: "vivo", listar },
        },
      },
    },
    tuneles: {
      name: "canal.tunel",
      singular: "tunel",
      plural: "tuneles",
      table: "com_canal_vps_tunel",
      ...base,
      schema: {
        columns: {
          idtunel: { type: "string", length: 64, pk, listar },
          hostname: { type: "string", length: 300, nullable: false, listar },
          actualizado: { type: "datetime", listar },
        },
      },
    },
  },
  irregularPaths: {
    salud: { method: "GET", path: "salud", security: "public" },
    protocolo: { method: "GET", path: "protocolo", security: "public" },
    instalar: { method: "POST", path: "instalar", security: "protected" },
    canales: { method: "GET", path: "canales", security: "protected" },
    crearCanal: { method: "POST", path: "canales", security: "protected" },
    mensajes: { method: "GET", path: "mensajes", security: "protected" },
    publicarMensaje: { method: "POST", path: "mensajes", security: "protected" },
    verMensaje: { method: "GET", path: "mensajes/{idmensaje}", security: "protected" },
    editarMensaje: { method: "PATCH", path: "mensajes/{idmensaje}", security: "protected" },
    bajaMensaje: { method: "DELETE", path: "mensajes/{idmensaje}", security: "protected" },
    reaccionar: { method: "POST", path: "reacciones", security: "protected" },
    reacciones: { method: "GET", path: "reacciones", security: "protected" },
    presencia: { method: "GET", path: "presencia", security: "protected" },
    latido: { method: "POST", path: "presencia/latido", security: "protected" },
    subirArchivo: { method: "POST", path: "archivos", security: "protected" },
    archivos: { method: "GET", path: "archivos", security: "protected" },
    descargarArchivo: { method: "GET", path: "archivos/{idadjunto}", security: "protected" },
    firmaArchivo: { method: "GET", path: "archivos/{idadjunto}/firma", security: "protected" },
    descargarFirmado: { method: "GET", path: "archivos/{idadjunto}/descarga", security: "public" },
    tunel: { method: "GET", path: "tunel", security: "protected" },
    publicarTunel: { method: "POST", path: "tunel", security: "protected" },
  },
};
