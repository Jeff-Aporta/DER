/**
 * Plugin de reacciones: el JSON TRANSVERSAL. Toda entidad puede recibir reacciones (publicaciones, comentarios,
 * tiquetes, mensajes…).
 *
 *   reacciones_reacciones (tdespacio, iref, iusuario, reaccion)
 *
 * La PK es (tdespacio, iref, iusuario): una reacción por usuario y entidad; el valor es el emoji (o clave corta).
 * Las métricas (reacciones más usadas, menos usadas y por usuario) se derivan de esta tabla.
 *
 * ```ts
 * const reacciones = createClient(reaccionesPlugin, { baseUrl: "/api", headers: auth.headers });
 * await reacciones.reaccionar({ tdespacio: "tks", iref: "42", reaccion: "🔥" });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
 */
import { administrable, exposed, listar, nonNullable, security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { COLUMNAS_VOTO } from "@Jeff-Aporta/DER/src/03-plugins/00-common/social.ts";
import { type PaginaVotantes, type ReaccionarInput, type ReaccionFila, type ResumenReacciones, ZReaccionar } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/lu.ts";

/** JSON transversal de reacciones: la entidad `reacciones` (CRUD) y los paths `reaccionar`, `resumen` y `votantes`. */
export const reaccionesPlugin: PluginDef = {
  name: "reacciones",
  singular: "reaccion",
  plural: "reacciones",
  mcp: { entidades: ["reacciones"], acciones: ["listar", "ver", "crear", "editar", "borrar"], procedimientos: ["reaccionar", "resumen", "votantes"] },
  entities: {
    reacciones: {
      name: "@name.reaccion",
      singular: "@singular",
      plural: "@plural",
      table: "com_reacciones",
      exposed,
      administrable,
      security,
      schema: {
        columns: {
          ...COLUMNAS_VOTO,
          reaccion: { type: "string", length: 64, nonNullable, listar },
        },
      },
      paths: {
        reaccionar: {
          method: "POST",
          path: "reaccionar",
          prefix: "plural",
          zod: ZReaccionar,
          returns: "json",
          ops: {
            /** `POST reacciones/reaccionar`: reacciona (o cambia la reacción) sobre la entidad de la sesión. */
            reaccionar(this: ClientPlugin, input: ReaccionarInput): Promise<ReaccionFila> {
              return this.call<ReaccionFila>("reaccionar", input);
            },
          },
        },
        resumen: {
          method: "GET",
          path: "resumen",
          prefix: "plural",
          returns: "json",
          ops: {
            /** `GET reacciones/resumen?tdespacio=&irefs=a,b`: resumen de varias entidades (la de la sesión en `mia`). */
            resumen(this: ClientPlugin, tdespacio: string, irefs: string[]): Promise<Record<string, ResumenReacciones>> {
              return this.call<Record<string, ResumenReacciones>>("resumen", { tdespacio, irefs: irefs.join(",") });
            },
          },
        },
        votantes: {
          method: "GET",
          path: "votantes",
          prefix: "plural",
          returns: "json",
          ops: {
            /** `GET reacciones/votantes?tdespacio=&iref=&reaccion=&page=&pageSize=`: quién reaccionó (no anónimo). */
            votantes(this: ClientPlugin, tdespacio: string, iref: string, reaccion: string | null = null, page = 1, pageSize = 20): Promise<PaginaVotantes> {
              return this.call<PaginaVotantes>("votantes", { tdespacio, iref, ...(reaccion ? { reaccion } : {}), page, pageSize });
            },
          },
        },
      },
    },
  },
};
