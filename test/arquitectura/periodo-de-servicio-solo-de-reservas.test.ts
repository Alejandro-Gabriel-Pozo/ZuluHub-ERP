import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * El período de servicio y el encuadre de un renglón (0165; brief PR-FIS servicios con período, §3.1) los fija SOLO quien reserva, por el contrato público de Ventas
 * (`agregarLineaConPeriodoEnTx`). Esa entrada existe aparte a propósito: ninguna otra (la web, el salón, la venta rápida, la cuenta corriente, otro módulo) puede escribirlos.
 * Esta regla mira que el nombre de la entrada y de su tipo no aparezcan fuera de Ventas (que la define) y de Reservas (el único autorizado, cuando exista); las pruebas pueden
 * nombrarla. Previene: que el navegador o un módulo cualquiera fije un período o un encuadre y con ellos cambie cómo se factura un renglón (una estadía como productos, o un
 * consumo como servicio). Es una alarma sobre el texto, no un límite de seguridad: el límite real es que los esquemas de la web no tienen esos campos (`src/composicion/
 * entradas-sin-periodo-ni-encuadre.test.ts`) y que la base impide editarlos (`test/integracion/ventas-periodo-y-encuadre.test.ts`). Lo que NO ve: un módulo que reciba la
 * función como parámetro desde un tercero autorizado, o un acceso a la columna por SQL propio (`lint-sql` y el espejo de la base cubren las columnas).
 */
const RAIZ = join(import.meta.dirname, "../..");
const NOMBRES = /\b(?:agregarLineaConPeriodoEnTx|EntradaDeAgregarLineaConPeriodo)\b/;
/** Quién puede nombrarla: Ventas (la define) y Reservas (la única que la usa). */
const AUTORIZADOS = ["src/modulos/ventas/", "src/modulos/reservas/"];
const ES_PRUEBA = /(?:\.test\.tsx?|\.recorrido\.ts)$|^test\//;

/** Los archivos (ruta → texto) que nombran la entrada sin estar autorizados. */
function usosNoAutorizados(archivos: ReadonlyMap<string, string>): string[] {
  return [...archivos]
    .filter(([ruta, texto]) => {
      if (ES_PRUEBA.test(ruta)) return false;
      if (AUTORIZADOS.some((prefijo) => ruta.startsWith(prefijo))) return false;
      return NOMBRES.test(texto);
    })
    .map(([ruta]) => ruta)
    .sort();
}

const leerTodo = (): Map<string, string> => {
  const rutas = [
    ...globSync("src/**/*.{ts,tsx}", { cwd: RAIZ }),
    ...globSync("apps/**/*.{ts,tsx}", { cwd: RAIZ }),
    ...globSync("scripts/**/*.ts", { cwd: RAIZ }),
  ]
    .map((r) => r.replaceAll("\\", "/"))
    .filter((r) => !r.includes("node_modules") && !r.includes("/.next/"));
  return new Map(rutas.map((ruta) => [ruta, readFileSync(join(RAIZ, ruta), "utf8")]));
};

describe("el período de servicio y el encuadre del renglón solo los fija quien reserva", () => {
  it("en el código real, solo Ventas y Reservas nombran la entrada que los escribe", () => {
    expect(usosNoAutorizados(leerTodo())).toEqual([]);
  });

  it("la entrada existe y Ventas la exporta por su contrato público (si no, la regla miraría un nombre que ya no existe)", () => {
    const publico = readFileSync(join(RAIZ, "src/modulos/ventas/publico.ts"), "utf8");
    expect(publico).toContain("agregarLineaConPeriodoEnTx");
    expect(publico).toContain("EntradaDeAgregarLineaConPeriodo");
  });

  it("VIOLACIÓN INYECTADA: la web, la composición o cualquier otro módulo que la nombran se detectan", () => {
    const llamada = 'import { agregarLineaConPeriodoEnTx } from "../../modulos/ventas/publico";';
    const tipo = "const e: EntradaDeAgregarLineaConPeriodo = { periodo: x };";
    for (const ruta of [
      "apps/web/servidor/venta.ts",
      "apps/web/ui/plantillas/venta/Pantalla.tsx",
      "src/composicion/venta-web.ts",
      "src/modulos/salon/casos-de-uso/pedido.ts",
      "src/modulos/caja/casos-de-uso/cobrar.ts",
      "src/modulos/reservas-falso/x.ts",
      "scripts/cargar.ts",
    ]) {
      expect(usosNoAutorizados(new Map([[ruta, llamada]])), ruta).toEqual([ruta]);
      expect(usosNoAutorizados(new Map([[ruta, tipo]])), ruta).toEqual([ruta]);
    }
  });

  it("lo autorizado pasa: Ventas, Reservas y las pruebas", () => {
    const llamada = "agregarLineaConPeriodoEnTx(tx, contexto, persona, entrada);";
    const permitidos = new Map([
      ["src/modulos/ventas/publico.ts", llamada],
      ["src/modulos/ventas/casos-de-uso/agregar-linea.ts", llamada],
      ["src/modulos/reservas/casos-de-uso/cobrar-estadia.ts", llamada],
      ["test/integracion/ventas-periodo-y-encuadre.test.ts", llamada],
      ["src/composicion/x.test.ts", llamada],
    ]);
    expect(usosNoAutorizados(permitidos)).toEqual([]);
  });

  it("un archivo que no nombra la entrada no se marca", () => {
    expect(
      usosNoAutorizados(new Map([["apps/web/servidor/venta.ts", "agregarLineaEnTx(tx)"]])),
    ).toEqual([]);
  });
});
