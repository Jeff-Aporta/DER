/**
 * Diagramas ricos de DER: de la definición JSON (entidades y rutas de un plugin o de un API) a los
 * diagramas que la documentación ilustra. Mismas convenciones que los editables del kit
 * (skill `iswc-diagramas-enriquecidos`):
 *
 * - `erDomainPayload`: el ER con agrupadores jerárquicos (base → dominio) y los dominios ajenos aparte.
 * - `componentsPayload`: quién consume a quién; cada enlace va de consumidor (socket) a proveedor (O),
 *   nunca de una O a otra O.
 * - `routeVectorPayload`: la ruta enriquecida (`vectorFlow`): columnas Cliente · Componentes · Flujo ·
 *   Controllers · Tablas; cada paso toca su tabla por el puente CRUD de su controller.
 * - `routeSequencePayload`: la misma ruta como secuencia (va en la pestaña de al lado; se deriva del
 *   mismo modelo, nunca se escribe a mano).
 *
 * DER no dibuja: produce los payloads que pintan `iswd-er-diagram`, `iswd-component-diagram`,
 * `iswd-flowchart` e `iswd-sequence-diagram` del plugin de diagramas.
 */
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import { erDiagramPayload } from "@Jeff-Aporta/DER/src/01-objects/diagram.ts";
import type { DocGroup } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Operación CRUD de una ruta sobre su tabla (la del puente `-(O=`). */
export type CrudOp = "C" | "R" | "U" | "D";

/** Una ruta tal como la declara la definición: acción, método, ruta y, si toca, su entidad. */
export type RichRoute = {
  /** Acción (`get`, `list`, `postList`, un endpoint o un path del plugin). */
  name: string;
  method: string;
  path: string;
  /** Entidad (por `name`) cuya tabla toca; sin ella la ruta no toca base. */
  entity?: string;
  /** ¿Responde por Server-Sent Events? */
  sse?: boolean;
  /** ¿Pasa por la puerta de seguridad (sesión y permiso)? */
  secured?: boolean;
  /** Una ruta sin entidad (un path del plugin) valida su cuerpo sólo si declara su molde Zod. */
  validates?: boolean;
  /** Verificaciones `pre*` que corren antes de escribir. */
  hooks?: readonly string[];
  /** Relaciones que se escriben o leen con el maestro (detalle propagado). */
  details?: readonly string[];
  /** Descripción (md o html) de la ruta: la muestran el tooltip y el modal del diagrama. */
  description?: string;
};

/** La fuente de los diagramas: un plugin (o un API) con sus entidades, sus rutas y de quién es cada tabla. */
export type RichSource = {
  /** Nombre del plugin o del API (`errores`, `MegaRetail`). */
  name: string;
  /** Dominio propio (`sistema`, `identidad`, `app`…). */
  domain: string;
  /** Motor que guarda las tablas (rótulo de la base). */
  engine?: string;
  entities: readonly Entity<any>[];
  routes: readonly RichRoute[];
  /** Entidades de otros dominios con las que se relaciona (se dibujan aparte, como ajenas). */
  foreign?: readonly Entity<any>[];
  /** Dominio de una entidad ajena (por defecto `externo`). */
  domainOf?: (entity: Entity<any>) => string;
  /** Grupos documentales del plugin (las entidades los declaran en `groups`): regiones con descripción. */
  groups?: Record<string, DocGroup>;
  /** Descripción del plugin o API. */
  description?: string;
  /** Entidad protagonista (la hoja de una entidad): va en su propio cajón dentro del dominio. */
  focus?: string;
};

/** Verbo SQL de cada operación CRUD (etiqueta de la arista paso → puente). */
export const SQL_DE_OP: Readonly<Record<CrudOp, string>> = { C: "INSERT", R: "SELECT", U: "UPDATE", D: "DELETE" };

/** Operación CRUD de una acción por su nombre y su método. */
export function crudOpOf(name: string, method: string): CrudOp {
  const n = name.toLowerCase();
  if (/^(get|list|query|getcfg|buscar|search|count)/.test(n)) return "R";
  if (/^(post|insert|crear|create|registrar|alta)/.test(n)) return "C";
  if (/^(put|update|putcfg|patch|actualizar)/.test(n)) return "U";
  if (/^(delete|borrar|remove|baja)/.test(n)) return "D";
  const m = method.toUpperCase();
  return m === "GET" ? "R" : m === "DELETE" ? "D" : m === "PUT" || m === "PATCH" ? "U" : "C";
}

/** `productos proveedores` → `ProductosProveedores` (nombre de clase: el kit tipa por el sufijo Client/Controller). */
const pascal = (s: string): string => slug(s).split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");

const slug = (s: string): string => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Tipo SQL de una columna (como lo escribe el ER). */
function tipoSql(e: Entity<any>, c: string): string {
  const col = e.meta.column(c);
  return col.type === "string" && col.length ? `varchar(${col.length})` : col.type;
}

/** Atributos de una tabla para el ER o un nodo `tableder`: PK y FK marcadas. */
function atributos(e: Entity<any>, solo?: readonly string[]): { name: string; type: string; key?: string }[] {
  const fks = new Set(Object.values(e.meta.relations).flatMap((r) => Object.keys(r.on)));
  return e.meta.persisted
    .filter((c) => !solo || solo.includes(c))
    .map((c) => ({ name: c, type: tipoSql(e, c), ...(e.meta.pks.includes(c) ? { key: "PK" } : fks.has(c) ? { key: "FK" } : {}), ...(e.meta.column(c).description ? { description: e.meta.column(c).description } : {}) }));
}

// ===================================================================================== ER

/**
 * ER por dominios: la base del plugin como cajón raíz, su dominio adentro, y los dominios ajenos con
 * `external: true`. Las relaciones llevan su lectura humana (`1 a N`) y una relación y su inversa son
 * una sola línea.
 */
export function erDomainPayload(src: RichSource): ReturnType<typeof erDiagramPayload> {
  const foreign = src.foreign ?? [];
  const domainOf = src.domainOf ?? (() => "externo");
  const base = `g_${slug(src.name)}`;
  const propio = `${base}_${slug(src.domain)}`;
  const groups: { id: string; name: string; hue: number; parent?: string; external?: boolean; palette?: string }[] = [
    { id: base, name: `${src.name}${src.engine ? ` · ${src.engine}` : ""}`, hue: 190, palette: "#FFFFBA" },
    { id: propio, name: src.domain, hue: 190, parent: base, palette: "#7ACFF4" },
  ];
  for (const [id, g] of Object.entries(src.groups ?? {})) {
    groups.push({ id: `${propio}_${slug(id)}`, name: g.name, hue: 190, parent: g.parent ? `${propio}_${slug(g.parent)}` : propio, ...(g.palette ? { palette: g.palette } : {}), ...(g.description ? { description: g.description } : {}) } as never);
  }
  const declarado = (e: { readonly name: string }): string | null => {
    const ent = src.entities.find((x) => x.name === e.name);
    const g = ent?.def.groups?.find((x) => src.groups?.[x]);
    return g ? `${propio}_${slug(g)}` : null;
  };
  const foco = src.focus ? `${propio}_foco` : null;
  if (foco) groups.push({ id: foco, name: `Esta entidad · ${src.focus}`, hue: 210, parent: propio, palette: "#C7B8FF" });
  const ajenos = [...new Set(foreign.map(domainOf))];
  if (ajenos.length) groups.push({ id: "g_ajenos", name: "Otros dominios", hue: 190, external: true, palette: "#FFFFBA" });
  for (const d of ajenos) groups.push({ id: `g_ajeno_${slug(d)}`, name: d, hue: 190, parent: "g_ajenos", external: true });
  const todas = [...src.entities, ...foreign];
  const payload = erDiagramPayload(todas, {
    title: `${src.name} · DER`,
    direction: "LR",
    ratio: 1.6,
    groups: groups as never,
    groupOf: (e) => (foco && e.name === src.focus ? foco : declarado(e) ?? (src.entities.some((x) => x.name === e.name) ? propio : `g_ajeno_${slug(domainOf(foreign.find((x) => x.name === e.name)!))}`)),
  });
  const vistas = new Set<string>();
  payload.erDiagram.relations = payload.erDiagram.relations
    .filter((r) => {
      if (r.from !== r.to && vistas.has(`${r.to}>${r.from}`)) return false;
      vistas.add(`${r.from}>${r.to}`);
      return todas.some((e) => e.name === r.to);
    })
    .map((r) => ({ ...r, label: `${lectura(r.fromCard)} a ${lectura(r.toCard)} · ${r.label}` }));
  return payload;
}

const lectura = (c: string): string => (c.includes("many") || c.includes("Many") ? "N" : "1");

// ===================================================================================== componentes

/**
 * Componentes: las apps que lo consumen, el API con un grupo por entidad (sus rutas como `items`), la base
 * (paquete `prohibido`: las aristas no lo cruzan) y los dominios ajenos. Cada enlace nace en el consumidor
 * y termina en el proveedor: el kit pone el socket `(` en el origen y la `O` en el destino.
 */
export function componentsPayload(src: RichSource): Record<string, unknown> {
  const porEntidad = new Map<string, RichRoute[]>();
  for (const r of src.routes) porEntidad.set(r.entity ?? "_sin", [...(porEntidad.get(r.entity ?? "_sin") ?? []), r]);
  const packages: Record<string, unknown>[] = [
    { id: "pkg-apps", name: "Aplicaciones", stereotype: "consumidores", x: 40, y: 80, w: 240, h: 200, icon: "mdi:monitor-cellphone" },
    { id: "pkg-api", name: src.name, stereotype: `DER · ${src.domain}`, x: 360, y: 80, w: 460, h: 120 + 110 * porEntidad.size, icon: "mdi:api" },
    { id: "pkg-db", name: "Base de datos", stereotype: src.engine ?? "SQL", x: 900, y: 80, w: 240, h: 160, prohibido: true, icon: "mdi:database" },
  ];
  const components: Record<string, unknown>[] = [
    { id: "app", name: "App consumidora", stereotype: "createClient", package: "pkg-apps", x: 60, y: 120, w: 200, h: 64 },
    { id: "db", name: src.engine ?? "Base", stereotype: "tablas", package: "pkg-db", x: 920, y: 120, w: 200, h: 64 },
  ];
  const links: Record<string, unknown>[] = [];
  let y = 120;
  for (const [ent, rutas] of porEntidad) {
    const e = src.entities.find((x) => x.name === ent);
    const id = `grp-${slug(ent)}`;
    components.push({ id, name: e ? e.plural : "rutas del plugin", stereotype: e ? e.table ?? e.plural : "paths", package: "pkg-api", x: 380, y, w: 420, h: 90, items: rutas.map((r) => `${r.method} ${r.path}`), ...(e?.def.description ? { description: e.def.description } : {}), itemDescriptions: Object.fromEntries(rutas.filter((r) => r.description).map((r) => [`${r.method} ${r.path}`, r.description])) });
    links.push({ from: "app", to: id, label: "HTTP" });
    if (e) links.push({ from: id, to: "db", label: "SQL" });
    y += 110;
  }
  const domainOf = src.domainOf ?? (() => "externo");
  const ajenos = [...new Set((src.foreign ?? []).map(domainOf))];
  ajenos.forEach((d, i) => {
    const pkg = `pkg-ext-${slug(d)}`;
    packages.push({ id: pkg, name: d, stereotype: "otro dominio", palette: "#FEF3C7", x: 900, y: 300 + i * 180, w: 240, h: 150, icon: "mdi:puzzle-outline" });
    const id = `ext-${slug(d)}`;
    const ents = (src.foreign ?? []).filter((e) => domainOf(e) === d);
    components.push({ id, name: ents.map((e) => e.plural).join(", "), stereotype: "entidades", package: pkg, x: 920, y: 340 + i * 180, w: 200, h: 64, provides: ents.map((e) => e.plural) });
    // el consumidor es la entidad propia que se relaciona con la ajena (socket propio → O del proveedor)
    for (const propia of src.entities) {
      const usa = Object.values(propia.meta.relations).some((r) => ents.some((x) => x.name === (typeof r.target === "string" ? r.target : "")));
      if (usa && porEntidad.has(propia.name)) links.push({ from: `grp-${slug(propia.name)}`, to: id, label: "relación" });
    }
  });
  return {
    componentDiagram: {
      title: `${src.name} · Componentes`,
      layout: { mode: "pack", minGap: 72, rowGap: 160, colGutter: 120, pkgCorridor: 360, lanePitch: 32, allowDiagonal: false },
      packages,
      components,
      links,
    },
  };
}

// ===================================================================================== ruta

/** Un paso del flujo de una ruta (el modelo neutral del que salen el vector y la secuencia). */
type Paso = { id: string; label: string; icon: string; op?: CrudOp; error?: string; sse?: boolean };

/** Los pasos de una ruta, inferidos de su definición: puerta, validación, `pre*`, acceso y respuesta. */
export function routeSteps(src: RichSource, r: RichRoute): Paso[] {
  const e = src.entities.find((x) => x.name === r.entity);
  const op = crudOpOf(r.name, r.method);
  const pasos: Paso[] = [];
  if (r.secured !== false) pasos.push({ id: "seg", label: "Puerta: sesión y permiso de la acción (401 / 403)", icon: "mdi:shield-check-outline" });
  if ((op === "C" || op === "U") && (e || r.validates)) pasos.push({ id: "val", label: `Valida el cuerpo con el molde Zod de ${e?.singular ?? "la ruta"} (400)`, icon: "mdi:check-decagram-outline" });
  for (const h of r.hooks ?? []) pasos.push({ id: `h-${slug(h)}`, label: `Verificación ${h} (texto = 400)`, icon: "mdi:filter-check-outline" });
  if (e) {
    const verbo = { C: "Inserta", R: "Lee", U: "Actualiza", D: "Borra" }[op];
    pasos.push({ id: "acc", label: `${verbo} en ${e.table ?? e.plural}${op === "R" && r.path.includes("{") ? " (404 si no existe)" : ""}`, icon: "mdi:database-outline", op });
    for (const d of r.details ?? []) pasos.push({ id: `det-${slug(d)}`, label: `Propaga el detalle ${d} con el maestro`, icon: "mdi:source-branch", op });
  } else {
    pasos.push({ id: "acc", label: `Ejecuta ${r.name}()`, icon: "mdi:cog-outline" });
  }
  if (r.sse) pasos.push({ id: "sse", label: "Emite cada evento por SSE (text/event-stream)", icon: "mdi:broadcast", sse: true });
  pasos.push({ id: "ok", label: r.sse ? "Cierra el stream" : op === "C" && e ? "201 con el registro creado" : op === "D" && e ? "204 sin cuerpo" : "200 con el JSON", icon: "mdi:reply-outline" });
  return pasos;
}

/** Ruta enriquecida (`vectorFlow`): columnas por contexto, puentes CRUD y la respuesta de vuelta. */
export function routeVectorPayload(src: RichSource, r: RichRoute): Record<string, unknown> {
  const e = src.entities.find((x) => x.name === r.entity);
  const pasos = routeSteps(src, r);
  const ruta = `${r.method} ${r.path}`;
  const ctl = e ? `ServerController(${e.plural})` : `${src.name}`;
  const columns: Record<string, unknown>[] = [
    { id: "cliente", label: "Cliente", tipo: "clientes", align: "center", nodes: [{ id: "cliente", label: e ? `ClientController(${e.plural})` : "createClient", kind: "class", class: { name: e ? `${pascal(e.plural)}Client` : "createClient", stereotype: "ClientController", methods: [`${r.name}()`] } }] },
    {
      id: "C", label: "App / API", tipo: "componentes", groups: [{ id: "propios", label: `Propios (${src.name})` }],
      nodes: [{ id: "api", label: src.name, kind: "component", group: "propios", component: { name: e ? e.plural : src.name, stereotype: `DER · ${src.domain}`, items: [ruta] }, ...(r.description ? { description: r.description } : {}) }, { id: "fin", label: "Fin", shape: "end" }],
    },
    { id: "F", label: `DER · ${ctl}`, tipo: "flujo", nodes: pasos.map((p) => ({ id: p.id, label: p.label, icon: p.icon })) },
  ];
  const edges: Record<string, unknown>[] = [
    { from: "cliente", to: "api", label: `HTTP ${ruta}` },
    { from: "api", to: "ctl", label: ruta },
    { from: "ctl", to: pasos[0]!.id },
  ];
  pasos.slice(1).forEach((p, i) => edges.push({ from: pasos[i]!.id, to: p.id }));
  edges.push({ from: pasos.at(-1)!.id, to: "fin" }, { from: "fin", to: "api", label: r.sse ? "respuesta (stream)" : "respuesta" });
  const ctlNodes: Record<string, unknown>[] = [{ id: "ctl", label: ctl, kind: "class", class: { name: `${pascal(e?.plural ?? src.name)}Controller`, stereotype: "ServerController", methods: [`${r.name}()`] } }];
  if (e) {
    const ops = [...new Set(pasos.filter((p) => p.op).map((p) => p.op!))];
    for (const op of ops) {
      ctlNodes.push({ id: `ctl-${op}`, label: `${r.name}()`, shape: "bridge", of: "ctl", op });
      edges.push({ from: "ctl-" + op, to: "tabla", kind: "dashed" });
    }
    for (const p of pasos.filter((x) => x.op)) edges.push({ from: p.id, to: `ctl-${p.op}`, kind: "dashed", label: SQL_DE_OP[p.op!] });
  }
  columns.push({ id: "controllers", label: "Controllers", tipo: "controllers", nodes: ctlNodes });
  if (e) {
    const grupo = `${slug(src.name)}-${slug(src.domain)}`;
    columns.push({
      id: "P", label: src.engine ?? "Base de datos", tipo: "tablas", groups: [{ id: grupo, label: `${src.name} · ${src.domain}` }],
      nodes: [{ id: "tabla", label: e.table ?? e.plural, kind: "tableder", group: grupo, table: { name: e.table ?? e.plural, attributes: atributos(e) }, ...(e.meta.schema.description ? { description: e.meta.schema.description } : {}) }],
    });
  }
  if (r.sse) (columns[2]!["nodes"] as Record<string, unknown>[]).push({ id: "n-sse", shape: "comment", about: "sse", label: "Se repite por cada evento del stream" });
  return { vectorFlow: { title: `${r.name} (${ruta})`, steps: "auto", columns, edges } };
}

/** La misma ruta como secuencia: actores por contexto y un mensaje por paso (pestaña junto al enriquecido). */
export function routeSequencePayload(src: RichSource, r: RichRoute): Record<string, unknown> {
  const e = src.entities.find((x) => x.name === r.entity);
  const pasos = routeSteps(src, r);
  const ruta = `${r.method} ${r.path}`;
  const actors = [
    { id: "C", label: e ? `ClientController(${e.plural})` : "createClient", icon: "mdi:monitor-cellphone", kind: "participant" },
    { id: "S", label: `DER · ${e ? `ServerController(${e.plural})` : src.name}`, icon: "mdi:server", kind: "participant" },
    ...(e ? [{ id: "P", label: src.engine ?? "Base de datos", icon: "mdi:database", kind: "participant" }] : []),
  ];
  const messages: Record<string, unknown>[] = [{ id: "m1", from: "C", to: "S", label: ruta, kind: "sync", ...(r.description ? { description: r.description } : {}) }];
  for (const p of pasos) {
    const toca = p.op && e;
    messages.push({ id: `m${messages.length + 1}`, from: "S", to: p.id === "ok" ? "C" : toca ? "P" : "S", label: toca ? `${SQL_DE_OP[p.op!]} · ${p.label}` : p.label, kind: p.id === "ok" ? "reply" : toca ? "sync" : "self" });
  }
  const fragments = r.sse ? [{ id: "f-sse", kind: "loop", name: "por cada evento (SSE)", messages: messages.filter((m) => String(m["label"]).includes("SSE")).map((m) => m["id"]) }] : [];
  return { sequence: { title: `${r.name} (${ruta})`, actors, messages, fragments } };
}

/** Las rutas CRUD de una entidad (las que registra el controller), más sus endpoints. */
export function entityRoutes(e: Entity<any>, basePath = ""): RichRoute[] {
  const b = basePath.replace(/\/+$/, "");
  const S = `${b}/${e.singularPath.join("/")}`;
  const L = `${b}/${e.pluralPath.join("/")}`;
  const P = e.meta.pks.map((k) => `{${k}}`).join("/");
  const out: RichRoute[] = [];
  const soloLectura = e.def.administrable === false;
  out.push({ name: "get", method: "GET", path: `${S}/${P}`, entity: e.name });
  if (!soloLectura) out.push({ name: "post", method: "POST", path: S, entity: e.name, hooks: e.hooks["prePost"] ? ["prePost"] : [] });
  if (!soloLectura) out.push({ name: "put", method: "PUT", path: `${S}/${P}`, entity: e.name, hooks: e.hooks["prePut"] ? ["prePut"] : [] });
  if (!soloLectura) out.push({ name: "delete", method: "DELETE", path: `${S}/${P}`, entity: e.name });
  out.push({ name: "list", method: "GET", path: L, entity: e.name });
  out.push({ name: "query", method: "GET", path: `${L}?q=<QuerySpec>`, entity: e.name });
  for (const [name, ep] of Object.entries(e.endpoints)) {
    const seg = ep.path ?? name;
    out.push({ name, method: ep.method, path: ep.scope === "one" ? `${S}/${P}/${seg}` : `${L}/${seg}`, entity: e.name, ...(ep.description ? { description: ep.description } : {}) });
  }
  return out;
}
