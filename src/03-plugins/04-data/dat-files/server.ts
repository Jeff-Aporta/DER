/**
 * Plugin de gestión de archivos (server): las filas, las rutas y las URLs firmadas. Aquí NO hay lógica: la lógica vive
 * en el catálogo (`fns/`: qué se acepta, la clave del objeto, la ruta de la carpeta, la URL firmada y el almacén
 * vinculado); este fichero CABLEA (los handlers de las rutas, los hooks de entidad y el `setup`). Los bytes los mueve
 * el almacén que vincula el consumidor (`services.almacen` o `servicios.vincular("almacen", …)`): DER no conoce ningún
 * servicio de almacenamiento.
 *
 * ```ts
 * const archivos = createServer(filesServer, { db, cfg: { secret: "env:JWT_SECRET" }, services: { almacen: miAlmacen } });
 * const fila = await archivos.guardar({ bytes, nombre: "captura.png", mime: "image/png", origin: "errores", idorigin: "h" }, ctx);
 * await archivos.publico(fila, ctx);          // con URL firmada
 * await archivos.olvidarDe("errores", ["h"]); // borra filas y objetos
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/archivos.md
 */
import { HttpError, NotFoundError, Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { unique } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { stampSignup, stampChange } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { firmarHmac, verifyHmac } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { ipReal, serviceOf } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { filesPlugin } from "./client.ts";
import { baseOfDownload, fileKey, expirationOf, readBinary, reasonRejection, routeOfFolder, signedUrl } from "./fns/files.ts";
import { storageOf, brandPlugin, pluginOf } from "./fns/server.ts";
import { RENAMES_FILES } from "./schemas.ts";
import type { Archivo, FilePublic, FilesConfig, TreeFiles, Folder, DataSave, PoliticaFiles } from "./schemas.ts";
import { MEGA, ZFilesConfig, ZMoveInput, ZUploadQuery, MCP_FILES } from "./schemas.ts";

export * from "./client.ts";

/** JSON del server de gestión de archivos: `filesPlugin` + handlers, hooks y acciones. */
export const filesServer: ServerPluginDef = Obj.insert(filesPlugin, {
  renombres: RENAMES_FILES,
  mcp: MCP_FILES,
  cfg: ZFilesConfig,
  entities: {
    archivos: {
      hooks: {
        /** Cada fila borrada se lleva su objeto del almacén (también por CRUD). */
        async afterDelete(this: ServerController<any>, row: Archivo) {
          const p = pluginOf(this);
          if (p && row?.clave) await storageOf(p).borrar(String(row.clave)).catch((e: unknown) => console.error("[archivos] borrar objeto", String(e)));
        },
        /** Igual en el borrado en plural. */
        async afterDeleteList(this: ServerController<any>, rows: Archivo[]) {
          const p = pluginOf(this);
          if (p) await Promise.all(rows.filter((f) => f?.clave).map((f) => storageOf(p).borrar(String(f.clave)).catch((e: unknown) => console.error("[archivos] borrar objeto", String(e)))));
        },
      },
      indexes: [{ columns: ["origin", "idorigin"], name: "ix_archivos_origen" }],
      paths: {
        uploadFile: {
          /** Valida tamaño y tipo, deja que la política autorice y guarda objeto + fila. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
            const q = validado(ZUploadQuery, Object.fromEntries(i.query));
            const politica = serviceOf<PoliticaFiles>(this, "politicaArchivos");
            const decision = await politica?.alSubir?.(q, ctx);
            const maxBytes = await politica?.limiteBytes?.(ctx) ?? (this.cfg as FilesConfig).maxMb * MEGA;
            const long = Number(i.request.headers.get("content-length") ?? 0);
            if (long > maxBytes + 64 * 1024) throw new HttpError(413, `El archivo supera ${Math.round(maxBytes / MEGA)} MB`);
            const header = i.request.headers.get("x-archivo-nombre");
            const { bytes, nombre: name, mime } = await readBinary(i.request, q.nombre ?? (header ? decodeURIComponent(header) : undefined));
            const row = await this["guardar"]({ bytes, nombre: name, mime, icarpeta: q.icarpeta ?? null, origin: q.origin ?? null, idorigin: q.idorigin ?? null, ancho: q.ancho ?? null, alto: q.alto ?? null, duracion: q.duracion ?? null, maxBytes, ...(decision ?? {}) }, ctx);
            return this["publico"](row, ctx);
          },
        },
        fileUrl: {
          /** URL firmada, si la política (o ser dueño) lo permite. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
            const row = await this.controllers["archivos"]!.get({ iarchivo: i.params["iarchivo"] ?? "" }, { ...ctx, include: {} }) as Archivo | null;
            if (!row) throw new NotFoundError(`El archivo ${i.params["iarchivo"]} no existe`);
            if (!(await this["puedeVer"](row, ctx))) throw new HttpError(403, "No tienes acceso a este archivo");
            return this["publico"](row, ctx);
          },
        },
        downloadFile: {
          /** `GET archivos/s/descarga?clave=&exp=&sig=`: pública pero firmada, así sirve en `<img>`/`<audio>`. */
          async handler(this: ServerPlugin, i: ExtraRouteInput) {
            const key = i.query.get("clave") ?? "";
            const exp = Number(i.query.get("exp"));
            const sig = i.query.get("sig") ?? "";
            if (!key || !Number.isInteger(exp) || !sig) throw new ValidationError("Falta la firma");
            const ahora = Math.floor(Date.now() / 1000);
            if (exp < ahora) throw new HttpError(403, "El enlace venció");
            if (!(await verifyHmac((this.cfg as FilesConfig).secret, `archivo:${key}:${exp}`, sig))) throw new HttpError(403, "Firma inválida");
            const obj = await storageOf(this).bajar(key);
            if (!obj) throw new NotFoundError("No encontrado");
            const name = key.split("/").pop() ?? "archivo";
            const headers = new Headers({ "content-type": obj.mime ?? "application/octet-stream", "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(name)}`, "cache-control": `private, max-age=${Math.max(0, exp - ahora)}`, "x-content-type-options": "nosniff" });
            if (obj.bytes !== undefined) headers.set("content-length", String(obj.bytes));
            return new Response(i.request.method === "HEAD" ? null : obj.cuerpo, { status: 200, headers });
          },
        },
        moveFile: {
          /** Cambia de carpeta. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
            const { icarpeta } = validado(ZMoveInput, i.body);
            const ctrl = this.controllers["archivos"]!;
            const row = await ctrl.get({ iarchivo: i.params["iarchivo"] ?? "" }, { ...ctx, include: {} }) as Archivo | null;
            if (!row) throw new NotFoundError(`El archivo ${i.params["iarchivo"]} no existe`);
            if (!(await this["puedeVer"](row, ctx))) throw new HttpError(403, "No tienes acceso a este archivo");
            const nueva = await ctrl.put(ctrl.pojo({ iarchivo: row.iarchivo, icarpeta, ...stampChange() }), ctx) as Archivo;
            return this["publico"](nueva, ctx);
          },
        },
        fileTree: {
          /** Contenido de una carpeta: subcarpetas y archivos visibles, con su URL. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<TreeFiles> {
            const dato = i.query.get("icarpeta");
            const icarpeta = dato ?? null;
            const folder = icarpeta ? await this.controllers["carpetas"]!.get({ icarpeta }, { ...ctx, include: {} }) as Folder | null : null;
            if (icarpeta && !folder) throw new NotFoundError(`La carpeta ${icarpeta} no existe`);
            const [folders, rows] = await Promise.all([
              this.controllers["carpetas"]!.query({ where: { ipadre: icarpeta }, orderBy: "nombre", pageSize: 200 }, { ...ctx, include: {} }) as Promise<Folder[]>,
              this.controllers["archivos"]!.query({ where: { icarpeta }, orderBy: "nombre", pageSize: 200 }, { ...ctx, include: {} }) as Promise<Archivo[]>,
            ]);
            const visible = [];
            for (const f of rows) if (await this["puedeVer"](f, ctx)) visible.push(f);
            return { carpeta: folder, carpetas: folders, archivos: await Promise.all(visible.map((f) => this["publico"](f, ctx) as Promise<FilePublic>)) };
          },
        },
      },
    },
    carpetas: {
      hooks: {
        /** La ruta se deriva del padre; el consumidor nunca la escribe a mano. */
        async prePost(this: ServerController<any>, c: Folder, ctx: ServerCtx) {
          const parent = c.ipadre ? await this.get({ icarpeta: c.ipadre }, { ...ctx, include: {} }) as Folder | null : null;
          if (c.ipadre && !parent) return `La carpeta padre ${c.ipadre} no existe`;
          c.ruta = routeOfFolder(parent?.ruta ?? null, c.nombre);
          const p = pluginOf(this);
          Object.assign(c, stampSignup(ctx, { ip: p ? ipReal(p, ctx.request) : null }));
          return null;
        },
      },
      indexes: [{ columns: ["ipadre", "nombre"], unique, name: "ux_dat_carpetas_nombre" }],
    },
  },
  setup(this: ServerPlugin) {
    for (const c of this.list) brandPlugin(c, this);
    /** Guarda objeto + fila; si la fila falla, borra el objeto (D1 no tiene transacciones). */
    this["guardar"] = async (d: DataSave, ctx: Partial<ServerCtx> = {}): Promise<Archivo> => {
      const cfg = this.cfg as FilesConfig;
      const maxBytes = d.maxBytes ?? cfg.maxMb * MEGA;
      const reason = reasonRejection(d.nombre, d.mime, d.bytes.length, maxBytes);
      if (reason) throw new HttpError(d.bytes.length > maxBytes ? 413 : 415, reason);
      const prefix = d.prefijo ?? d.origin ?? "general";
      const key = fileKey(prefix, new Date(), d.nombre);
      const storage = storageOf(this);
      await storage.subir(key, d.bytes, { mime: d.mime, nombre: d.nombre.slice(0, 200) });
      const ctrl = this.controllers["archivos"]!;
      try {
        // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
        const stamp = { ...(d.apporigin === undefined ? {} : { apporigin: d.apporigin }), ...(d.pagina === undefined ? {} : { pagina: d.pagina }), ip: d.ip ?? ipReal(this, ctx.request) };
        return (await ctrl.post(ctrl.pojo({ ...stampSignup(ctx, stamp), ...d.extras, clave: key, nombre: d.nombre.slice(0, 200), mime: d.mime.slice(0, 120), bytes: d.bytes.length, icarpeta: d.icarpeta ?? null, origin: d.origin ?? null, idorigin: d.idorigin ?? null, ancho: d.ancho ?? null, alto: d.alto ?? null, duracion: d.duracion ?? null }), ctx)) as Archivo;
      } catch (err) {
        await storage.borrar(key);
        throw err;
      }
    };
    /** La fila como la ve un cliente, con URL firmada de corta vida. */
    this["publico"] = async (a: Archivo, ctx: Partial<ServerCtx> = {}, base?: string): Promise<FilePublic> => {
      const cfg = this.cfg as FilesConfig;
      const key = String(a.clave);
      const { exp, expira: expires } = expirationOf(cfg.ttlSeg, Date.now());
      const sig = await firmarHmac(cfg.secret, `archivo:${key}:${exp}`);
      const origin = ctx.request ? new URL(ctx.request.url).origin : "";
      const baseUrl = base ?? baseOfDownload(origin, ctx.state?.["basePath"] as string | null ?? null);
      return { iarchivo: String(a.iarchivo), nombre: String(a.nombre), mime: String(a.mime), bytes: Number(a.bytes), ancho: a.ancho == null ? null : Number(a.ancho), alto: a.alto == null ? null : Number(a.alto), duracion: a.duracion == null ? null : Number(a.duracion), origin: a.origin ?? null, idorigin: a.idorigin ?? null, url: signedUrl(baseUrl, key, exp, sig), expira: expires };
    };
    /** ¿La sesión ve este archivo? La política manda; sin ella, lo propio y lo que no tiene dueño usuario. */
    this["puedeVer"] = async (a: Archivo, ctx: ServerCtx): Promise<boolean> => {
      const politica = serviceOf<PoliticaFiles>(this, "politicaArchivos");
      if (politica?.puedeVer) {
        const seen = await politica.puedeVer(a, ctx);
        return seen;
      }
      if (a.propietario_tipo !== "usuario") return true;
      return String(ctx.session?.id ?? "") === String(a.propietario);
    };
    /** Archivos relacionados con filas de otra tabla. */
    this["archivosDe"] = (origin: string, ids: string[]): Promise<Archivo[]> => {
      return this.controllers["archivos"]!.query({ where: { origin, idorigin: { in: ids } }, pageSize: this.controllers["archivos"]!.entity.maxPageSize }) as Promise<Archivo[]>;
    };
    /** Borra los archivos de esas filas (objeto + fila); devuelve cuántos. */
    this["olvidarDe"] = async (origin: string, ids: string[]): Promise<number> => {
      const rows = await this["archivosDe"](origin, ids) as Archivo[];
      await Promise.all(rows.map((f) => this.controllers["archivos"]!.delete({ iarchivo: f.iarchivo })));
      return rows.length;
    };
  },
}) as ServerPluginDef;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `filesServer` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const archivosServer = filesServer;
