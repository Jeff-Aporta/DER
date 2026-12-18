/**
 * <mr-flow> — pantalla de un flujo de negocio definido en `ui/flujos.json`: el formulario se genera del `schema` del
 * flujo (JSON tipo DER: relaciones → selectores modales, listas → carrito) y al enviar llama el `path` del plugin DER
 * (el `call` del cliente del dominio). Muestra el resultado y respeta `permiso`; la validación la hace el API.
 */
import { notify, createComponente, define, html, messageOf } from "../../../base/component.ts";
import type { FlowProps } from "../../../consts/schemas.ts";
import { domain } from "../../../core/der.ts";
import { state, can } from "../../../core/state.ts";
import { applyUi, modeloOfSchema } from "../../../core/form-model.ts";
import { flujosUi } from "../../../core/ui-config.ts";
import "./mr-form.ts";

const currency = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 2 });

/** Valor legible de una celda del resultado. */
function legible(k: string, v: unknown): string {
  if (v == null) return "—";
  if (typeof v === "number") return /total|precio|costo|monto/.test(k) ? currency.format(v) : String(v);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    const name = o["nombre"] ?? o["razon_social"] ?? o["consecutivo"] ?? o["sku"];
    return name != null ? String(name) : JSON.stringify(v);
  }
  return String(v);
}

/** Resultado como lista clave → valor (objeto) o tabla (lista de objetos). */
function result(data: unknown): DocumentFragment {
  if (Array.isArray(data)) {
    if (!data.length) return html`<p class="vacio">Sin filas.</p>`;
    const keys = Object.keys(data[0] as Record<string, unknown>).filter((k) => typeof (data[0] as Record<string, unknown>)[k] !== "object");
    return html`<table class="tabla"><thead><tr>${keys.map((k) => html`<th>${k}</th>`)}</tr></thead><tbody>${data.map((row) => html`<tr>${keys.map((k) => html`<td>${legible(k, (row as Record<string, unknown>)[k])}</td>`)}</tr>`)}</tbody></table>`;
  }
  if (data && typeof data === "object") {
    const entradas = Object.entries(data as Record<string, unknown>);
    return html`<dl class="kv">${entradas.map(([k, v]) => html`<div class="par"><dt>${k}</dt><dd>${Array.isArray(v) && v.length && typeof v[0] === "object" ? result(v) : legible(k, v)}</dd></div>`)}</dl>`;
  }
  return html`<p>${String(data)}</p>`;
}

const MrFlow = createComponente<FlowProps>(
  import.meta.url,
  "mr-flow",
  { id: "", flujo: null, resultado: null, error: null, permitido: true, version: 0 },
  (root, props, host) => {
    if (!props.flujo) {
      root.append(html`<iswc-spinner></iswc-spinner>`);
      void flujosUi().then((flujos) => {
        const flujo = flujos[props.id];
        if (!flujo) throw new Error(`El flujo "${props.id}" no está en ui/flujos.json`);
        if (host.isConnected) host.props = { flujo, permitido: can(flujo.permiso, "POST") };
      }).catch((err: unknown) => root.replaceChildren(html`<iswc-callout color="danger">${messageOf(err)}</iswc-callout>`));
      return;
    }
    const flujo = props.flujo;
    const modelo = applyUi(modeloOfSchema(flujo.schema, "crear"), flujo);
    const send = async (ev: Event) => {
      const body = (ev as CustomEvent<{ cuerpo: Record<string, unknown> }>).detail.cuerpo;
      const form = ev.target as HTMLElement & { props: unknown };
      if (flujo.confirmar && !confirm(flujo.confirmar)) return;
      form.props = { enviando: true, error: null };
      try {
        const pks: Record<string, string> = {};
        for (const [pk, field] of Object.entries(flujo.pks ?? {})) {
          pks[pk] = String(body[field] ?? "");
          delete body[field];
        }
        const data = await domain().call(flujo.path, body, pks);
        const json = data && typeof data === "object" && "toJSON" in data ? (data as { toJSON(): unknown }).toJSON() : Array.isArray(data) ? data.map((d) => (d && typeof d === "object" && "toJSON" in d ? (d as { toJSON(): unknown }).toJSON() : d)) : data;
        notify(`${flujo.titulo}: listo`, "success");
        host.props = { resultado: json, error: null, version: props.version + 1 };
      } catch (err) {
        form.props = { enviando: false, error: messageOf(err) };
        notify(messageOf(err), "danger");
      }
    };
    root.append(html`
      <section class="flujo" part="flujo">
        <header class="cabecera" part="cabecera">
          ${flujo.icon ? html`<iswc-icon icon=${flujo.icon}></iswc-icon>` : ""}
          <div>
            <h2>${flujo.titulo}</h2>
            ${flujo.descripcion ? html`<p class="descripcion">${flujo.descripcion}</p>` : ""}
          </div>
          ${flujo.permiso ? html`<iswc-badge color=${props.permitido ? "success" : "danger"} variant="soft"><iswc-icon slot="start" icon=${props.permitido ? "mdi:lock-open-variant-outline" : "mdi:lock"}></iswc-icon>${flujo.permiso}</iswc-badge>` : ""}
        </header>
        ${props.permitido ? "" : html`<iswc-callout color="warning" icon="mdi:lock">${state.usuario ? `El rol ${state.perfil?.irol ?? ""} no tiene el permiso «${flujo.permiso}». El API responderá 403.` : "Sin usuario activo: elige uno en la barra superior."}</iswc-callout>`}
        <div class="cuerpo" part="cuerpo">
          <iswc-card class="formulario">
            <mr-form onmr-submit=${send}></mr-form>
          </iswc-card>
          ${props.resultado !== null ? html`
            <iswc-card class="resultado" part="resultado">
              <strong slot="header">${flujo.resultado?.titulo ?? "Resultado"}</strong>
              ${result(props.resultado)}
            </iswc-card>` : ""}
        </div>
      </section>
    `);
    const form = root.querySelector<HTMLElement & { props: unknown }>("mr-form")!;
    form.props = { modelo, modo: "crear", valor: {}, validar: null, textoEnviar: flujo.titulo, textoCancelar: null };
  },
);

define("mr-flow", MrFlow);
