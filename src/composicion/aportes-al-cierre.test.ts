import { describe, expect, expectTypeOf, it } from "vitest";
import { PERMISOS_DE_EMPRESA } from "../capacidades/permisos/empresa";
import type { AporteAlCierreDelDia } from "../modulos/cierre/publico";
import { APORTES_AL_CIERRE } from "./aportes-al-cierre";

/**
 * El permiso del detalle de cada aporte al cierre. Previene: que un aporte pida un permiso que no es el de su área, que uno de los roles fijos deje de ver el detalle que veía, o que se pueda
 * escribir un aporte sin declarar el permiso (entonces sus referencias saldrían con solo `jornadas.ver`).
 */
describe("el permiso del detalle de los aportes al cierre", () => {
  it("cada aporte pide el permiso de lectura de su área", () => {
    expect(
      Object.fromEntries(APORTES_AL_CIERRE.map((a) => [a.modulo, a.accionDelDetalle])),
    ).toEqual({ caja: "cajas.ver", ventas: "ventas.ver", stock: "stock.ver" });
  });

  it("los tres roles fijos tienen esos permisos y el del cierre: con ellos no cambia lo que se ve", () => {
    const permisos: Readonly<Record<string, readonly string[]>> = PERMISOS_DE_EMPRESA;
    for (const accion of ["jornadas.ver", ...APORTES_AL_CIERRE.map((a) => a.accionDelDetalle)]) {
      expect(permisos[accion]).toEqual(permisos["jornadas.ver"]);
    }
  });

  it("un aporte sin declarar el permiso no es un aporte (lo controla la compilación)", () => {
    type Aporte = AporteAlCierreDelDia<unknown>;
    expectTypeOf<Omit<Aporte, "accionDelDetalle">>().not.toExtend<Aporte>();
  });
});
