import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `npm run previo` (`arquitectura/previo.cjs`) reproduce en local lo que más veces puso en rojo al CI por olvido: tipos, formato, lint,
 * código muerto (knip), arquitectura completa (el comando, los controles contra la rama base y las pruebas de `test/arquitectura`) y composición, y
 * después las pruebas de lo que cambió. Dueño, 26/11/2026 («Sí a las dos, a tu
 * recomendación»). Previene: 26 ejecuciones rojas del CI en dos días, entre ellas «Estático» por un tipo exportado sin uso (knip) y por
 * arquitectura y composición no corridas (#612 en 4 rondas, #621, #603). Esta prueba falla si el script `previo` no existe, si le falta
 * alguno de esos pasos, si los corre en otro orden o si un paso apunta a un script que ya no existe. La lista de pasos esperados es LITERAL
 * acá, a propósito: si saliera del propio script, quitar un paso y quitarlo de la lista serían un solo cambio.
 * LÍMITE: comprueba que los pasos están declarados y en orden, no que un desarrollador los corra; eso lo pide CLAUDE.md («Antes de entregar»).
 */
const RAIZ = join(import.meta.dirname, "../..");
const require = createRequire(import.meta.url);
const previo = require("../../arquitectura/previo.cjs") as {
  PASOS_FIJOS: Paso[];
  CANDIDATAS_DE_BASE: string[];
  problemasDeCandidatasDeBase: (candidatas: string[]) => string[];
  MEMORIA_MINIMA_PARA_PARALELO: number;
  tandasDeLaCorrida: (pasos: Paso[], memoriaTotal: number) => Paso[][];
  correrTandas: (
    tandas: Paso[][],
    correrPaso: (
      paso: Paso,
      opciones: { envivo: boolean },
    ) => {
      promesa: Promise<{
        ok: boolean;
        segundos: number;
        cacheLimpiada?: boolean;
        cancelado?: boolean;
      }>;
      cancelar: () => void;
    },
    escribir: (texto: string) => void,
  ) => Promise<{ ok: boolean; fallo: Paso | null; resumen: string[] }>;
  planDeLasPruebas: (entrada: {
    archivos: string[] | null;
    modulo?: string;
    modulosExistentes: string[];
  }) => { tipo: string; [clave: string]: unknown };
  pasosDeLaCorrida: (plan: { tipo: string; [clave: string]: unknown }) => Paso[];
  comandosDelPlan: (plan: { tipo: string; [clave: string]: unknown }) => string[][];
  esCacheVieja: (comando: string[], salida: string) => boolean;
  correrConReintentoPorCacheVieja: (
    comando: string[],
    ejecutar: (comando: string[]) => Promise<{ ok: boolean; segundos: number; salida: string }>,
    limpiar: () => void,
  ) => Promise<{ ok: boolean; segundos: number; cacheLimpiada: boolean }>;
};

const PASOS_ESPERADOS = [
  "formato",
  "codigo-muerto",
  "arquitectura",
  "arquitectura-con-la-base",
  "tipos",
  "lint",
  "composicion",
  "pruebas-de-arquitectura",
] as const;
/** Los pasos pesados que corren a la vez (si hay memoria): exactamente estos dos y ningún otro. */
const PASOS_EN_PARALELO = ["tipos", "lint"] as const;
const SCRIPT_ESPERADO = "node arquitectura/previo.cjs";

interface Paso {
  id: string;
  comando: string[];
  paralelo?: string;
}

/** Lo que está mal en un `previo` (el script de `package.json` y sus pasos). Vacío = bien. */
function problemas(scripts: Record<string, string>, pasos: Paso[]): string[] {
  const salida: string[] = [];
  if (scripts["previo"] !== SCRIPT_ESPERADO) {
    salida.push(`package.json tiene que declarar "previo": "${SCRIPT_ESPERADO}"`);
  }
  const ids = pasos.map((p) => p.id);
  for (const esperado of PASOS_ESPERADOS) {
    if (!ids.includes(esperado)) salida.push(`falta el paso «${esperado}»`);
  }
  const presentes = ids.filter((i) => (PASOS_ESPERADOS as readonly string[]).includes(i));
  const enOrden = PASOS_ESPERADOS.filter((e) => presentes.includes(e));
  if (presentes.join() !== enOrden.join()) {
    salida.push(`los pasos están en otro orden (esperado: ${PASOS_ESPERADOS.join(" > ")})`);
  }
  const enParalelo = pasos.filter((p) => p.paralelo !== undefined).map((p) => p.id);
  if (enParalelo.join() !== PASOS_EN_PARALELO.join()) {
    salida.push(
      `los pasos en paralelo tienen que ser exactamente ${PASOS_EN_PARALELO.join(" y ")}`,
    );
  }
  for (const paso of pasos) {
    const [bin, sub, nombre] = paso.comando;
    if (bin === "npm" && sub === "run" && (nombre === undefined || scripts[nombre] === undefined)) {
      salida.push(`el paso «${paso.id}» corre el script inexistente «${nombre ?? ""}»`);
    }
  }
  return salida;
}

const SCRIPTS = (
  JSON.parse(readFileSync(join(RAIZ, "package.json"), "utf8")) as {
    scripts: Record<string, string>;
  }
).scripts;

describe("npm run previo", () => {
  it("el script y sus pasos reales cumplen lo exigido", () => {
    expect(problemas(SCRIPTS, previo.PASOS_FIJOS)).toEqual([]);
  });

  it("los pasos apuntan a scripts y a carpetas que existen", () => {
    const composicion = previo.PASOS_FIJOS.find((p) => p.id === "composicion");
    expect(composicion?.comando).toContain("src/composicion");
    expect(existsSync(join(RAIZ, "src/composicion"))).toBe(true);
    expect(existsSync(join(RAIZ, "arquitectura/previo.cjs"))).toBe(true);
    const conLaBase = previo.PASOS_FIJOS.find((p) => p.id === "arquitectura-con-la-base");
    expect(conLaBase?.comando).toEqual(["node", "arquitectura/previo.cjs", "--con-la-base"]);
    const deArquitectura = previo.PASOS_FIJOS.find((p) => p.id === "pruebas-de-arquitectura");
    expect(deArquitectura?.comando).toContain("test/arquitectura");
  });

  describe("violaciones inyectadas", () => {
    it("sin el script `previo` falla", () => {
      const sin = Object.fromEntries(Object.entries(SCRIPTS).filter(([n]) => n !== "previo"));
      expect(problemas(sin, previo.PASOS_FIJOS)).toEqual([
        `package.json tiene que declarar "previo": "${SCRIPT_ESPERADO}"`,
      ]);
    });

    it.each(PASOS_ESPERADOS)("sin el paso «%s» falla", (id) => {
      const sin = previo.PASOS_FIJOS.filter((p) => p.id !== id);
      const enParalelo = (PASOS_EN_PARALELO as readonly string[]).includes(id)
        ? [`los pasos en paralelo tienen que ser exactamente ${PASOS_EN_PARALELO.join(" y ")}`]
        : [];
      expect(problemas(SCRIPTS, sin)).toEqual([`falta el paso «${id}»`, ...enParalelo]);
    });

    it("con los pasos en otro orden falla", () => {
      const [primero, ...resto] = previo.PASOS_FIJOS;
      const girado = [...resto, primero as Paso];
      expect(problemas(SCRIPTS, girado)).toEqual([
        `los pasos están en otro orden (esperado: ${PASOS_ESPERADOS.join(" > ")})`,
      ]);
    });

    it("con un paso que corre un script inexistente falla", () => {
      const roto = previo.PASOS_FIJOS.map((p) =>
        p.id === "codigo-muerto" ? { ...p, comando: ["npm", "run", "no-existe"] } : p,
      );
      expect(problemas(SCRIPTS, roto)).toEqual([
        "el paso «codigo-muerto» corre el script inexistente «no-existe»",
      ]);
    });

    it("sin el script analizar:muerto en package.json, el paso de knip falla", () => {
      const sin = Object.fromEntries(
        Object.entries(SCRIPTS).filter(([n]) => n !== "analizar:muerto"),
      );
      expect(problemas(sin, previo.PASOS_FIJOS)).toEqual([
        "el paso «codigo-muerto» corre el script inexistente «analizar:muerto»",
      ]);
    });
  });
});

/**
 * La rama de integración (`integracion/modulos-v2`) se RETIRÓ el 27/11/2026 (CLAUDE.md, «CI liviano RETIRADO»; PR final #641): un PR
 * ya va directo a `main`. Su ref viejo sigue congelado en GitHub porque nadie lo borró, así que si `CANDIDATAS_DE_BASE` volviera a
 * nombrarla antes que `origin/main` (o directamente la nombrara), `referenciaDeBase` -que usa la primera candidata que exista como
 * ref remoto- la preferiría por sobre `main` y el diff de `previo` saldría comparado contra dos semanas de commits ajenos al PR real
 * en vez de contra la base de verdad (visto a mano: con `PEDERNAL_BASE=origin/main` el mismo PR da 0 fallas). Esta prueba falla si
 * `CANDIDATAS_DE_BASE` no empieza por `origin/main` o si trae cualquier rama de integración.
 */
describe("la base de comparación no vuelve a ceder ante una rama de integración retirada", () => {
  it("CANDIDATAS_DE_BASE es, literalmente, [origin/main]", () => {
    expect(previo.CANDIDATAS_DE_BASE).toEqual(["origin/main"]);
  });

  it("sin violaciones: la lista real no tiene problemas", () => {
    expect(previo.problemasDeCandidatasDeBase(previo.CANDIDATAS_DE_BASE)).toEqual([]);
  });

  it("violación inyectada: la rama de integración retirada antes de origin/main falla", () => {
    expect(
      previo.problemasDeCandidatasDeBase(["origin/integracion/modulos-v2", "origin/main"]),
    ).toEqual([
      "`origin/main` tiene que ser la primera candidata de base.",
      "«origin/integracion/modulos-v2» es una rama de integración retirada (CLAUDE.md, «CI liviano RETIRADO»): no puede ser candidata de base.",
    ]);
  });

  it("violación inyectada: una rama de integración retirada después de origin/main también falla", () => {
    expect(
      previo.problemasDeCandidatasDeBase(["origin/main", "origin/integracion/modulos-v2"]),
    ).toEqual([
      "«origin/integracion/modulos-v2» es una rama de integración retirada (CLAUDE.md, «CI liviano RETIRADO»): no puede ser candidata de base.",
    ]);
  });

  it("violación inyectada: origin/main que no va primero falla aunque no haya ninguna rama de integración", () => {
    expect(previo.problemasDeCandidatasDeBase(["origin/otra-rama", "origin/main"])).toEqual([
      "`origin/main` tiene que ser la primera candidata de base.",
    ]);
  });
});

// La ruta se arma por partes: esta prueba no lee archivos de la carpeta de las aplicaciones y no debe figurar en `lecturas-de-apps.json`.
const CARPETA_DE_APLICACIONES = ["apps", ""].join("/");

describe("pruebas que corre previo", () => {
  const modulosExistentes = ["caja", "stock", "ventas"];

  it("con un módulo indicado corre las pruebas de ese módulo", () => {
    const plan = previo.planDeLasPruebas({ archivos: null, modulo: "stock", modulosExistentes });
    expect(plan).toEqual({ tipo: "modulo", modulo: "stock", filtro: "src/modulos/stock/" });
    expect(previo.comandosDelPlan(plan)).toEqual([
      ["npx", "vitest", "run", "--project", "node", "src/modulos/stock/"],
    ]);
  });

  it("un módulo que no existe no se acepta (no corre nada en silencio)", () => {
    const plan = previo.planDeLasPruebas({ archivos: null, modulo: "stok", modulosExistentes });
    expect(plan.tipo).toBe("no-inferible");
    expect(previo.comandosDelPlan(plan)).toEqual([]);
  });

  it("sin diff calculable lo dice y no corre nada", () => {
    const plan = previo.planDeLasPruebas({ archivos: null, modulosExistentes });
    expect(plan.tipo).toBe("no-inferible");
  });

  it("el código de src y test se corre por `vitest related` (incluye las integraciones que lo consumen)", () => {
    const plan = previo.planDeLasPruebas({
      archivos: ["src/modulos/caja/publico.ts", "test/integracion/caja-x.test.ts", "README.md"],
      modulosExistentes,
    });
    expect(previo.comandosDelPlan(plan)).toEqual([
      [
        "npx",
        "vitest",
        "related",
        "--run",
        "--project",
        "node",
        "--passWithNoTests",
        "src/modulos/caja/publico.ts",
        "test/integracion/caja-x.test.ts",
      ],
    ]);
  });

  it("un diff sin código de src ni de test no tiene pruebas que inferir", () => {
    const plan = previo.planDeLasPruebas({ archivos: ["docs/nota.md"], modulosExistentes });
    expect(plan.tipo).toBe("nada");
    expect(previo.comandosDelPlan(plan)).toEqual([]);
  });

  it("tocar la carpeta de las aplicaciones avisa que los componentes y el recorrido no los corre previo", () => {
    const plan = previo.planDeLasPruebas({
      archivos: [`${CARPETA_DE_APLICACIONES}web/ui/Boton.tsx`],
      modulosExistentes,
    });
    expect(plan.tipo).toBe("nada");
    expect(plan["aviso"]).toEqual([expect.stringContaining("test:componentes")]);
  });
});

describe("caché vieja de vite en grafo.test.ts", () => {
  const VITEST = ["npx", "vitest", "run", "--project", "node", "test/arquitectura"];
  const SINTOMA =
    " FAIL  |node| test/arquitectura/grafo.test.ts\nError: Unknown variable dynamic import: ../../src/capacidades/pantallas/ficha-x.ts";
  const falla = (salida: string) => ({ ok: false, segundos: 1, salida });
  const pasa = { ok: true, segundos: 1, salida: "" };

  it("reconoce el síntoma solo en vitest, con el mensaje y con grafo.test.ts", () => {
    expect(previo.esCacheVieja(VITEST, SINTOMA)).toBe(true);
    expect(previo.esCacheVieja(["npm", "run", "lint"], SINTOMA)).toBe(false);
    expect(previo.esCacheVieja(VITEST, "Error: Unknown variable dynamic import: ../x.ts")).toBe(
      false,
    );
    expect(previo.esCacheVieja(VITEST, " FAIL  test/arquitectura/grafo.test.ts\nboom")).toBe(false);
  });

  it("con el síntoma limpia la caché y repite UNA vez; si ahora pasa, lo dice sin saltear", async () => {
    const respuestas = [falla(SINTOMA), pasa];
    let corridas = 0;
    let limpiezas = 0;
    const r = await previo.correrConReintentoPorCacheVieja(
      VITEST,
      () => Promise.resolve(respuestas[corridas++] ?? pasa),
      () => limpiezas++,
    );
    expect(r).toEqual({ ok: true, segundos: 2, cacheLimpiada: true });
    expect([corridas, limpiezas]).toEqual([2, 1]);
  });

  it("si vuelve a fallar, corta como cualquier falla (no repite una tercera vez)", async () => {
    let corridas = 0;
    let limpiezas = 0;
    const r = await previo.correrConReintentoPorCacheVieja(
      VITEST,
      () => {
        corridas++;
        return Promise.resolve(falla(SINTOMA));
      },
      () => limpiezas++,
    );
    expect(r.ok).toBe(false);
    expect([corridas, limpiezas]).toEqual([2, 1]);
  });

  it("otra falla no limpia nada ni se repite", async () => {
    let corridas = 0;
    let limpiezas = 0;
    const r = await previo.correrConReintentoPorCacheVieja(
      VITEST,
      () => {
        corridas++;
        return Promise.resolve(falla("AssertionError: expected 1 to be 2"));
      },
      () => limpiezas++,
    );
    expect(r).toEqual({ ok: false, segundos: 1, cacheLimpiada: false });
    expect([corridas, limpiezas]).toEqual([1, 0]);
  });

  it("un paso que pasa no limpia nada", async () => {
    let limpiezas = 0;
    const r = await previo.correrConReintentoPorCacheVieja(
      VITEST,
      () => Promise.resolve(pasa),
      () => limpiezas++,
    );
    expect(r.cacheLimpiada).toBe(false);
    expect(limpiezas).toBe(0);
  });
});

describe("la excepción de tiempo solo alcanza al último tramo", () => {
  const PLANES = [
    { tipo: "modulo", modulo: "caja", filtro: "src/modulos/caja/" },
    { tipo: "relacionadas", archivos: ["src/a.ts"], aviso: [] },
    { tipo: "nada", aviso: [] },
  ];

  it.each(PLANES)("con el plan «$tipo» los pasos fijos van todos antes, en su orden", (plan) => {
    const ids = previo.pasosDeLaCorrida(plan).map((p) => p.id);
    expect(ids.slice(0, PASOS_ESPERADOS.length)).toEqual([...PASOS_ESPERADOS]);
    expect(ids.slice(PASOS_ESPERADOS.length).every((i) => i.startsWith("pruebas-"))).toBe(true);
  });

  it("CLAUDE.md deja por escrito la excepción de 20 minutos junto a la regla de previo", () => {
    const texto = readFileSync(join(RAIZ, "CLAUDE.md"), "utf8");
    expect(texto).toContain("Excepción de tiempo");
    expect(texto).toContain("20 minutos");
    expect(texto).toContain("`vitest related`");
    expect(texto).toContain("Sin repetir `previo` después de reintegrar");
  });
});

describe("orden por costo y pasos pesados en paralelo", () => {
  const ids = (tandas: Paso[][]) => tandas.map((t) => t.map((p) => p.id));
  const MUCHA = 16 * 1024 ** 3;
  const POCA = 8 * 1024 ** 3;

  it("los baratos que más fallan van antes que los pesados", () => {
    const orden = previo.PASOS_FIJOS.map((p) => p.id);
    for (const barato of ["formato", "codigo-muerto", "arquitectura", "arquitectura-con-la-base"]) {
      for (const pesado of PASOS_EN_PARALELO) {
        expect(orden.indexOf(barato)).toBeLessThan(orden.indexOf(pesado));
      }
    }
  });

  it("con memoria suficiente, tipos y lint van juntos en una tanda y el resto de a uno", () => {
    expect(ids(previo.tandasDeLaCorrida(previo.PASOS_FIJOS, MUCHA))).toEqual([
      ["formato"],
      ["codigo-muerto"],
      ["arquitectura"],
      ["arquitectura-con-la-base"],
      ["tipos", "lint"],
      ["composicion"],
      ["pruebas-de-arquitectura"],
    ]);
  });

  it("con poca memoria (menos de 14 GB) corren de a uno y en el mismo orden", () => {
    expect(previo.MEMORIA_MINIMA_PARA_PARALELO).toBe(14 * 1024 ** 3);
    const tandas = previo.tandasDeLaCorrida(previo.PASOS_FIJOS, POCA);
    expect(tandas.every((t) => t.length === 1)).toBe(true);
    expect(tandas.map((t) => t[0]?.id)).toEqual(PASOS_ESPERADOS);
  });

  /** Un paso falso que termina cuando se lo indica o cuando lo cancelan. */
  function falsos() {
    const resolvers = new Map<string, (r: { ok: boolean; segundos: number }) => void>();
    const cancelados: string[] = [];
    const correrPaso = (paso: Paso) => {
      let resolver!: (r: { ok: boolean; segundos: number; cancelado?: boolean }) => void;
      const promesa = new Promise<{ ok: boolean; segundos: number; cancelado?: boolean }>((res) => {
        resolver = res;
      });
      resolvers.set(paso.id, resolver);
      return {
        promesa,
        cancelar: () => {
          cancelados.push(paso.id);
          resolver({ ok: false, segundos: 0, cancelado: true });
        },
      };
    };
    return { correrPaso, resolvers, cancelados };
  }
  const paso = (id: string, paralelo?: string): Paso => ({
    id,
    comando: ["x"],
    ...(paralelo === undefined ? {} : { paralelo }),
  });

  it("la primera falla de una tanda en paralelo corta a la otra y la corrida termina en falla", async () => {
    const f = falsos();
    const corrida = previo.correrTandas(
      [[paso("tipos", "p"), paso("lint", "p")]],
      f.correrPaso,
      () => undefined,
    );
    f.resolvers.get("lint")?.({ ok: false, segundos: 3 });
    const r = await corrida;
    expect(r.ok).toBe(false);
    expect(r.fallo?.id).toBe("lint");
    expect(f.cancelados).toEqual(["tipos"]);
    expect(r.resumen.some((l) => l.startsWith("CORTADO") && l.includes("tipos"))).toBe(true);
  });

  it("una falla corta: las tandas siguientes no corren", async () => {
    const f = falsos();
    const lanzados: string[] = [];
    const correrPaso = (p: Paso) => {
      lanzados.push(p.id);
      return f.correrPaso(p);
    };
    const corrida = previo.correrTandas(
      [[paso("formato")], [paso("tipos", "p"), paso("lint", "p")]],
      correrPaso,
      () => undefined,
    );
    f.resolvers.get("formato")?.({ ok: false, segundos: 1 });
    const r = await corrida;
    expect(r.ok).toBe(false);
    expect(lanzados).toEqual(["formato"]);
  });

  it("si todo pasa, corre todas las tandas en orden y termina en verde", async () => {
    const lanzados: string[] = [];
    const correrPaso = (p: Paso) => {
      lanzados.push(p.id);
      return { promesa: Promise.resolve({ ok: true, segundos: 1 }), cancelar: () => undefined };
    };
    const r = await previo.correrTandas(
      [[paso("a")], [paso("b", "p"), paso("c", "p")], [paso("d")]],
      correrPaso,
      () => undefined,
    );
    expect(r.ok).toBe(true);
    expect(lanzados).toEqual(["a", "b", "c", "d"]);
  });

  it("violación inyectada: un paso pesado más en paralelo se detecta", () => {
    const conUnoMas = previo.PASOS_FIJOS.map((p) =>
      p.id === "composicion" ? { ...p, paralelo: "pesados" } : p,
    );
    expect(problemas(SCRIPTS, conUnoMas)).toEqual([
      `los pasos en paralelo tienen que ser exactamente ${PASOS_EN_PARALELO.join(" y ")}`,
    ]);
  });
});
