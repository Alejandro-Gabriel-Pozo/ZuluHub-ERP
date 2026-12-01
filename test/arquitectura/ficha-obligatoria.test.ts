import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { describirPagina, leerPaginasConArchivo, type Pagina } from "./alcanzabilidad-apoyo";
import {
  type EntradaDeLaRegla,
  evaluarFichaObligatoria,
  leerArchivosDeFichas,
} from "./ficha-obligatoria-apoyo";

/**
 * Regla «ficha obligatoria» (diseño y límites en `ficha-obligatoria-apoyo.ts`). Toda página de `apps/web` y `apps/plataforma` figura en los
 * `archivos` de una ficha, o está pendiente en `arquitectura/pantallas/paginas-sin-ficha.json` con vencimiento de 90 días como máximo y
 * cuenta que solo baja.
 * Previene: pantallas sin ficha, que ninguna regla mide (27/11/2026: 71 de 152 páginas sin ficha; lo que no tiene ficha no se controla).
 * Cada caso inyectado abajo rompe la regla: si se la debilita, esta prueba se pone roja.
 */

const RAIZ = join(import.meta.dirname, "../..");
/** La cuenta más alta de pendientes que se aceptó jamás (estado inicial del 30/11/2026). Subirla exige cambiar esta línea a propósito, a la vista del PR. */
const TOPE_MAXIMO = 72;
const HOY = "2026-11-30";

const hoyEnArgentina = (): string =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

const pagina = (archivo: string): Pagina => {
  const p = describirPagina(archivo);
  if (p === undefined) throw new Error(`no es una página: ${archivo}`);
  return p;
};
const conFicha = pagina("apps/web/app/s/app/(operacion)/caja/page.tsx");
const sinFicha = pagina("apps/web/app/s/app/(operacion)/ventas/page.tsx");
const pendiente = (cambios: Record<string, unknown> = {}) => ({
  ruta: sinFicha.id,
  vence: "2027-01-15",
  ...cambios,
});
const registro = (pendientes: unknown[], extra: Record<string, unknown> = {}) => ({
  motivo: "Sin ficha todavía.",
  pendientes,
  ...extra,
});

const SANO: EntradaDeLaRegla = {
  paginas: [conFicha, sinFicha],
  archivosDeFichas: new Set([conFicha.archivo]),
  registro: registro([pendiente()]),
  topeMaximo: 1,
  hoy: HOY,
};
const con = (cambios: Partial<EntradaDeLaRegla>): EntradaDeLaRegla => ({ ...SANO, ...cambios });

describe("ficha obligatoria: cada caso inyectado falla", () => {
  it("control: el mundo sano cumple", () => {
    expect(evaluarFichaObligatoria(SANO)).toEqual([]);
  });

  it("una página nueva sin ficha ni pendiente falla, con el texto exacto", () => {
    const nueva = pagina("apps/web/app/s/app/(operacion)/ventas/nueva/page.tsx");
    expect(evaluarFichaObligatoria(con({ paginas: [...SANO.paginas, nueva] }))).toEqual([
      "web:/s/app/ventas/nueva: página sin ficha; escribí su ficha en src/capacidades/pantallas/ficha-de-….ts (con la página en sus «archivos») o declarala pendiente con vence en paginas-sin-ficha.json",
    ]);
  });

  it("una pendiente que ya tiene ficha, o que no existe, se saca", () => {
    expect(
      evaluarFichaObligatoria(
        con({ registro: registro([pendiente(), pendiente({ ruta: conFicha.id })]), topeMaximo: 2 }),
      ),
    ).toEqual(["web:/s/app/caja: ya tiene ficha; sacala de las pendientes y bajá el tope"]);
    expect(
      evaluarFichaObligatoria(
        con({
          registro: registro([pendiente(), pendiente({ ruta: "web:/s/app/fantasma" })]),
          topeMaximo: 2,
        }),
      ),
    ).toEqual(["web:/s/app/fantasma: figura como pendiente pero esa página no existe; sacala"]);
  });

  it("una pendiente vencida, a más de 90 días o sin vencimiento falla; el borde pasa", () => {
    const f = (vence: unknown) =>
      evaluarFichaObligatoria(con({ registro: registro([pendiente({ vence })]) }));
    expect(f("2026-11-29")).toEqual([
      "web:/s/app/ventas: la deuda venció el 2026-11-29 (hoy es 2026-11-30)",
    ]);
    expect(f(HOY)).toEqual([]);
    expect(f("2027-02-28")).toEqual([]);
    expect(f("2027-03-01")).toEqual([
      "web:/s/app/ventas: vence el 2027-03-01, más de 90 días después de hoy (2026-11-30)",
    ]);
    expect(f(undefined)).toEqual(["web:/s/app/ventas: falta vence (AAAA-MM-DD)"]);
    expect(f("2027-02-30")).toEqual(["web:/s/app/ventas: falta vence (AAAA-MM-DD)"]);
  });

  it("una repetida, una clave de más, una fila sin ruta o que no es objeto fallan", () => {
    expect(
      evaluarFichaObligatoria(
        con({ registro: registro([pendiente(), pendiente()]), topeMaximo: 2 }),
      ),
    ).toEqual(["web:/s/app/ventas: está repetida en el registro"]);
    expect(evaluarFichaObligatoria(con({ registro: registro([pendiente({ extra: 1 })]) }))).toEqual(
      ["web:/s/app/ventas: clave desconocida «extra»"],
    );
    expect(
      evaluarFichaObligatoria(con({ registro: registro([pendiente({ ruta: undefined })]) })),
    ).toContain("pendiente #1: falta ruta");
    expect(
      evaluarFichaObligatoria(con({ registro: registro([3, pendiente()]), topeMaximo: 2 })),
    ).toEqual(["pendiente #1: tiene que ser un objeto { ruta, vence }"]);
  });

  it("un registro mal formado, sin motivo o con claves de más falla", () => {
    const texto = "paginas-sin-ficha.json: tiene que ser { motivo, pendientes: [{ ruta, vence }] }";
    for (const malo of [
      null,
      [],
      "x",
      {},
      { motivo: "x" },
      { pendientes: [] },
      registro([], { motivo: " " }),
    ]) {
      expect(evaluarFichaObligatoria(con({ registro: malo })), JSON.stringify(malo)).toEqual([
        texto,
      ]);
    }
    expect(
      evaluarFichaObligatoria(con({ registro: registro([pendiente()], { otra: 1 }) })),
    ).toEqual(["paginas-sin-ficha.json: clave desconocida «otra»"]);
  });

  it("la cuenta de pendientes no puede pasar del máximo histórico", () => {
    expect(evaluarFichaObligatoria(con({ topeMaximo: 0 }))).toEqual([
      "hay 1 pendientes y el máximo aceptado es 0; el total solo baja",
    ]);
  });
});

describe("ficha obligatoria: el repositorio real", () => {
  it("toda página tiene ficha o está pendiente, y las pendientes no suben", async () => {
    const paginas = leerPaginasConArchivo(RAIZ);
    const { archivos, fichas, problemas } = await leerArchivosDeFichas(RAIZ);
    expect(fichas).toBeGreaterThan(30);
    expect(problemas).toEqual([]);
    const registro: unknown = JSON.parse(
      readFileSync(join(RAIZ, "arquitectura/pantallas/paginas-sin-ficha.json"), "utf8"),
    );
    expect(
      evaluarFichaObligatoria({
        paginas,
        archivosDeFichas: archivos,
        registro,
        topeMaximo: TOPE_MAXIMO,
        hoy: hoyEnArgentina(),
      }),
    ).toEqual([]);
  }, 120000);
});
