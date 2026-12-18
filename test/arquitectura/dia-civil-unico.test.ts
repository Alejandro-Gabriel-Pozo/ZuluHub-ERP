import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { escrituraAMano, problemasDelDiaCivil } from "./dia-civil-unico-apoyo";

/**
 * Regla «el día civil y la zona de Argentina se escriben una vez» (CLAUDE.md, «Una regla, un lugar»; auditoría de invariantes del 18/12/2026). Había
 * 8 sitios que restaban a mano `3 * 60 * 60 * 1000` o armaban `T00:00:00-03:00` y 3 que redeclaraban la zona; si un día se tocara el corte o la zona,
 * quedaban copias que no cambian. Previene: un día de caja, de libro o de nombre de archivo que difiere del de las pantallas por una copia desfasada.
 * Lo existente que no se pudo mover (SQL que no puede importar la constante y un formateador de pantalla) es presupuesto exacto por archivo que solo baja.
 * Cada caso trae su violación inyectada.
 */
const PRESUPUESTO: Readonly<Record<string, number>> = {
  // `AT TIME ZONE '…'` dentro del texto de una consulta SQL: no puede importar la constante.
  "src/modulos/fiscal/persistencia/lectura-de-letras-del-emisor.ts": 1,
  "src/modulos/compras/persistencia/repositorio-de-conciliaciones.ts": 1,
  // Formateador de pantalla con la zona escrita (hallazgo aparte del 18/12/2026, fuera de la lista de P2).
  "apps/plataforma/logica/vista-de-planes.ts": 1,
};

const RAIZ = join(import.meta.dirname, "../..");
const archivosHoy: ReadonlyMap<string, string> = new Map(
  [...globSync("{src,apps}/**/*.{ts,tsx}", { cwd: RAIZ })]
    .map((ruta) => ruta.replaceAll("\\", "/"))
    .filter(
      (ruta) =>
        !/\.test\.tsx?$/.test(ruta) && !ruta.includes("node_modules") && !ruta.includes("/.next/"),
    )
    .map((ruta) => [ruta, readFileSync(join(RAIZ, ruta), "utf8")]),
);

describe("día civil y zona de Argentina: el repositorio real", () => {
  it("nadie escribe el desfase ni la zona a mano fuera de las dueñas y del presupuesto", () => {
    expect(problemasDelDiaCivil(archivosHoy, PRESUPUESTO)).toEqual([]);
  });
});

describe("día civil y zona de Argentina: el analizador (violación inyectada por caso)", () => {
  const cuenta = (texto: string) => escrituraAMano("src/modulos/x/a.ts", texto);

  it("restar tres horas a mano falla, con cualquiera de las tres formas", () => {
    expect(cuenta("const a = t - 3 * 60 * 60 * 1000;")).toBe(1);
    expect(cuenta("const a = t - 3 * 3600 * 1000;")).toBe(1);
    expect(cuenta("const a = t - 3 * 3_600_000;")).toBe(1);
  });
  it("armar `T00:00:00-03:00` falla, en texto y en plantilla", () => {
    expect(cuenta("const a = new Date(`${f}T00:00:00-03:00`);")).toBe(1);
    expect(cuenta('const a = "2026-01-01T00:00:00-03:00";')).toBe(1);
  });
  it("redeclarar la zona falla", () => {
    expect(cuenta('const ZONA = "America/Argentina/Buenos_Aires";')).toBe(1);
  });
  it("no es una escritura: un literal de regex que parsea, otro producto y un comentario", () => {
    expect(cuenta("const m = /^(\\d{4})T(\\d{2}):\\d{2}-03:00$/.exec(x);")).toBe(0);
    expect(cuenta("const a = 24 * 60 * 60 * 1000;")).toBe(0);
    expect(cuenta("// la zona es America/Argentina/Buenos_Aires (-03:00)\nconst a = 1;")).toBe(0);
  });
  it("las dueñas no cuentan", () => {
    const texto = 'export const ZONA_DE_ARGENTINA = "America/Argentina/Buenos_Aires";';
    expect(escrituraAMano("src/primitivas/tiempo/fecha-civil-hasta-hoy.ts", texto)).toBe(0);
  });
  it("un archivo que supera su presupuesto falla, y uno que lo deja de usar también (solo baja)", () => {
    const con = new Map([["src/a.ts", 'const z = "America/Argentina/Buenos_Aires";']]);
    expect(problemasDelDiaCivil(con, {})).toEqual([expect.stringContaining("src/a.ts: escribe")]);
    expect(problemasDelDiaCivil(con, { "src/a.ts": 1 })).toEqual([]);
    expect(
      problemasDelDiaCivil(new Map([["src/a.ts", "const a = 1;"]]), { "src/a.ts": 1 }),
    ).toEqual([expect.stringContaining("el presupuesto es 1 y hoy hay 0")]);
    expect(problemasDelDiaCivil(new Map(), { "src/a.ts": 1 })).toEqual([
      expect.stringContaining("ya no existe"),
    ]);
  });
});
