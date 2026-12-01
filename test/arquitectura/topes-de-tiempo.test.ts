import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TOPE_DE_PRUEBAS_LARGAS_MS, topeDeLaPrueba } from "../integracion/topes";

/**
 * Una prueba que recorre archivos no puede quedar con el tope por defecto de vitest (5 s): con los runners saturados `menu-por-areas > ningún archivo de apps/web la nombra` tardó 5.054 y
 * 5.307 ms y bloqueó merges (01/12/2026). El tope vive en `test/integracion/topes.ts`; esto lo comprueba sobre las pruebas reales y con violaciones inyectadas.
 */
const RAIZ = join(import.meta.dirname, "../..");

describe("topes de tiempo de las pruebas que recorren archivos", () => {
  it("todo `test/arquitectura/` e `test/integracion/` tiene el tope largo, lea lo que lea", () => {
    expect(topeDeLaPrueba("/r/test/arquitectura/x.test.ts", "expect(1).toBe(1)")).toBe(
      TOPE_DE_PRUEBAS_LARGAS_MS,
    );
    expect(topeDeLaPrueba("/r/test/integracion/x.test.ts", "")).toBe(TOPE_DE_PRUEBAS_LARGAS_MS);
  });

  it.each(["globSync(", "readdirSync(", "execFileSync(", "spawnSync(", "readdir(", "depcruise"])(
    "VIOLACIÓN INYECTADA: una prueba fuera de esas carpetas que usa %s también lo tiene",
    (uso) => {
      expect(topeDeLaPrueba("/r/src/x/y.test.ts", `const a = ${uso}"."); `)).toBe(
        TOPE_DE_PRUEBAS_LARGAS_MS,
      );
    },
  );

  it("el tope llega de verdad a las pruebas de esta carpeta (lo aplica el archivo de arranque)", ({
    task,
  }) => {
    expect(task.timeout).toBe(TOPE_DE_PRUEBAS_LARGAS_MS);
  });

  it("una prueba unitaria que no recorre nada conserva el tope corto de vitest", () => {
    expect(topeDeLaPrueba("/r/src/x/y.test.ts", "expect(suma(1, 2)).toBe(3)")).toBeUndefined();
  });

  it("ninguna prueba real que recorre archivos queda con el tope por defecto", () => {
    const pruebas = [
      ...globSync("src/**/*.test.ts", { cwd: RAIZ }),
      ...globSync("test/**/*.test.ts", { cwd: RAIZ }),
    ];
    const sinTope = pruebas.filter((prueba) => {
      const ruta = `/${prueba}`;
      const texto = readFileSync(join(RAIZ, prueba), "utf8");
      const recorre =
        /\b(?:globSync|readdirSync|readdir|opendirSync|execFileSync|execSync|spawnSync|depcruise)\b/.test(
          texto,
        );
      return recorre && topeDeLaPrueba(ruta, texto) === undefined;
    });
    expect(sinTope).toEqual([]);
  });
});
