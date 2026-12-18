/**
 * <mr-report> — reporte definido en `ui/reportes.json`: parámetros (formulario generado, GET con query string),
 * indicadores (`<mr-stats>`) y la tabla (`<iswc-ag-grid>`) con columnas JSON, filtro y agrupación opcionales.
 */
import { notify, createComponente, define, html, messageOf } from "../../../base/component.ts";
import type { GridEl, ReportProps } from "../../../consts/schemas.ts";
import { domain } from "../../../core/der.ts";
import { state, can } from "../../../core/state.ts";
import { applyUi, modeloOfSchema } from "../../../core/form-model.ts";
import { aplanar, valueRoute } from "../../../core/grid-model.ts";
import { reportsUi } from "../../../core/ui-config.ts";
import "../forms/mr-form.ts";
import "./mr-stats.ts";

/** Filas del resultado: `filas` (ruta) o el arreglo raíz; aplanadas y filtradas según el JSON. */
function rowsOf(report: ReportProps["reporte"], data: unknown): Record<string, unknown>[] {
  if (!report) return [];
  const base = report.filas ? valueRoute(data, report.filas) : data;
  const list = Array.isArray(base) ? base as Record<string, unknown>[] : [];
  const filter = report.filtro ?? {};
  return list.filter((f) => Object.entries(filter).every(([k, v]) => f[k] === v)).map((f, i) => ({ __id: String(i), ...aplanar(f, report.columnas) }));
}

async function query(props: ReportProps, host: HTMLElement & { props: Partial<ReportProps> }, params: Record<string, unknown>): Promise<void> {
  if (!props.reporte) return;
  host.props = { cargando: true, error: null };
  try {
    const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => [k, String(v)]));
    const data = await domain().call(props.reporte.path, Object.keys(clean).length ? clean : undefined);
    host.props = { datos: data, filas: rowsOf(props.reporte, data), cargando: false };
  } catch (err) {
    host.props = { cargando: false, error: messageOf(err), filas: [], datos: null };
    notify(messageOf(err), "danger");
  }
}

const MrReport = createComponente<ReportProps>(
  import.meta.url,
  "mr-report",
  { id: "", reporte: null, datos: null, filas: [], error: null, cargando: false, permitido: true },
  (root, props, host) => {
    if (!props.reporte) {
      root.append(html`<iswc-spinner></iswc-spinner>`);
      void reportsUi().then((reports) => {
        const report = reports[props.id];
        if (!report) throw new Error(`El reporte "${props.id}" no está en ui/reportes.json`);
        if (!host.isConnected) return;
        host.props = { reporte: report, permitido: can(report.permiso, "GET") };
        void query({ ...props, reporte: report }, host, {});
      }).catch((err: unknown) => root.replaceChildren(html`<iswc-callout color="danger">${messageOf(err)}</iswc-callout>`));
      return;
    }
    const r = props.reporte;
    const modelo = r.params ? applyUi(modeloOfSchema({ columns: r.params.columns }, "crear"), { campos: r.campos }) : null;
    root.append(html`
      <section class="reporte" part="reporte">
        <header class="cabecera" part="cabecera">
          ${r.icon ? html`<iswc-icon icon=${r.icon}></iswc-icon>` : ""}
          <div>
            <h2>${r.titulo}</h2>
            ${r.descripcion ? html`<p class="descripcion">${r.descripcion}</p>` : ""}
          </div>
          ${r.permiso ? html`<iswc-badge color=${props.permitido ? "success" : "danger"} variant="soft">${r.permiso}</iswc-badge>` : ""}
        </header>
        ${props.permitido ? "" : html`<iswc-callout color="warning" icon="mdi:lock">${state.usuario ? `El rol ${state.perfil?.irol ?? ""} no tiene el permiso «${r.permiso}».` : "Sin usuario activo: elige uno en la barra superior."}</iswc-callout>`}
        ${modelo ? html`<iswc-card class="parametros"><mr-form onmr-submit=${(e: Event) => query(props, host, (e as CustomEvent<{ cuerpo: Record<string, unknown> }>).detail.cuerpo)}></mr-form></iswc-card>` : ""}
        ${props.error ? html`<iswc-callout color="danger" icon="mdi:alert-circle">${props.error}</iswc-callout>` : ""}
        <mr-stats></mr-stats>
        <div class="tabla" part="tabla">
          ${props.cargando ? html`<iswc-spinner class="cargando"></iswc-spinner>` : ""}
          <iswc-ag-grid density="compact" get-row-id="__id" group-by=${r.groupBy ?? ""}></iswc-ag-grid>
          ${!props.cargando && !props.filas.length ? html`<iswc-callout color="neutral" icon="mdi:database-remove-outline">Sin datos para estos parámetros.</iswc-callout>` : ""}
        </div>
      </section>
    `);
    const form = root.querySelector<HTMLElement & { props: unknown }>("mr-form");
    if (form && modelo) form.props = { modelo, modo: "crear", valor: {}, textoEnviar: "Consultar", textoCancelar: null };
    const stats = root.querySelector<HTMLElement & { props: unknown }>("mr-stats")!;
    stats.props = { stats: r.stats ?? [], datos: props.datos };
    const grid = root.querySelector<GridEl>("iswc-ag-grid")!;
    grid.api.setColumns(r.columnas.map((c) => ({ ...c, header: c.header ?? c.field, sortable: c.sortable ?? true, filter: c.filter ?? true })));
    grid.api.setRows(props.filas);
  },
);

define("mr-report", MrReport);
