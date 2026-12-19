/**
 * Diagramas DER: payloads declarativos para <iswc-er-diagram> y <iswc-class-diagram>
 * derivados de defineSchema / defineEntity, con propagación como arista punteada.
 */
import { assertEquals, assert, assertStringIncludes } from "@std/assert";
import {
  CategoriaEntity,
  CrisisEntity,
  LineaEntity,
  PedidoEntity,
  ProductoEntity,
} from "@Jeff-Aporta/DER/agents/labs/examples/domain.ts";
import {
  classDiagramPayload,
  diagramPayloads,
  erDiagramPayload,
} from "@Jeff-Aporta/DER/src/01-objects/diagram.ts";
import { routeSequencePayload, routeSteps, routeVectorPayload } from "@Jeff-Aporta/DER/src/01-objects/diagram-rich.ts";
import type { RichSource } from "@Jeff-Aporta/DER/src/01-objects/diagram-rich.ts";
import { apiIndexMd, entityContractMd } from "@Jeff-Aporta/DER/src/02-controllers/server/doc.ts";

const entities = [CategoriaEntity, ProductoEntity, PedidoEntity, LineaEntity, CrisisEntity];

Deno.test("diagram: ER cubre todas las entidades y marca PK/FK", () => {
  const { erDiagram } = erDiagramPayload(entities);
  assertEquals(erDiagram.entities.length, 5);
  const producto = erDiagram.entities.find((e) => e.id === "producto");
  assert(producto, "falta la caja producto");
  const pk = producto.attributes.find((a) => a.name === "iproducto");
  assertEquals(pk?.key, "PK");
  const fk = producto.attributes.find((a) => a.name === "icategoria");
  assertEquals(fk?.key, "FK");
  assertEquals(fk?.type, "varchar");
});

Deno.test("diagram: cardinalidades one→1 y many→N", () => {
  const { erDiagram } = erDiagramPayload(entities);
  const aCategoria = erDiagram.relations.find((r) => r.from === "producto" && r.to === "categoria");
  assert(aCategoria, "falta producto→categoria");
  assertEquals(aCategoria.fromCard, "many");
  assertEquals(aCategoria.toCard, "one");
  assertEquals(aCategoria.identifying, false);

  const aLineas = erDiagram.relations.find((r) => r.from === "pedido" && r.to === "pedido/linea");
  assert(aLineas, "falta pedido→linea");
  assertEquals(aLineas.fromCard, "one");
  assertEquals(aLineas.toCard, "many");
  assertEquals(aLineas.identifying, true);
});

Deno.test("diagram: FK nullable usa zeroOrOne / zeroOrMany", () => {
  const { erDiagram } = erDiagramPayload(entities, { nullableCards: true });
  const rel = erDiagram.relations.find((r) => r.from === "producto" && r.to === "categoria");
  assert(rel, "falta producto→categoria");
  assertEquals(rel.fromCard, "zeroOrMany");
  assertEquals(rel.toCard, "zeroOrOne");
});

Deno.test("diagram: propagación se dibuja punteada y etiquetada", () => {
  const { erDiagram } = erDiagramPayload(entities, { propagations: { pedido: ["lineas"] } });
  const rel = erDiagram.relations.find((r) => r.from === "pedido" && r.to === "pedido/linea");
  assert(rel, "falta pedido→linea");
  assertEquals(rel.dashStyle, "dashed");
  assertEquals(rel.label, "lineas (propaga)");
});

Deno.test("diagram: clases usan dependency para propagación", () => {
  const { classDiagram } = classDiagramPayload(entities, { propagations: { pedido: ["lineas"] } });
  const rel = classDiagram.relations.find((r) => r.from === "pedido" && r.to === "pedido/linea");
  assert(rel, "falta pedido→linea");
  assertEquals(rel.kind, "dependency");
  assertEquals(rel.label, "propaga");
  const normal = classDiagram.relations.find((r) => r.from === "producto" && r.to === "categoria");
  assert(normal, "falta producto→categoria");
  assertEquals(normal.kind, "association");
  assertEquals(normal.label, "1");
});

Deno.test("diagram: diagramPayloads emite los dos payloads", () => {
  const { er, class: cls } = diagramPayloads(entities);
  assert(er.erDiagram, "falta erDiagram");
  assert(cls.classDiagram, "falta classDiagram");
  assertEquals(cls.classDiagram.classes.length, 5);
  assertStringIncludes(cls.classDiagram.classes[0]!.attributes[0]!, "+");
});

Deno.test("diagram: /doc de la entidad incrusta el payload ER", () => {
  const md = entityContractMd(ProductoEntity, { entities });
  assertStringIncludes(md, "## Diagrama");
  assertStringIncludes(md, "\"erDiagram\"");
  assertStringIncludes(md, "categoria");
});

Deno.test("diagram: índice del API incrusta ER y clases", () => {
  const md = apiIndexMd(entities, "/api");
  assertStringIncludes(md, "## Diagrama entidad-relación\n");
  assertStringIncludes(md, "```iswc-er diagram-style=paradigm color=viewer\n"); // el kit lo dibuja (no un JSON para copiar)
  assertStringIncludes(md, "## Diagrama de clases");
  assertStringIncludes(md, "\"classDiagram\"");
});

Deno.test("diagram: la doc de una entidad dibuja también las tablas con las que se relaciona (en los dos sentidos)", () => {
  // producto apunta a categoria; pedido/linea apunta a producto: las dos son vecinas de producto
  const md = entityContractMd(ProductoEntity, { entities });
  assertStringIncludes(md, "```iswc-er diagram-style=paradigm color=viewer\n");
  const json = md.slice(md.indexOf("```iswc-er diagram-style=paradigm color=viewer\n") + 47, md.indexOf("\n```", md.indexOf("```iswc-er diagram-style=paradigm color=viewer\n")));
  const ids = (JSON.parse(json) as { erDiagram: { entities: { id: string }[] } }).erDiagram.entities.map((e) => e.id);
  assertEquals(ids[0], ProductoEntity.name);
  assert(ids.includes(CategoriaEntity.name), `falta la tabla a la que apunta: ${ids}`);
  assert(ids.length >= 3, `faltan las tablas que la apuntan: ${ids}`);
});

Deno.test("diagram: la doc de una entidad trae ER por dominios, componentes sin O-a-O y rutas enriquecidas con su secuencia", () => {
  const md = entityContractMd(ProductoEntity, { entities, table: "productos" });
  const bloques = (fence: string) => {
    const out: any[] = [];
    let i = md.indexOf(fence + "\n");
    while (i >= 0) {
      out.push(JSON.parse(md.slice(i + fence.length + 1, md.indexOf("\n```", i))));
      i = md.indexOf(fence + "\n", i + 1);
    }
    assert(out.length, `falta ${fence}`);
    return out;
  };
  // ER: base → dominio → la entidad en su propio cajón (jerarquía por parent)
  const er = bloques("```iswc-er diagram-style=paradigm color=viewer")[0].erDiagram;
  const raiz = er.groups.find((g: { parent?: string }) => !g.parent);
  const dominio = er.groups.find((g: { parent?: string }) => g.parent === raiz.id);
  const foco = er.groups.find((g: { parent?: string }) => g.parent === dominio.id);
  assertEquals(er.entities.find((e: { id: string }) => e.id === ProductoEntity.name).group, foco.id);
  assert(er.relations.every((r: { label: string }) => /^[1N] a [1N]/.test(r.label)));
  const pares = er.relations.map((r: { from: string; to: string }) => [r.from, r.to].sort().join("|"));
  assertEquals(pares.length, new Set(pares).size);
  // componentes: la base no se cruza; ningún componente es origen hacia quien él mismo provee
  const comp = bloques("```iswc-component-diagram diagram-style=paradigm")[0].componentDiagram;
  assert(comp.packages.find((p: { id: string }) => p.id === "pkg-db").prohibido);
  for (const l of comp.links) assert(!comp.links.some((m: { from: string; to: string }) => m.from === l.to && m.to === l.from), "enlace O-a-O");
  // rutas: columnas por contexto, paso → puente → tabla, respuesta de vuelta; y su secuencia
  const rutas = bloques('```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"');
  const post = rutas.map((r) => r.vectorFlow).find((v) => v.title.startsWith("post "));
  assertEquals(post.columns.map((c: { tipo: string }) => c.tipo), ["clientes", "componentes", "flujo", "controllers", "tablas"]);
  const puente = post.columns[3].nodes.find((n: { shape?: string }) => n.shape === "bridge");
  assertEquals(puente.op, "C");
  assert(post.edges.some((e: any) => e.to === puente.id && e.label === "INSERT" && e.kind === "dashed"));
  assert(post.edges.some((e: any) => e.from === puente.id && e.to === "tabla"));
  assert(post.edges.some((e: any) => e.from === "fin" && e.to === "api" && e.label === "respuesta"));
  assertEquals(post.columns[4].nodes[0].table.name, "productos");
  assertEquals(bloques('```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"').length, rutas.length);
});

Deno.test("diagram: se puede desactivar el diagrama en la doc", () => {
  const md = entityContractMd(ProductoEntity, { entities, diagram: false });
  assert(!md.includes("## Diagrama"), "no debe incluir diagrama");
});

Deno.test("diagram: una ruta de plugin sin entidad no inventa el 201 ni la validación, y una ruta SSE se repite por cada evento", () => {
  const src: RichSource = { name: "Plugin", domain: "sistema", entities: [], routes: [] };
  const tomar = { name: "tomar", method: "POST", path: "/p/tomar" };
  const pasos = routeSteps(src, tomar);
  assert(!pasos.some((p) => p.id === "val"), "sin molde declarado no hay paso de validación");
  assertEquals(pasos.at(-1)!.label, "200 con el JSON");
  assert(routeSteps(src, { ...tomar, validates: true }).some((p) => p.id === "val"), "con molde declarado sí valida");
  const sse = { name: "eventos", method: "GET", path: "/p/eventos", sse: true };
  const flujo = routeVectorPayload(src, sse) as { vectorFlow: { columns: { nodes: { id: string; label?: string }[] }[] } };
  assert(flujo.vectorFlow.columns[2]!.nodes.some((n) => n.id === "n-sse" && /por cada evento/.test(n.label ?? "")), "el comentario del evento");
  const sec = routeSequencePayload(src, sse) as { sequence: { fragments: { name: string }[] } };
  assertEquals(sec.sequence.fragments[0]!.name, "por cada evento (SSE)");
});
