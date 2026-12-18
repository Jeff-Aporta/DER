/**
 * Plugin de embeddings (server): la caché con huella, la búsqueda con prioridad, las estadísticas, la purga declarativa y los
 * perfiles de usuario. La caché, proyecciones, contadores y cursores viven en una SQLite PROPIA (`cfg.db` o `cfg.ruta`; sin
 * ruta, memoria); `embeddings_usuarios` vive en la base principal. El proveedor y el índice se inyectan en `services`; todo lo
 * demás es el JSON de `cfg`, validado con Zod al armar y contra las entidades en `seed()`.
 *
 * ```ts
 * const emb = createServer(embeddingsServer, { db, cfg: { ruta: "datos/embeddings.sqlite", modelos: { bge: { id: "@cf/baai/bge-m3", dims: 1024, proveedor: "ai" } } }, services: { ai: workersAi(env.AI) } });
 * const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, permisos, emb] });
 * await router.seed();
 * await emb.embeber({ items: [{ texto: "café", entidad: "productos", id: 7 }] });
 * await emb.perfil({ iusuario: "beto", textos: ["café molido"], preferencias: { categoria: "café" } });
 * await emb.similares({ iusuario: "beto", limite: 5 });
 * await emb.purgar({ simular: true });   // en cron: await emb.purgar();
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/embeddings.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { unique } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { feedEntity, searchConPriority, cfgDe, embeberConCache, statistics as estadisticasDe, indexarDocuments, olvidarDocuments, currentProjections } from "./fns/cache.ts";
import { mountDbEmbeddings } from "./fns/connection.ts";
import { requireRulesValidas, explainRules, purgeEfectiva, purge as purgarDe } from "./fns/purge.ts";
import { updateProfile, similarOfUsuario } from "./fns/users.ts";
import { embeddings } from "./client.ts";
import { RENAMES_EMBEDDINGS } from "./schemas.ts";
import type { UpdateProfileInput, FeedResult, SearchResult, EmbeberResult, Statistics, RulesExplanation, ReportPurge, ItemEmbeber, ProfileResult, SimilarResult, SimilarUsersInput } from "./schemas.ts";
import { ZUpdateProfileInput, ZFeedInput, ZSearchInput, ZEmbeberInput, ZEmbeddingsConfig, ZSimilarUsersInput, MCP_EMBEDDINGS } from "./schemas.ts";

export * from "./client.ts";
export * from "./fns/cache.ts";
export * from "./fns/connection.ts";
export * from "./fns/crossing.ts";
export * from "./fns/providers.ts";
export * from "./fns/purge.ts";
export * from "./fns/rules.ts";
export * from "./fns/users.ts";
export * from "./fns/vectors.ts";

/** JSON del server de embeddings: `embeddings` + particularidades (base aparte, perfiles de usuario y rutas nuevas). */
export const embeddingsServer: ServerPluginDef = Obj.insert(embeddings, {
  renombres: RENAMES_EMBEDDINGS,
  mcp: MCP_EMBEDDINGS,
  cfg: ZEmbeddingsConfig,
  entities: {
    cache: {
      hidden: ["vector"],
      indexes: [{ columns: ["huella", "modelo", "dims", "iproyeccion", "tipo", "entidad", "id"], unique, name: "ux_dat_embeddings_cache_ref" }, { columns: ["entidad", "tipo", "id"], name: "ix_embeddings_cache_ref" }, { columns: ["fultimohit"], name: "ix_embeddings_cache_hit" }],
    },
    usuarios: {
      hidden: ["vector"],
      indexes: [{ columns: ["modelo", "dims"], name: "ix_dat_embeddings_usuarios_espacio" }, { columns: ["fhinteraccion"], name: "ix_dat_embeddings_usuarios_interaccion" }],
    },
  },
  irregularPaths: {
    embeber: {
      handler(this: ServerPlugin, { body }: ExtraRouteInput) { return this["embeber"](body); },
      action: {
        /** Embeber con caché: hit incrementa y devuelve sin llamar al modelo. */
        fn: function embeber(this: ServerPlugin, input: unknown): Promise<EmbeberResult> {
          const i = validado(ZEmbeberInput, input);
          return embeberConCache(this, i.items, i.modelo);
        },
      },
    },
    buscar: {
      handler(this: ServerPlugin, { body }: ExtraRouteInput) { return this["buscar"](body); },
      action: {
        /** Exacta primero, luego contenida y embeddings. `filtros` por entidad acota a un inquilino. */
        fn: function buscar(this: ServerPlugin, input: unknown): Promise<SearchResult> {
          return searchConPriority(this, validado(ZSearchInput, input));
        },
      },
    },
    estadisticas: {
      handler(this: ServerPlugin) { return this["estadisticas"](); },
      action: {
        /** Hits, tasa y tamaño por modelo y por referencia. */
        fn: function estadisticas(this: ServerPlugin): Promise<Statistics> { return estadisticasDe(this); },
      },
    },
    purgar: {
      handler(this: ServerPlugin, { body }: ExtraRouteInput) { return this["purgar"](body); },
      action: {
        /** Purga por cron o bajo demanda; `{ simular: true }` informa qué borraría (caché y perfiles). */
        fn: function purgar(this: ServerPlugin, input?: unknown): Promise<ReportPurge> {
          return purgarDe(this, input);
        },
      },
    },
    reglas: {
      handler(this: ServerPlugin) { return this["reglas"](); },
      action: {
        /** Orden efectivo de los pasos, errores contra las entidades y proyecciones vigentes. */
        fn: function reglas(this: ServerPlugin): Promise<RulesExplanation> { return explainRules(this); },
      },
    },
    alimentar: {
      handler(this: ServerPlugin, { body }: ExtraRouteInput) { return this["alimentar"](body); },
      action: {
        /** Una tanda por entidad desde su cursor (o de una sola): para cron. */
        fn: async function alimentar(this: ServerPlugin, input?: unknown): Promise<FeedResult> {
          const i = validado(ZFeedInput, input ?? {});
          const entities = i.entidad ? [i.entidad] : Object.keys(cfgDe(this).alimentacion ?? {});
          const avances = [];
          for (const e of entities) avances.push(await feedEntity(this, e, i.lote, i.reiniciar));
          return { avances };
        },
      },
    },
    perfil: {
      handler(this: ServerPlugin, { body }: ExtraRouteInput) { return this["perfil"](body); },
      action: {
        /** Guarda el perfil embebido del usuario (textos o vector) en `embeddings_usuarios`, con sus preferencias. */
        fn: function perfil(this: ServerPlugin, input: unknown): Promise<ProfileResult> {
          return updateProfile(this, validado(ZUpdateProfileInput, input) as UpdateProfileInput);
        },
      },
    },
    similares: {
      handler(this: ServerPlugin, { body }: ExtraRouteInput) { return this["similares"](body); },
      action: {
        /** Los N usuarios más parecidos por coseno al perfil pedido, con sus preferencias. */
        fn: function similares(this: ServerPlugin, input: unknown): Promise<SimilarResult> {
          return similarOfUsuario(this, validado(ZSimilarUsersInput, input) as SimilarUsersInput);
        },
      },
    },
  },
  /** Abre la base de embeddings y monta allí los controllers de la caché antes de que el router siembre las tablas. */
  setup(this: ServerPlugin) { mountDbEmbeddings(this); },
  /** Valida las reglas efectivas contra las entidades y guarda las proyecciones vigentes. */
  async seed(this: ServerPlugin) {
    requireRulesValidas(this, purgeEfectiva(cfgDe(this)).reglas ?? []);
    await currentProjections(this);
  },
  /** Las operaciones EN PROCESO del plugin (las que NO cuelgan de una url): quedan como métodos del plugin. */
  enProceso: {
    /** Embebe documentos y, si hay índice externo con `subir`, los sube (`metadata` viaja al índice). */
    indexar(this: ServerPlugin, docs: (ItemEmbeber & { metadata?: Record<string, unknown> })[], modelo?: string): Promise<EmbeberResult> {
      return indexarDocuments(this, docs, modelo);
    },
    /** Borra las filas de unas referencias (hook `afterDelete`) y las saca del índice externo. */
    olvidar(this: ServerPlugin, entity: string, ids: (string | number)[]): Promise<number> {
      return olvidarDocuments(this, entity, ids);
    },
  },
}) as ServerPluginDef;
