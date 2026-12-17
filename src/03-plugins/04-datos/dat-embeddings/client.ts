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
import type { ActualizarPerfilInput, AlimentarInput, AlimentarResultado, BuscarInput, BusquedaResultado, EmbeberInput, EmbeberResultado, Estadisticas, ExplicacionReglas, InformePurga, PerfilResultado, PurgarInput, SimilaresResultado, SimilaresUsuariosInput } from "./schemas.ts";
import { ZActualizarPerfilInput, ZAlimentarInput, ZBuscarInput, ZEmbeberInput, ZPurgarInput, ZSimilaresUsuariosInput, BASE_SOLO_LECTURA } from "./schemas.ts";

export * from "./schemas.ts";

/** JSON transversal de embeddings: cuatro entidades de solo lectura y los paths de operación. */
export const embeddings: PluginDef = {
  name: "embeddings",
  description: "Búsqueda por significado: guarda en una caché los embeddings de los textos (sin repetir llamadas al modelo por un mismo texto), busca por coincidencia exacta y por similitud, purga lo que ya no sirve y mantiene perfiles embebidos de usuarios.",
  groups: {
    cache: { name: "Caché de embeddings", description: "Los vectores y su contabilidad, en la base propia de embeddings: caché, proyecciones, contadores y cursores. Se puede recalcular." },
    perfiles: { name: "Perfiles de usuario", description: "El perfil embebido de cada usuario, en la base principal, para recomendaciones y usuarios parecidos." },
  },
  singular: "embeddings",
  plural: "embeddings/s",
  entities: {
    cache: {
      name: "@name.cache",
      singular: "@singular/entrada",
      plural: "@plural/entradas",
      table: "dat_embeddings_cache",
      description: "Una fila de la caché de embeddings por referencia y huella de texto; guarda el vector reducido sin guardar el texto.",
      groups: ["cache"],
      ...BASE_SOLO_LECTURA,
      // la cache es INTERNA (se purga por TTL): sus rutas de pk no se publican, asi que el id numerico no sale
      expose: ["list", "query", "doc"],
      schema: {
        description: "Tabla `dat_embeddings_cache`: una fila por referencia y huella, con el vector reducido.",
        columns: {
          icache: { type: "int", pk, autoincrement, description: "Identificador autoincremental de la fila de caché." },
          huella: { type: "string", length: 64, nonNullable, description: "SHA-256 del texto canónico; si ya existe, se devuelve el vector sin llamar al modelo." },
          modelo: { type: "string", length: 120, nonNullable, description: "Modelo de embeddings con que se calculó el vector." },
          dims: { type: "int", nonNullable, description: "Dimensiones del vector guardado (tras la reducción)." },
          iproyeccion: { type: "string", length: 40, nonNullable, description: "Proyección aplicada al vector, que apunta a la tabla de proyecciones." },
          tipo: { type: "string", length: 20, nonNullable, description: "Si la fila es un `documento` o una `consulta`." },
          entidad: { type: "string", length: 120, nonNullable, description: "Entidad (en plural) a la que pertenece la referencia; `*` si es una consulta sin entidad." },
          id: { type: "string", length: 200, nonNullable, description: "Identificador del registro de la entidad, en texto tal como lo da la entidad de origen; vacío en las consultas." },
          vector: { type: "text", nonNullable, description: "Vector codificado en texto; columna oculta." },
          bytes: { type: "int", nonNullable, description: "Tamaño en bytes de la fila de caché." },
          hits: { type: "int", nonNullable, default: 0, description: "Veces que la fila se reutilizó sin llamar al modelo." },
          fultimohit: { type: "datetime", description: "Fecha y hora del último uso de la fila; se usa para purgar lo que no tiene hits." },
          fcreado: { type: "datetime", nonNullable, description: "Fecha y hora en que se creó la fila." },
        },
      },
      security,
    },
    proyecciones: {
      name: "@name.proyeccion",
      singular: "@singular/proyeccion",
      plural: "@plural/proyecciones",
      table: "dat_embeddings_proyecciones",
      description: "La reducción de dimensiones aplicada a un modelo, guardada para repetirla igual en documentos y consultas.",
      groups: ["cache"],
      ...BASE_SOLO_LECTURA,
      schema: {
        description: "Tabla `dat_embeddings_proyecciones`: una fila por reducción aplicada.",
        columns: {
          iproyeccion: { type: "string", pk, length: 40, description: "Identificador derivado de los parámetros de la proyección; es la llave primaria." },
          modelo: { type: "string", length: 120, nonNullable, description: "Modelo de embeddings al que se aplica la proyección." },
          dimsorigen: { type: "int", nonNullable, description: "Dimensiones originales del modelo." },
          dims: { type: "int", nonNullable, description: "Dimensiones resultantes tras la reducción." },
          decimales: { type: "int", description: "Decimales a los que se redondea cada componente; nulo si se guarda en float32." },
          metodo: { type: "string", length: 20, nonNullable, description: "Método de reducción: `aleatoria`, `truncar` o `ninguna`." },
          semilla: { type: "bigint", nonNullable, description: "Semilla que define la matriz de la proyección aleatoria (0 en los demás métodos)." },
          version: { type: "int", nonNullable, description: "Versión del algoritmo de proyección; cambia si el algoritmo cambia." },
          fcreado: { type: "datetime", nonNullable, description: "Fecha y hora en que se registró la proyección." },
        },
      },
      security,
    },
    contadores: {
      name: "@name.contador",
      singular: "@singular/contador",
      plural: "@plural/contadores",
      table: "dat_embeddings_contadores",
      description: "Contadores acumulados de aciertos, fallos y purgas por modelo, dimensiones, tipo y entidad.",
      groups: ["cache"],
      ...BASE_SOLO_LECTURA,
      schema: {
        description: "Tabla `dat_embeddings_contadores`: contadores acumulados por modelo, dimensiones, tipo y entidad.",
        columns: {
          modelo: { type: "string", pk, length: 120, description: "Modelo de embeddings al que se refiere el contador." },
          dims: { type: "int", pk, description: "Dimensiones del vector del contador." },
          tipo: { type: "string", pk, length: 20, description: "Si el contador es de `documento` o de `consulta`." },
          entidad: { type: "string", pk, length: 120, description: "Entidad (en plural) a la que se refiere el contador." },
          hits: { type: "int", nonNullable, default: 0, description: "Veces acumuladas que se reutilizó un vector de la caché." },
          misses: { type: "int", nonNullable, default: 0, description: "Veces acumuladas que hubo que llamar al modelo por no estar en la caché." },
          purgadas: { type: "int", nonNullable, default: 0, description: "Filas acumuladas que la purga eliminó." },
          factualizado: { type: "datetime", nonNullable, description: "Fecha y hora de la última actualización del contador." },
        },
      },
      security,
    },
    cursores: {
      name: "@name.cursor",
      singular: "@singular/cursor",
      plural: "@plural/cursores",
      table: "dat_embeddings_cursores",
      description: "El avance de la alimentación periódica de la caché, uno por entidad.",
      groups: ["cache"],
      ...BASE_SOLO_LECTURA,
      schema: {
        description: "Tabla `dat_embeddings_cursores`: una fila por entidad con el avance de la alimentación.",
        columns: {
          entidad: { type: "string", pk, length: 120, description: "Entidad (plural) que se está alimentando; es la llave primaria." },
          cursor: { type: "string", length: 200, description: "Posición hasta donde la alimentación periódica ya procesó la entidad; la siguiente tanda sigue desde aquí." },
          factualizado: { type: "datetime", nonNullable, description: "Fecha y hora en que se movió el cursor por última vez." },
        },
      },
      security,
    },
    usuarios: {
      name: "@name.usuario",
      singular: "@singular/usuario",
      plural: "@plural/usuarios",
      table: "dat_embeddings_usuarios",
      description: "El perfil embebido de un usuario: su vector, su modelo y sus preferencias.",
      groups: ["perfiles"],
      ...BASE_SOLO_LECTURA,
      schema: {
        description: "Tabla `dat_embeddings_usuarios`: una fila por usuario con su perfil embebido; vive en la base principal y no caduca por antigüedad.",
        columns: {
          iusuario: { type: "string", pk, length: 120, description: "Usuario dueño del perfil (el mismo id de la entidad de usuarios); es la llave primaria." },
          vector: { type: "text", description: "Vector del perfil codificado en base64url, ya proyectado; es nulo si el perfil perdió el vector por inactividad." },
          dims: { type: "int", nonNullable, default: 0, description: "Dimensiones del vector del perfil; 0 cuando el perfil no tiene vector." },
          modelo: { type: "string", length: 120, description: "Modelo de embeddings con que se calculó el vector del perfil." },
          preferencias: { type: "json", description: "JSON libre con las preferencias del usuario (categorías, productos, etc.) que acompañan al perfil." },
          fhactualizado: { type: "datetime", description: "Fecha y hora de la última escritura del perfil." },
          fhinteraccion: { type: "datetime", description: "Fecha y hora de la última interacción del usuario; con ella se decide cuándo pierde el vector por inactividad." },
        },
      },
      security,
    },
  },
  irregularPaths: {
    embeber: {
      description: "Calcula los vectores reducidos de una lista de textos reutilizando la caché por huella y llamando al modelo solo por los que faltan.",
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
      description: "Busca por una consulta: primero coincidencias exactas o por contenido, luego por similitud de embeddings, y devuelve entidad, id, puntaje y origen.",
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
      description: "Devuelve aciertos, fallos, tasa, filas, bytes y purgadas, en total, por modelo y por referencia.",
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
      description: "Ejecuta la purga de la caché bajo demanda; con `simular` informa lo que borraría sin borrar.",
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
      description: "Explica las reglas de purga vigentes: el orden efectivo, sus errores contra las entidades y las proyecciones.",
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
      description: "Procesa una tanda de registros por entidad desde su cursor para llenar la caché.",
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
      description: "Crea o actualiza el perfil embebido de un usuario (a partir de textos o de un vector) y sus preferencias.",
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
      description: "Devuelve los usuarios más parecidos a uno dado por coseno, con sus preferencias.",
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