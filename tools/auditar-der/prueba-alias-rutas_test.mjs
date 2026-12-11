import { assertEquals } from "@std/assert";
import { detectar } from "./detector-alias-rutas.mjs";
import { limpiar, pluginFalso } from "./ayuda-prueba.mjs";

Deno.test("alias-rutas: avisa de las rutas que repiten un prefijo literal", () => {
  const def = {
    name: "x",
    entities: {},
    irregularPaths: {
      avisos: { method: "GET", path: "campana/avisos" },
      contador: { method: "GET", path: "campana/avisos/contador" },
      resumen: { method: "GET", path: "campana/avisos/resumen" },
    },
  };
  const r = detectar({ raiz: "/tmp", cargados: [pluginFalso({ def })] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0].mensaje.includes("campana/avisos"), true);
});

Deno.test("alias-rutas: con alias no hay prefijos repetidos que avisar", () => {
  const def = {
    name: "x",
    entities: {},
    irregularPaths: {
      avisos: { method: "GET", path: "campana/avisos", alias: "avisos" },
      contador: { method: "GET", path: "@avisos/contador" },
      resumen: { method: "GET", path: "@avisos/resumen" },
    },
  };
  const r = detectar({ raiz: "/tmp", cargados: [pluginFalso({ def })] });
  assertEquals(r.hallazgos.length, 0);
});

Deno.test("alias-rutas: avisa de un alias declarado y sin usar", () => {
  const def = {
    name: "x",
    entities: {},
    irregularPaths: {
      avisos: { method: "GET", path: "campana/avisos", alias: "avisos" },
      contador: { method: "GET", path: "campana/contador" },
    },
  };
  const r = detectar({ raiz: "/tmp", cargados: [pluginFalso({ def })] });
  const alias = r.hallazgos.filter((h) => h.mensaje.includes("no lo usa ninguna otra ruta"));
  assertEquals(alias.length, 1);
  assertEquals(alias[0].detalle.includes("alias=avisos"), true);
});

/** Un plugin con las rutas compactadas con el token del espacio de nombres. */
function pluginConToken() {
  return pluginFalso({
    nombre: "x",
    def: {
      name: "x",
      singular: "cosa",
      plural: "cosas",
      entities: {},
      irregularPaths: {
        mios: { method: "GET", path: "@plural/mios" },
        puede: { method: "GET", path: "@plural/puede" },
      },
    },
  });
}

Deno.test("alias-rutas: avisa de un ejemplo (md) que muestra la ruta con el prefijo repetido", async () => {
  const dir = await Deno.makeTempDir();
  try {
    await Deno.writeTextFileSync(`${dir}/ejemplo.md`, "# Ejemplo\n\n| `GET cosas/mios` | lo que hace |\n");
    const r = detectar({ raiz: dir, cargados: [pluginConToken()] });
    const ejemplos = r.hallazgos.filter((h) => h.mensaje.includes("el ejemplo muestra"));
    assertEquals(ejemplos.length, 1);
    assertEquals(ejemplos[0].fichero, "ejemplo.md");
  } finally {
    await limpiar(dir);
  }
});

Deno.test("alias-rutas: un ejemplo con el token (o con la equivalencia) no se avisa", async () => {
  const dir = await Deno.makeTempDir();
  try {
    await Deno.writeTextFileSync(
      `${dir}/ejemplo.md`,
      "# Ejemplo\n\n| `GET @plural/mios` | lo que hace |\n\nEl token `@plural/mios` = `cosas/mios`.\n",
    );
    const r = detectar({ raiz: dir, cargados: [pluginConToken()] });
    const ejemplos = r.hallazgos.filter((h) => h.mensaje.includes("el ejemplo muestra"));
    assertEquals(ejemplos.length, 0);
  } finally {
    await limpiar(dir);
  }
});

Deno.test("alias-rutas: el id de una acción (`GET:/cosas/mios`) y el plural de una entidad no se avisan", async () => {
  const dir = await Deno.makeTempDir();
  try {
    await Deno.writeTextFileSync(
      `${dir}/ejemplo.md`,
      "# Ejemplo\n\nLa acción de la ruta es su id estable (`GET:/cosas/mios`).\n\nEl plural de la entidad (`cosas/roles`) no es una ruta.\n",
    );
    const r = detectar({ raiz: dir, cargados: [pluginConToken()] });
    const ejemplos = r.hallazgos.filter((h) => h.mensaje.includes("el ejemplo muestra"));
    assertEquals(ejemplos.length, 0);
  } finally {
    await limpiar(dir);
  }
});
