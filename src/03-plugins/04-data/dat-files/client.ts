/**
 * Plugin de gestión de archivos: el JSON TRANSVERSAL. Carpetas y archivos como en un sistema de ficheros; `origin` + `idorigin`
 * relacionan un archivo con una fila de cualquier otra tabla (p. ej. `errores` / `h`). El almacén lo pone el consumidor.
 *
 *   archivos_carpetas (icarpeta, ipadre, nombre, ruta, + auditoría)
 *   archivos (iarchivo, icarpeta, nombre, clave, mime, bytes, ancho, alto, duracion, origin, idorigin, + auditoría)
 *
 * ```ts
 * const archivos = createClient(filesPlugin, { baseUrl: "/api", headers: auth.headers });
 * const a = await archivos.uploadFile(blob, { origin: "errores", idorigin: "h" });
 * await archivos.fileTree();  await archivos.moveFile(a.iarchivo, { icarpeta: "2" });
 * await archivos.controllers.archivos.query({ where: { origin: "errores", idorigin: "h" } });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/archivos.md
 */
import { administrable, b36, exposed, nonNullable, pk, pks, security, unique } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { COLUMNAS_AUDITORIA } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import type { ArchivoPublico, ArbolArchivos, MoverInput, UploadOptions } from "./schemas.ts";
import { queryDeSubida } from "./fns/files.ts";

export * from "./schemas.ts";
export * from "./fns/files.ts";

/** JSON transversal de gestión de archivos: carpetas y archivos, con sus paths de operación. */
export const filesPlugin: PluginDef = {
  name: "archivos",
  description: "Guarda archivos y carpetas como un disco: CRUD, árbol, URLs firmadas de descarga y vínculo libre de un archivo con cualquier registro de la app. El almacenamiento físico lo vincula el consumidor.",
  singular: "archivos",
  plural: "archivos/s",
  entities: {
    carpetas: {
      name: "@name.carpeta",
      singular: "@singular/carpeta",
      plural: "@plural/carpetas",
      table: "dat_carpetas",
      description: "Una carpeta del árbol de archivos; puede colgar de otra carpeta y guarda su ruta completa.",
      exposed,
      administrable,
      security,
      schema: {
        description: "Tabla `dat_carpetas`: una fila por carpeta del árbol.",
        columns: {
          icarpeta: { type: "string", pk, b36, length: 40, description: "Identificador de la carpeta: texto en base 36 que genera el motor y es la llave primaria." },
          ipadre: { type: "string", description: "Carpeta que contiene a esta; nulo significa que cuelga de la raíz." },
          nombre: { type: "string", length: 200, nonNullable, description: "Nombre de la carpeta." },
          ruta: { type: "string", length: 1000, nonNullable, description: "Ruta completa de la carpeta desde la raíz." },
          ...COLUMNAS_AUDITORIA,
        },
        relations: {
          padre: { kind: "one", target: "archivos.carpeta", on: { ipadre: "icarpeta" } },
        },
      },
    },
    archivos: {
      name: "@name.archivo",
      singular: "archivo",
      plural: "@plural",
      table: "dat_archivos",
      description: "Un archivo guardado en el almacén: sus metadatos, su clave de objeto y, opcionalmente, el registro de la app del que cuelga.",
      exposed,
      administrable,
      security,
      schema: {
        description: "Tabla `dat_archivos`: una fila por archivo guardado, con sus metadatos.",
        columns: {
          iarchivo: { type: "string", pk, b36, length: 40, description: "Identificador del archivo: texto en base 36 que genera el motor y es la llave primaria." },
          icarpeta: { type: "string", description: "Carpeta que contiene el archivo; nulo significa la raíz." },
          nombre: { type: "string", length: 200, nonNullable, description: "Nombre original del archivo (máximo 200 caracteres)." },
          clave: { type: "string", length: 400, nonNullable, unique, description: "Clave única del objeto en el almacén, con forma `prefijo/año/mes/uuid-nombre`." },
          mime: { type: "string", length: 120, nonNullable, description: "Tipo MIME del contenido." },
          bytes: { type: "int", nonNullable, description: "Tamaño del archivo en bytes." },
          ancho: { type: "int", description: "Ancho en píxeles, si el archivo es una imagen o un video." },
          alto: { type: "int", description: "Alto en píxeles, si el archivo es una imagen o un video." },
          duracion: { type: "decimal", precision: 10, scale: 2, description: "Duración en segundos, si el archivo es de audio o video." },
          origin: { type: "string", length: 60, description: "Tabla u origen del registro del que cuelga el archivo (por ejemplo `errores`); junto a `idorigin` forma una relación libre sin llave foránea." },
          idorigin: { type: "string", length: 120, description: "Identificador del registro de `origin` del que cuelga el archivo." },
          ...COLUMNAS_AUDITORIA,
        },
        relations: {
          carpeta: { kind: "one", target: "archivos.carpeta", on: { icarpeta: "icarpeta" } },
        },
      },
      paths: {
        uploadFile: {
          description: "Sube un archivo con cuerpo binario (el mime va en `x-archivo-mime`) y devuelve el archivo con su URL firmada.",
          method: "POST",
          path: "subir",
          prefix: "plural",
          security,
          returns: "json",
          action: {
            /** `POST archivos/s/subir?...`: cuerpo binario con el mime en `x-archivo-mime`; devuelve el archivo con su URL firmada. */
            fn: async function uploadFile(this: ClientPlugin, archivo: Blob, opciones: UploadOptions = {}): Promise<ArchivoPublico> {
              const nombre = opciones.nombre ?? (archivo as Blob & { name?: string }).name ?? "archivo";
              const headers = new Headers(await this.headers());
              headers.set("content-type", "application/octet-stream");
              headers.set("x-archivo-mime", archivo.type || "application/octet-stream");
              const base = String(this.config.baseUrl).replace(/\/+$/, "");
              const hacer = (this.config.fetch ?? fetch) as typeof fetch;
              const res = await hacer(`${base}/${this.name}/subir?${queryDeSubida({ ...opciones, nombre })}`, { method: "POST", headers, body: archivo });
              const data = await res.json().catch(() => null) as (ArchivoPublico & { error?: string }) | null;
              if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
              return data as ArchivoPublico;
            },
          },
        },
        fileUrl: {
          description: "Devuelve el archivo con una URL firmada de corta vida, que sirve en etiquetas `img` o `audio`.",
          method: "GET",
          path: "url",
          prefix: "singular",
          pks,
          security,
          returns: "json",
          action: {
            /** `GET archivo/{iarchivo}/url`: el archivo con una URL firmada de corta vida (sirve en `<img>`/`<audio>`). */
            fn: function fileUrl(this: ClientPlugin, iarchivo: string): Promise<ArchivoPublico> {
              return this.call<ArchivoPublico>("fileUrl", undefined, { iarchivo });
            },
          },
        },
        downloadFile: {
          description: "Descarga el contenido con una URL firmada (`clave`, `exp` y `sig`); es pública para que funcione en `img` y `audio`, que no mandan Authorization.",
          method: "GET",
          path: "descarga",
          prefix: "plural",
          security: false,
          returns: "void",
        },
        moveFile: {
          description: "Cambia el archivo de carpeta; `null` lo lleva a la raíz.",
          method: "POST",
          path: "mover",
          prefix: "singular",
          pks,
          security,
          returns: "json",
          action: {
            /** `POST archivo/{iarchivo}/mover`: cambia de carpeta (`null` = raíz). */
            fn: function moveFile(this: ClientPlugin, iarchivo: string, input: MoverInput): Promise<ArchivoPublico> {
              return this.call<ArchivoPublico>("moveFile", input, { iarchivo });
            },
          },
        },
        fileTree: {
          description: "Devuelve el contenido de una carpeta (o de la raíz): la carpeta, sus subcarpetas y sus archivos, filtrado por lo que la sesión puede ver.",
          method: "GET",
          path: "arbol",
          prefix: "plural",
          security,
          returns: "json",
          action: {
            /** `GET archivos/s/arbol[?icarpeta=]`: contenido de una carpeta (o de la raíz). */
            fn: function fileTree(this: ClientPlugin, icarpeta?: string): Promise<ArbolArchivos> {
              return this.call<ArbolArchivos>("fileTree", icarpeta ? { icarpeta } : undefined);
            },
          },
        },
      },
    },
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `filesPlugin` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const archivosPlugin = filesPlugin;
