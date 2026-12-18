/**
 * <mr-stats> — fila de indicadores (`<iswc-stat>`) definidos en JSON: cada uno toma su valor del resultado con una
 * consulta `Obj.getValue` (p. ej. `{ "celdas": { "[nivel=total]": { "total": true } } }`) y un formato.
 */
import { createComponente, define, html } from "../../../base/component.ts";
import type { StatsProps } from "../../../consts/schemas.ts";
import { valueStat } from "../../../core/stats.ts";

const MrStats = createComponente<StatsProps>(import.meta.url, "mr-stats", { stats: [], datos: null }, (root, props) => {
  if (!props.stats.length) return;
  root.append(html`
    <div class="stats" part="stats">
      ${props.stats.map((s) => html`<iswc-stat label=${s.label} value=${valueStat(s, props.datos)} icon=${s.icon ?? ""} color=${s.color ?? "brand"}></iswc-stat>`)}
    </div>
  `);
});

define("mr-stats", MrStats);
