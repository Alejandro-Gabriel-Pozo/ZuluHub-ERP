import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  direccionesDeEnlaces,
  leerCodigoDeEnlaces,
  leerPaginasConArchivo,
  tieneAcceso,
} from "./alcanzabilidad-apoyo";
import {
  areaDe,
  constantesExportadas,
  type EntradaDeLaRegla,
  evaluarRegistroDeFunciones,
  leerFunciones,
  leerPaginas,
  rutaDePagina,
  sumarDias,
} from "./funciones-con-pantalla-apoyo";

/**
 * Regla «registro de funciones» (diseño y límites en `funciones-con-pantalla-apoyo.ts`). Todo caso de uso o consulta declarado figura en
 * `arquitectura/pantallas/funciones.json` como CON_PANTALLA (ruta de una página que existe) o SOLO_SERVIDOR (motivo, tramo y vencimiento
 * de 90 días como máximo); lo ya existente sin pantalla es deuda con cuenta por área que solo baja
 * (`arquitectura/deuda/funciones-sin-pantalla.json`).
 * Previene: servidor «hecho» sin que nadie sepa que falta la pantalla (caso real, 27/11/2026: 95 funciones sin pantalla ni declaración, el
 * portal entero sin cablear y el modelo Libro sin campo en la carta). Cada caso inyectado abajo rompe la regla: si se la debilita, esta
 * prueba se pone roja.
 */

const RAIZ = join(import.meta.dirname, "../..");
/** La suma más alta que se aceptó jamás para la deuda (estado inicial del 30/11/2026). Subirla exige cambiar esta línea a propósito, a la vista del PR. */
const TOPE_MAXIMO = 111;

const leerJson = (ruta: string): unknown => JSON.parse(readFileSync(join(RAIZ, ruta), "utf8"));
/** La fecha de hoy en Argentina (UTC-3), formato AAAA-MM-DD. */
const hoyEnArgentina = (): string =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

const HOY = "2026-11-30";
const solo = (cambios: Record<string, unknown> = {}) => ({
  estado: "SOLO_SERVIDOR",
  motivo: "Sin pantalla todavía.",
  tramo: "Tramo 3 de ventas",
  vence: "2027-01-15",
  ...cambios,
});
const con = (ruta = "web:/s/app/caja") => ({ estado: "CON_PANTALLA", ruta });

/** Un mundo sano: tres funciones, una con pantalla, una solo de servidor nueva y una legada. */
const SANO: EntradaDeLaRegla = {
  funciones: ["caja.abrir", "caja.cerrar", "ventas.cobrar"],
  noAnalizables: [],
  paginas: new Set(["web:/s/app/caja", "plataforma:/empresas", "web:/s/app/escondida"]),
  inalcanzables: new Set(["web:/s/app/escondida"]),
  registro: {
    funciones: {
      "caja.abrir": con(),
      "caja.cerrar": solo(),
      "ventas.cobrar": solo({ legada: true }),
    },
  },
  presupuesto: { ventas: { legadas: 1 } },
  topeMaximo: 1,
  hoy: HOY,
};
const cambiar = (cambios: Partial<EntradaDeLaRegla>): EntradaDeLaRegla => ({ ...SANO, ...cambios });
const conFunciones = (funciones: Record<string, unknown>): EntradaDeLaRegla =>
  cambiar({ registro: { funciones } });
const base = (extra: Record<string, unknown>) => ({
  "caja.abrir": con(),
  "caja.cerrar": solo(),
  "ventas.cobrar": solo({ legada: true }),
  ...extra,
});

describe("registro de funciones: cada caso inyectado falla", () => {
  it("control: el mundo sano cumple", () => {
    expect(evaluarRegistroDeFunciones(SANO)).toEqual([]);
  });

  it("un caso de uso o una consulta nuevos sin declarar fallan, con el texto exacto", () => {
    expect(
      evaluarRegistroDeFunciones(cambiar({ funciones: [...SANO.funciones, "caja.nueva"] })),
    ).toEqual([
      "caja.nueva: caso de uso o consulta sin declarar; agregalo a arquitectura/pantallas/funciones.json como CON_PANTALLA (ruta) o SOLO_SERVIDOR (motivo, tramo, vence)",
    ]);
  });

  it("una declaración de algo que ya no existe falla", () => {
    expect(evaluarRegistroDeFunciones(conFunciones(base({ "caja.fantasma": con() })))).toEqual([
      "caja.fantasma: está declarada pero no existe ningún caso de uso o consulta con ese id; sacala",
    ]);
  });

  it("CON_PANTALLA con una ruta inexistente, vacía o de otra app falla", () => {
    expect(
      evaluarRegistroDeFunciones(conFunciones(base({ "caja.abrir": con("web:/s/app/no-existe") }))),
    ).toEqual(["caja.abrir: la ruta «web:/s/app/no-existe» no es una página que exista"]);
    expect(
      evaluarRegistroDeFunciones(
        conFunciones(base({ "caja.abrir": con("plataforma:/s/app/caja") })),
      ),
    ).toEqual(["caja.abrir: la ruta «plataforma:/s/app/caja» no es una página que exista"]);
    expect(
      evaluarRegistroDeFunciones(conFunciones(base({ "caja.abrir": { estado: "CON_PANTALLA" } }))),
    ).toEqual(["caja.abrir: CON_PANTALLA sin ruta"]);
    expect(evaluarRegistroDeFunciones(conFunciones(base({ "caja.abrir": con("  ") })))).toEqual([
      "caja.abrir: CON_PANTALLA sin ruta",
    ]);
  });

  it("CON_PANTALLA hacia una página que nadie alcanza (sin menú ni enlace) falla", () => {
    expect(
      evaluarRegistroDeFunciones(conFunciones(base({ "caja.abrir": con("web:/s/app/escondida") }))),
    ).toEqual([
      "caja.abrir: la ruta «web:/s/app/escondida» existe pero nadie llega a ella (sin menú ni enlace)",
    ]);
  });

  it("SOLO_SERVIDOR sin motivo, sin tramo o sin vencimiento válido falla", () => {
    const f = (cambios: Record<string, unknown>) =>
      evaluarRegistroDeFunciones(conFunciones(base({ "caja.cerrar": solo(cambios) })));
    expect(f({ motivo: "" })).toEqual(["caja.cerrar: SOLO_SERVIDOR sin motivo"]);
    expect(f({ tramo: "  " })).toEqual(["caja.cerrar: SOLO_SERVIDOR sin tramo previsto"]);
    expect(f({ vence: undefined })).toEqual(["caja.cerrar: SOLO_SERVIDOR sin vence (AAAA-MM-DD)"]);
    expect(f({ vence: "2027-02-30" })).toEqual([
      "caja.cerrar: SOLO_SERVIDOR sin vence (AAAA-MM-DD)",
    ]);
    expect(f({ vence: "mañana" })).toEqual(["caja.cerrar: SOLO_SERVIDOR sin vence (AAAA-MM-DD)"]);
  });

  it("SOLO_SERVIDOR vencido, o con vencimiento a más de 90 días, falla; el borde pasa", () => {
    const f = (vence: string) =>
      evaluarRegistroDeFunciones(conFunciones(base({ "caja.cerrar": solo({ vence }) })));
    expect(f("2026-11-29")).toEqual([
      "caja.cerrar: la declaración venció el 2026-11-29 (hoy es 2026-11-30)",
    ]);
    expect(f(HOY)).toEqual([]);
    expect(f(sumarDias(HOY, 90))).toEqual([]);
    expect(f(sumarDias(HOY, 91))).toEqual([
      `caja.cerrar: vence el ${sumarDias(HOY, 91)}, más de 90 días después de hoy (2026-11-30)`,
    ]);
  });

  it("un estado desconocido, una fila que no es objeto y las claves de más fallan", () => {
    expect(
      evaluarRegistroDeFunciones(conFunciones(base({ "caja.abrir": { estado: "TAL_VEZ" } }))),
    ).toEqual(["caja.abrir: estado «TAL_VEZ»; es CON_PANTALLA o SOLO_SERVIDOR"]);
    expect(evaluarRegistroDeFunciones(conFunciones(base({ "caja.abrir": 3 })))).toEqual([
      "caja.abrir: tiene que ser un objeto con «estado»",
    ]);
    expect(
      evaluarRegistroDeFunciones(conFunciones(base({ "caja.abrir": { ...con(), motivo: "x" } }))),
    ).toEqual(["caja.abrir: clave desconocida «motivo» en CON_PANTALLA"]);
    expect(
      evaluarRegistroDeFunciones(conFunciones(base({ "caja.cerrar": solo({ ruta: "x" }) }))),
    ).toEqual(["caja.cerrar: clave desconocida «ruta» en SOLO_SERVIDOR"]);
    expect(
      evaluarRegistroDeFunciones(conFunciones(base({ "caja.cerrar": solo({ legada: false }) }))),
    ).toEqual(["caja.cerrar: «legada» es true o no está"]);
  });

  it("un registro mal formado o con claves de más falla", () => {
    const texto = "funciones.json: tiene que ser { funciones: { <área>.<nombre>: {...} } }";
    for (const malo of [null, [], "x", {}, { funciones: [] }]) {
      expect(evaluarRegistroDeFunciones(cambiar({ registro: malo })), JSON.stringify(malo)).toEqual(
        [texto],
      );
    }
    expect(
      evaluarRegistroDeFunciones(cambiar({ registro: { ...(SANO.registro as object), otra: 1 } })),
    ).toEqual(["funciones.json: clave desconocida «otra»"]);
  });

  it("lo que el análisis no pudo resolver falla", () => {
    expect(evaluarRegistroDeFunciones(cambiar({ noAnalizables: ["x.ts: raro"] }))).toEqual([
      "no analizable: x.ts: raro",
    ]);
  });
});

describe("registro de funciones: el presupuesto de lo existente sin pantalla solo baja", () => {
  it("una legada nueva en un área sin presupuesto falla (no entra deuda nueva)", () => {
    expect(
      evaluarRegistroDeFunciones(
        cambiar({
          registro: { funciones: base({ "caja.cerrar": solo({ legada: true }) }) },
          presupuesto: { ventas: { legadas: 1 } },
        }),
      ),
    ).toEqual([
      "funciones-sin-pantalla.json: «caja» tiene 1 legadas y no figura; el presupuesto no admite entradas nuevas",
    ]);
  });

  it("la cuenta es exacta: ni de más ni de menos", () => {
    expect(
      evaluarRegistroDeFunciones(
        cambiar({ presupuesto: { ventas: { legadas: 2 } }, topeMaximo: 2 }),
      ),
    ).toEqual([
      "funciones-sin-pantalla.json: «ventas» dice 2 y hay 1 legadas; el presupuesto es exacto y solo baja",
    ]);
    expect(
      evaluarRegistroDeFunciones(
        cambiar({
          registro: { funciones: base({ "caja.cerrar": solo({ legada: true }) }) },
          presupuesto: { ventas: { legadas: 1 }, caja: { legadas: 0 } },
        }),
      ),
    ).toEqual(["funciones-sin-pantalla.json: «caja» tiene que ser { legadas: entero desde 1 }"]);
  });

  it("la suma no puede pasar del máximo histórico", () => {
    expect(evaluarRegistroDeFunciones(cambiar({ topeMaximo: 0 }))).toEqual([
      "funciones-sin-pantalla.json: la suma (1) sube por encima de 0; solo baja",
    ]);
  });

  it("un presupuesto mal formado falla", () => {
    expect(evaluarRegistroDeFunciones(cambiar({ presupuesto: [] }))).toEqual([
      "funciones-sin-pantalla.json: tiene que ser { <área>: { legadas: entero } }",
    ]);
    for (const malo of [3, { legadas: 1, otra: 1 }, { legadas: 1.5 }, { legadas: "1" }]) {
      expect(
        evaluarRegistroDeFunciones(cambiar({ presupuesto: { ventas: malo } })),
        JSON.stringify(malo),
      ).toContain(
        "funciones-sin-pantalla.json: «ventas» tiene que ser { legadas: entero desde 1 }",
      );
    }
  });
});

describe("registro de funciones: la lectura del código", () => {
  it("el área sale del módulo o de la carpeta", () => {
    expect(areaDe("src/modulos/ventas/casos-de-uso/declaraciones.ts")).toBe("ventas");
    expect(areaDe("src/plataforma/casos-de-uso/altas.ts")).toBe("plataforma");
    expect(areaDe("src/composicion/cobro-a-cuenta.ts")).toBe("composicion");
    expect(areaDe("src/consultas-de-grupo/declaraciones.ts")).toBe("grupo");
    expect(areaDe("src/otra/declaraciones.ts")).toBeUndefined();
  });

  it("solo cuentan las constantes DECLARACIONES… exportadas", () => {
    const codigo = [
      "export const DECLARACIONES = {};",
      "export const DECLARACIONES_DE_CONSULTAS = {};",
      "const DECLARACIONES_PRIVADAS = {};",
      "export const OTRA = {};",
    ].join("\n");
    expect(constantesExportadas("x.ts", codigo)).toEqual([
      "DECLARACIONES",
      "DECLARACIONES_DE_CONSULTAS",
    ]);
  });

  it("la ruta de una página sale del árbol app/, sin grupos de rutas", () => {
    expect(rutaDePagina("apps/web/app/s/app/(operacion)/caja/page.tsx")).toBe("web:/s/app/caja");
    expect(rutaDePagina("apps/plataforma/app/page.tsx")).toBe("plataforma:/");
    expect(rutaDePagina("apps/plataforma/app/planes/[id]/page.tsx")).toBe(
      "plataforma:/planes/[id]",
    );
    expect(rutaDePagina("apps/web/app/s/app/caja/layout.tsx")).toBeUndefined();
    expect(rutaDePagina("apps/web/ui/page.tsx")).toBeUndefined();
  });
});

describe("registro de funciones: el repositorio real", () => {
  it("toda función declarada figura en el registro, con una ruta que existe o con vencimiento vigente, y la deuda no sube", async () => {
    const { funciones, noAnalizables } = await leerFunciones(RAIZ);
    const detalladas = leerPaginasConArchivo(RAIZ);
    const enlaces = direccionesDeEnlaces(leerCodigoDeEnlaces(RAIZ));
    // Entradas desde afuera y huérfanas declaradas (deuda con vencimiento en `alcanzabilidad.json`) no cuentan como inalcanzables.
    const declaradas = leerJson("arquitectura/pantallas/alcanzabilidad.json") as {
      entradas: { ruta: string }[];
      huerfanas: { ruta: string }[];
    };
    const entradas = new Set([...declaradas.entradas, ...declaradas.huerfanas].map((e) => e.ruta));
    const inalcanzables = new Set(
      detalladas.filter((p) => !entradas.has(p.id) && !tieneAcceso(p, enlaces)).map((p) => p.id),
    );
    expect(funciones.length).toBeGreaterThan(300);
    const problemas = evaluarRegistroDeFunciones({
      funciones,
      noAnalizables,
      paginas: leerPaginas(RAIZ),
      inalcanzables,
      registro: leerJson("arquitectura/pantallas/funciones.json"),
      presupuesto: leerJson("arquitectura/deuda/funciones-sin-pantalla.json"),
      topeMaximo: TOPE_MAXIMO,
      hoy: hoyEnArgentina(),
    });
    expect(problemas).toEqual([]);
  }, 120000);
});
