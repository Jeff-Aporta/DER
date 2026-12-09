/**
 * Plugin de gestión de archivos (server): las filas, las rutas y las URLs firmadas. Aquí NO hay lógica: la lógica vive
 * en `fns/` (qué se acepta, la clave del objeto, la ruta de la carpeta y la URL firmada); este fichero CABLEA (los
 * handlers de las rutas, los hooks de entidad y el `setup`). Los bytes los mueve el almacén que vincula el consumidor
 * (`services.almacen` o `servicios.vincular("almacen", …)`): DER no conoce ningún servicio de almacenamiento.
 *
 * ```ts
 * const archivos = createServer(archivosServer, { db, cfg: { secret: "env:JWT_SECRET" }, services: { almacen: miAlmacen } });
 * const fila = await archivos.guardar({ bytes, nombre: "captura.png", mime: "image/png", origin: "errores", idorigin: "17" }, ctx);
 * await archivos.publico(fila, ctx);          // con URL firmada
 * await archivos.olvidarDe("errores", ["17"]); // borra filas y objetos
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/archivos.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { unique } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { archivosPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/index.ts";
import { arbolArchivos, borraObjeto, borraObjetos, descargarArchivo, guardaArchivo, archivoPublico, moverArchivo, puedeVerArchivo, prePostCarpeta, registraPlugins, subirArchivo, urlArchivo, archivosDe, olvidaDe } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/fns/servidor.ts";
import type { Archivo, Carpeta, DatosGuardar } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/schemas.ts";
import { MCP_ARCHIVOS, ZArchivosConfig } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/index.ts";

/** JSON del server de gestión de archivos: `archivosPlugin` + handlers, hooks y `ops`. */
export const archivosServer: ServerPluginDef = Obj.insert(archivosPlugin, {
  mcp: MCP_ARCHIVOS,
  cfg: ZArchivosConfig,
  entities: {
    archivos: {
      hooks: {
        /** Cada fila borrada se lleva su objeto del almacén (también por CRUD). */
        async afterDelete(this: ServerController<any>, fila: Archivo) { await borraObjeto(this, fila); },
        /** Igual en el borrado en plural. */
        async afterDeleteList(this: ServerController<any>, filas: Archivo[]) { await borraObjetos(this, filas); },
      },
      indexes: [{ columns: ["origin", "idorigin"], name: "ix_archivos_origen" }],
      paths: {
        subirArchivo: {
          /** Valida tamaño y tipo, deja que la política autorice y guarda objeto + fila. */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) { return subirArchivo(this, i, ctx); },
        },
        urlArchivo: {
          /** URL firmada, si la política (o ser dueño) lo permite. */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) { return urlArchivo(this, i, ctx); },
        },
        descargarArchivo: {
          /** `GET archivos/descarga?clave=&exp=&sig=`: pública pero firmada, así sirve en `<img>`/`<audio>`. */
          handler(this: ServerPlugin, i: ExtraRouteInput) { return descargarArchivo(this, i); },
        },
        moverArchivo: {
          /** Cambia de carpeta. */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) { return moverArchivo(this, i, ctx); },
        },
        arbolArchivos: {
          /** Contenido de una carpeta: subcarpetas y archivos visibles, con su URL. */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) { return arbolArchivos(this, i, ctx); },
        },
      },
    },
    carpetas: {
      hooks: {
        /** La ruta se deriva del padre; el consumidor nunca la escribe a mano. */
        prePost(this: ServerController<any>, c: Carpeta, ctx: ServerCtx) { return prePostCarpeta(this, c, ctx); },
      },
      indexes: [{ columns: ["ipadre", "nombre"], unique, name: "ux_dat_carpetas_nombre" }],
    },
  },
  setup(this: ServerPlugin) {
    registraPlugins(this);
    /** Guarda objeto + fila; si la fila falla, borra el objeto (D1 no tiene transacciones). */
    this["guardar"] = (d: DatosGuardar, ctx: Partial<ServerCtx> = {}) => guardaArchivo(this, d, ctx);
    /** La fila como la ve un cliente, con URL firmada de corta vida. */
    this["publico"] = (a: Archivo, ctx: Partial<ServerCtx> = {}, base?: string) => archivoPublico(this, a, ctx, base);
    /** ¿La sesión ve este archivo? La política manda; sin ella, lo propio y lo que no tiene dueño usuario. */
    this["puedeVer"] = (a: Archivo, ctx: ServerCtx) => puedeVerArchivo(this, a, ctx);
    /** Archivos relacionados con filas de otra tabla. */
    this["archivosDe"] = (origin: string, ids: (string | number)[]) => archivosDe(this, origin, ids);
    /** Borra los archivos de esas filas (objeto + fila); devuelve cuántos. */
    this["olvidarDe"] = (origin: string, ids: (string | number)[]) => olvidaDe(this, origin, ids);
  },
}) as ServerPluginDef;
