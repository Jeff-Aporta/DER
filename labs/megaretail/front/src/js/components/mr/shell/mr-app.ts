/**
 * <mr-app> — shell de la app (`<iswc-app-shell>` + `<iswc-app-nav>`): navegación de `ui/app.json` (secciones → entidades,
 * flujos o reportes), el selector de usuario (`<mr-session>`) y la vista activa (`<mr-entity-view>`, `<mr-flow>` o
 * `<mr-report>`). Toda la app sale de JSON: no hay código por entidad. Al arrancar conecta con el API (manifiesto de
 * `public-controllers`: núcleo + módulos) antes de pintar.
 */
import { createComponente, define, html, messageOf } from "../../../base/component.ts";
import type { AppProps, NavEl, NavRow, View, AppUi } from "../../../consts/schemas.ts";
import { conectar } from "../../../core/der.ts";
import { alChange, state, setView } from "../../../core/state.ts";
import { appUi, flujosUi, reportsUi } from "../../../core/ui-config.ts";
import { refreshSession } from "./mr-session.ts";
import "./mr-session.ts";
import "../data/mr-entity-view.ts";
import "../forms/mr-flow.ts";
import "../data/mr-report.ts";

let ui: AppUi | null = null;
let flujos: Record<string, { titulo: string; icon?: string}> = {};
let reports: Record<string, { titulo: string; icon?: string}> = {};

/** Filas de `<iswc-app-nav>`: la primaria con las secciones y una secundaria por sección. */
function rowsNav(app: AppUi, view: View): NavRow[] {
  const primaria: NavRow = { id: "seccion", value: view.seccion, tabs: app.nav.map((s) => ({ id: s.id, label: s.label, icon: s.icon })) };
  const secundarias: NavRow[] = app.nav.map((s) => ({
    id: `tabs-${s.id}`,
    parent: s.id,
    value: view.seccion === s.id ? view.tab : (s.entidades?.[0] ?? s.flujos?.[0] ?? s.reportes?.[0] ?? ""),
    tabs: [
      ...(s.entidades ?? []).map((e) => ({ id: e, label: app.entidades[e]?.titulo ?? e, icon: app.entidades[e]?.icon })),
      ...(s.flujos ?? []).map((f) => ({ id: f, label: flujos[f]?.titulo ?? f, icon: flujos[f]?.icon })),
      ...(s.reportes ?? []).map((r) => ({ id: r, label: reports[r]?.titulo ?? r, icon: reports[r]?.icon })),
    ],
  }));
  return [primaria, ...secundarias];
}

/** Vista inicial: la primera pestaña de la primera sección (o la guardada en el hash `#seccion/tab`). */
function viewInitial(app: AppUi): View {
  const hash = location.hash.replace(/^#/, "");
  const [seccion, tab] = hash.split("/");
  const s = app.nav.find((x) => x.id === seccion) ?? app.nav[0]!;
  const tabs = [...(s.entidades ?? []), ...(s.flujos ?? []), ...(s.reportes ?? [])];
  return { seccion: s.id, tab: tab && tabs.includes(tab) ? tab : tabs[0] ?? "" };
}

/** Componente de la vista activa según el tipo de pestaña. */
function viewActiva(app: AppUi, view: View, version: number): DocumentFragment {
  const s = app.nav.find((x) => x.id === view.seccion);
  if (!s) return html`<iswc-callout color="danger">Sección desconocida.</iswc-callout>`;
  if (s.entidades?.includes(view.tab)) {
    const el = document.createElement("mr-entity-view") as HTMLElement & { props: unknown };
    el.props = { entidad: view.tab, version, seleccion: null, modo: "lista" };
    return html`${el}`;
  }
  if (s.flujos?.includes(view.tab)) {
    const el = document.createElement("mr-flow") as HTMLElement & { props: unknown };
    el.props = { id: view.tab, flujo: null, resultado: null, version };
    return html`${el}`;
  }
  if (s.reportes?.includes(view.tab)) {
    const el = document.createElement("mr-report") as HTMLElement & { props: unknown };
    el.props = { id: view.tab, reporte: null, datos: null, filas: [] };
    return html`${el}`;
  }
  return html`<iswc-callout color="neutral">Elige una pestaña.</iswc-callout>`;
}

const MrApp = createComponente<AppProps>(import.meta.url, "mr-app", { vista: null, listo: false, error: null }, (root, props, host) => {
  if (props.error) {
    root.append(html`<iswc-callout color="danger" icon="mdi:alert">${props.error}</iswc-callout>`);
    return;
  }
  if (!props.listo || !ui) {
    root.append(html`<div class="cargando"><iswc-spinner></iswc-spinner><span>Cargando MegaRetail…</span></div>`);
    void (async () => {
      try {
        ui = await appUi();
        await conectar(ui.api);
        flujos = await flujosUi();
        reports = await reportsUi();
        if (!state.usuario) {
          const { setUsuario } = await import("../../../core/state.ts");
          setUsuario(ui.usuarioInicial);
        }
        const vista = viewInitial(ui);
        setView(vista);
        host.props = { listo: true, vista };
        document.documentElement.setAttribute("data-app-ready", "");
      } catch (err) {
        host.props = { error: messageOf(err) };
      }
    })();
    return;
  }
  const app = ui;
  const vista = props.vista ?? viewInitial(app);
  let version = 0;
  const alNavegar = (e: Event) => {
    const { row, id } = (e as CustomEvent<{ row: string; id: string }>).detail;
    const nav = e.currentTarget as NavEl;
    const actual = state.vista ?? vista;
    const nueva: View = row === "seccion" ? viewInitialOf(app, id) : { seccion: actual.seccion, tab: id };
    setView(nueva);
    location.hash = `${nueva.seccion}/${nueva.tab}`;
    nav.rows = rowsNav(app, nueva);
    root.querySelector(".vista")?.replaceChildren(viewActiva(app, nueva, ++version));
    host.props.vista = nueva;
  };
  root.append(html`
    <iswc-app-shell brand=${app.titulo} logo=${app.logo ?? "mdi:domain"} toast="top-end" home-label="MegaRetail">
      <iswc-app-nav slot="nav" oniswc-nav-select=${alNavegar}></iswc-app-nav>
      <mr-session slot="actions"></mr-session>
      <iswc-theme-toggle slot="actions" scope="root"></iswc-theme-toggle>
      <main class="vista" part="vista">${viewActiva(app, vista, version)}</main>
      <footer slot="footer" class="pie"><span>${app.subtitulo ?? ""}</span><span>controllers por HTTP · kit iswc · todo desde JSON</span></footer>
    </iswc-app-shell>
  `);
  const nav = root.querySelector<NavEl>("iswc-app-nav")!;
  nav.rows = rowsNav(app, vista);
  const session = root.querySelector<HTMLElement & { props: Partial<Record<string, unknown>> }>("mr-session")!;
  void refreshSession(session);
  // al cambiar el perfil (usuario) la vista se repinta: botones, permisos y datos se reevalúan
  alChange("perfil", () => {
    const actual = state.vista ?? vista;
    root.querySelector(".vista")?.replaceChildren(viewActiva(app, actual, ++version));
  });
});

/** Primera pestaña de una sección. */
function viewInitialOf(app: AppUi, seccion: string): View {
  const s = app.nav.find((x) => x.id === seccion) ?? app.nav[0]!;
  return { seccion: s.id, tab: s.entidades?.[0] ?? s.flujos?.[0] ?? s.reportes?.[0] ?? "" };
}

define("mr-app", MrApp);
