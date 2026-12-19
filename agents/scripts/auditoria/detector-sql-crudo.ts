/**
 * Detector `sql-crudo`: en los plugins NO hay SQL CRUDO (texto que se inyecta sin pasar por Kysely).
 *
 * Lo que se busca:
 *   - `sql.raw("...")` con un literal: SQL que se mete en la consulta sin parámetros (y sin citar);
 *   - un literal de texto con SQL (`select ... from ...`): el SQL quemado de un motor;
 *   - el nombre de una tabla PEGADO en el texto (`from com_mensajes`): lo que no se cita ni cambia de caso;
 *   - SQL de UN SOLO motor (`PRAGMA`, `datetime('now')`, `strftime(`, `ILIKE`).
 *
 * La forma buena es KYSELY (`sql` con parámetros, `selectFrom`, `ref`, `sql.id`/`sql.table` para los
 * identificadores) o la variante por motor (`{ pg, sqlite, mysql, mssql }`) declarada como dato.
 */
import { leer, relativa } from "./lib.ts";
import type { CtxDetector, Hallazgo, Resultado } from "./schemas.ts";

export const nombre = "sql-crudo";
export const titulo = "SQL crudo en los plugins";

/** Las carpetas donde se busca (los plugins). */
const CARPETAS = ["src/03-plugins/"];
/** Un literal de texto (comillas) con SQL dentro. */
const SQL_EN_TEXTO = /["'][^"'\n]*\b(select|insert\s+into|update|delete\s+from)\b[^"'\n]*\bfrom\b/i;
/** Las palabras que NO son un nombre de tabla. */
const PALABRAS = "if|exists|only|set|values|where|select|dual|and|or|not|null|default";
/** El nombre de una tabla pegado en el texto del SQL (no citado, no parametrizado). */
const TABLA_PEGADA = new RegExp(`\\b(from|join|into|update)\\s+(?!(${PALABRAS})\\b)[A-Za-z_][A-Za-z0-9_]*(?![\\w$])`, "i");
/** SQL de un solo motor. */
const SQL_DE_UN_MOTOR = /\b(PRAGMA|datetime\s*\(\s*'now'|strftime\s*\(|ILIKE\b)/i;

/**
 * @param {{raiz: string, ficheros: string[]}} ctx
 */
export function detectar(ctx: CtxDetector): Resultado {
  const hallazgos: Hallazgo[] = [];
  for (const fichero of ctx.ficheros ?? []) {
    const rel = relativa(ctx.raiz, fichero).replace(/\\/g, "/");
    if (!CARPETAS.some((c) => rel.includes(c))) continue;
    const texto = ctx.textos?.get(fichero) ?? leer(fichero);
    texto.split("\n").forEach((linea, i) => {
      const t = linea.trim();
      if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*")) return;
      if (/sql\.raw\(\s*["'`]/.test(linea)) {
        hallazgos.push({ regla: nombre, fichero: rel, linea: i + 1, mensaje: "sql.raw con un literal: el SQL se inyecta sin parámetros", detalle: t });
        return;
      }
      if (SQL_DE_UN_MOTOR.test(linea)) {
        hallazgos.push({ regla: nombre, fichero: rel, linea: i + 1, mensaje: "SQL de un solo motor (PRAGMA, datetime('now'), strftime o ILIKE): usa Kysely o la variante por motor", detalle: t });
        return;
      }
      // Los TEXTOS (comillas) y las PLANTILLAS de Kysely (acentos graves) se miran por separado: en una
      // plantilla el SQL es parametrizado (bien); en un texto es SQL quemado (mal).
      const plantillas = linea.match(/`[^`]*`/g) ?? [];
      const soloTextos = linea.replace(/`[^`]*`/g, "");
      if (SQL_EN_TEXTO.test(soloTextos)) {
        hallazgos.push({ regla: nombre, fichero: rel, linea: i + 1, mensaje: "SQL quemado en un texto: arma la consulta con Kysely", detalle: t });
        return;
      }
      for (const plantilla of plantillas) {
        if (TABLA_PEGADA.test(plantilla)) {
          hallazgos.push({ regla: nombre, fichero: rel, linea: i + 1, mensaje: "el nombre de una tabla pegado en el texto: usa sql.id/sql.table (se cita y cambia de caso)", detalle: t });
          break;
        }
      }
    });
  }
  return { hallazgos };
}
