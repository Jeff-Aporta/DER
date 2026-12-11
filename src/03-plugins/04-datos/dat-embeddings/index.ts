/**
 * Plugin de embeddings: el JSON TRANSVERSAL. La caché vive en su PROPIA SQLite (`cfg.db`/`cfg.ruta`), no en la base principal;
 * el perfil embebido de cada usuario vive en la base principal. Una fila de caché por referencia y huella del texto, con modelo
 * y dimensiones como columnas, que se depura con los mismos JSON de DER (`query` sobre `embeddings/s/entradas`):
 *
 *   embeddings_cache (icache, huella, modelo, dims, iproyeccion, tipo, entidad, id, vector, bytes, hits, fultimohit, fcreado)
 *   embeddings_proyecciones (iproyeccion, modelo, dimsorigen, dims, decimales, metodo, semilla, version, fcreado)
 *   embeddings_contadores (modelo, dims, tipo, entidad, hits, misses, purgadas, factualizado)
 *   embeddings_cursores (entidad, cursor, factualizado)
 *   embeddings_usuarios (iusuario, vector, dims, modelo, preferencias, fhactualizado, fhinteraccion)   // base principal
 *
 * Las de la caché son de solo lectura por API (el vector nunca sale por CRUD) y no guardan el texto. Caducidad: embeddings a 180
 * días, caché sin hit a 15 días; el perfil de usuario no caduca, pero a los 720 días sin interacción pierde su vector. Paths
 * irregulares: `POST embeddings/s/embeber`, `POST embeddings/s/buscar`, `GET embeddings/s/estadisticas`, `POST embeddings/s/purgar`,
 * `GET embeddings/s/reglas`, `POST embeddings/s/alimentar`, `POST embeddings/s/usuarios/perfil`, `POST embeddings/s/usuarios/similares`.
 *
 * ```ts
 * const emb = createClient(embeddings, { baseUrl: "/api", headers: auth.headers });
 * await emb.buscar({ q: "café molido", entidades: ["productos"] });
 * await emb.purgar({ simular: true });
 * await emb.controllers.cache.query({ where: { entidad: "mensajes", hits: { gt: 3 } }, orderBy: "-hits" });
 * await emb.perfil({ iusuario: "beto", textos: ["compro café"] });
 * await emb.similares({ iusuario: "beto", limite: 5 });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/embeddings.md
 */
import { autoincrement, nonNullable, pk, security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ActualizarPerfilInput, AlimentarInput, AlimentarResultado, BuscarInput, BusquedaResultado, EmbeberInput, EmbeberResultado, Estadisticas, ExplicacionReglas, InformePurga, PerfilResultado, PurgarInput, SimilaresResultado, SimilaresUsuariosInput } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/schemas.ts";
import { ZActualizarPerfilInput, ZAlimentarInput, ZBuscarInput, ZEmbeberInput, ZPurgarInput, ZSimilaresUsuariosInput, BASE_SOLO_LECTURA } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/schemas.ts";

/** JSON transversal de embeddings: cuatro entidades de solo lectura y los paths de operación. */
export const embeddings: PluginDef = {
  name: "embeddings",
  singular: "embeddings",
  plural: "embeddings/s",
  entities: {
    cache: {
      name: "@name.cache",
      singular: "@singular/entrada",
      plural: "@plural/entradas",
      table: "dat_embeddings_cache",
      ...BASE_SOLO_LECTURA,
      // la cache es INTERNA (se purga por TTL): sus rutas de pk no se publican, asi que el id numerico no sale
      expose: ["list", "query", "doc"],
      schema: {
        columns: {
          icache: { type: "int", pk, autoincrement },
          huella: { type: "string", length: 64, nonNullable },
          modelo: { type: "string", length: 120, nonNullable },
          dims: { type: "int", nonNullable },
          iproyeccion: { type: "string", length: 40, nonNullable },
          tipo: { type: "string", length: 20, nonNullable },
          entidad: { type: "string", length: 120, nonNullable },
          id: { type: "string", length: 200, nonNullable },
          vector: { type: "text", nonNullable },
          bytes: { type: "int", nonNullable },
          hits: { type: "int", nonNullable, default: 0 },
          fultimohit: { type: "datetime" },
          fcreado: { type: "datetime", nonNullable },
        },
      },
      security,
    },
    proyecciones: {
      name: "@name.proyeccion",
      singular: "@singular/proyeccion",
      plural: "@plural/proyecciones",
      table: "dat_embeddings_proyecciones",
      ...BASE_SOLO_LECTURA,
      schema: {
        columns: {
          iproyeccion: { type: "string", pk, length: 40 },
          modelo: { type: "string", length: 120, nonNullable },
          dimsorigen: { type: "int", nonNullable },
          dims: { type: "int", nonNullable },
          decimales: { type: "int" },
          metodo: { type: "string", length: 20, nonNullable },
          semilla: { type: "bigint", nonNullable },
          version: { type: "int", nonNullable },
          fcreado: { type: "datetime", nonNullable },
        },
      },
      security,
    },
    contadores: {
      name: "@name.contador",
      singular: "@singular/contador",
      plural: "@plural/contadores",
      table: "dat_embeddings_contadores",
      ...BASE_SOLO_LECTURA,
      schema: {
        columns: {
          modelo: { type: "string", pk, length: 120 },
          dims: { type: "int", pk },
          tipo: { type: "string", pk, length: 20 },
          entidad: { type: "string", pk, length: 120 },
          hits: { type: "int", nonNullable, default: 0 },
          misses: { type: "int", nonNullable, default: 0 },
          purgadas: { type: "int", nonNullable, default: 0 },
          factualizado: { type: "datetime", nonNullable },
        },
      },
      security,
    },
    cursores: {
      name: "@name.cursor",
      singular: "@singular/cursor",
      plural: "@plural/cursores",
      table: "dat_embeddings_cursores",
      ...BASE_SOLO_LECTURA,
      schema: { columns: { entidad: { type: "string", pk, length: 120 }, cursor: { type: "string", length: 200 }, factualizado: { type: "datetime", nonNullable } } },
      security,
    },
    usuarios: {
      name: "@name.usuario",
      singular: "@singular/usuario",
      plural: "@plural/usuarios",
      table: "dat_embeddings_usuarios",
      ...BASE_SOLO_LECTURA,
      schema: { columns: { iusuario: { type: "string", pk, length: 120 }, vector: { type: "text" }, dims: { type: "int", nonNullable, default: 0 }, modelo: { type: "string", length: 120 }, preferencias: { type: "json" }, fhactualizado: { type: "datetime" }, fhinteraccion: { type: "datetime" } } },
      security,
    },
  },
  irregularPaths: {
    embeber: {
      method: "POST",
      path: "@plural/embeber",
      security,
      zod: ZEmbeberInput,
      action: {
        /** `POST embeddings/s/embeber`: vectores (reducidos) con caché por huella. */
        fn: function embeber(this: ClientPlugin, input: EmbeberInput): Promise<EmbeberResultado> {
          return this.call<EmbeberResultado>("embeber", input);
        },
      },
    },
    buscar: {
      method: "POST",
      path: "@plural/buscar",
      security,
      zod: ZBuscarInput,
      action: {
        /** `POST embeddings/s/buscar`: coincidencia exacta primero, luego embeddings. */
        fn: function buscar(this: ClientPlugin, input: BuscarInput): Promise<BusquedaResultado> {
          return this.call<BusquedaResultado>("buscar", input);
        },
      },
    },
    estadisticas: {
      method: "GET",
      path: "@plural/estadisticas",
      security,
      action: {
        /** `GET embeddings/s/estadisticas`: hits, tasa y tamaño por modelo y por referencia. */
        fn: function estadisticas(this: ClientPlugin): Promise<Estadisticas> {
          return this.call<Estadisticas>("estadisticas");
        },
      },
    },
    purgar: {
      method: "POST",
      path: "@plural/purgar",
      security,
      zod: ZPurgarInput,
      action: {
        /** `POST embeddings/s/purgar`: bajo demanda; `{ simular: true }` informa sin borrar. */
        fn: function purgar(this: ClientPlugin, input: PurgarInput = {}): Promise<InformePurga> {
          return this.call<InformePurga>("purgar", input);
        },
      },
    },
    reglas: {
      method: "GET",
      path: "@plural/reglas",
      security,
      action: {
        /** `GET embeddings/s/reglas`: orden efectivo, errores y proyecciones vigentes. */
        fn: function reglas(this: ClientPlugin): Promise<ExplicacionReglas> {
          return this.call<ExplicacionReglas>("reglas");
        },
      },
    },
    alimentar: {
      method: "POST",
      path: "@plural/alimentar",
      security,
      zod: ZAlimentarInput,
      action: {
        /** `POST embeddings/s/alimentar`: una tanda por entidad desde su cursor. */
        fn: function alimentar(this: ClientPlugin, input: AlimentarInput = {}): Promise<AlimentarResultado> {
          return this.call<AlimentarResultado>("alimentar", input);
        },
      },
    },
    perfil: {
      method: "POST",
      path: "@usuarios#plural/perfil",
      security,
      zod: ZActualizarPerfilInput,
      action: {
        /** `POST embeddings/s/usuarios/perfil`: guarda el perfil embebido del usuario (textos o vector) y sus preferencias. */
        fn: function perfil(this: ClientPlugin, input: ActualizarPerfilInput): Promise<PerfilResultado> {
          return this.call<PerfilResultado>("perfil", input);
        },
      },
    },
    similares: {
      method: "POST",
      path: "@usuarios#plural/similares",
      security,
      zod: ZSimilaresUsuariosInput,
      action: {
        /** `POST embeddings/s/usuarios/similares`: los N usuarios más parecidos por coseno, con sus preferencias. */
        fn: function similares(this: ClientPlugin, input: SimilaresUsuariosInput): Promise<SimilaresResultado> {
          return this.call<SimilaresResultado>("similares", input);
        },
      },
    },
  },
};