import { describe, expect, it } from "vitest";
import {
  armarLasReglas,
  conceptosParaReglas,
  type ReglaDeLaFicha,
} from "../../apps/web/ui/plantillas/reservas/modelo-de-reglas";
import type { CasillaDeLaFicha } from "../../apps/web/ui/plantillas/reservas/modelo-de-precios-de-tarifa";

/** Las reglas de una temporada (DEC-RES-077). Previene: ofrecer un armado que ese tipo no admite y mostrar un descuento como recargo. */
const casilla = (parcial: Partial<CasillaDeLaFicha>): CasillaDeLaFicha => ({
  id: "c",
  categoriaId: "doble",
  tipo: "Doble",
  productoId: "aloj",
  clave: "ARMADO",
  adultos: null,
  armadoId: "mat",
  armado: "Matrimonial",
  ...parcial,
});
const CONCEPTOS = [
  { productoId: "aloj", producto: "Alojamiento" },
  { productoId: "cochera", producto: "Cochera" },
  { productoId: "incluido", producto: "Desayuno" },
];
const PARA_REGLAS = conceptosParaReglas(
  [
    casilla({}),
    casilla({ categoriaId: "triple", tipo: "Triple", armadoId: "tres", armado: "Tres camas" }),
    casilla({ productoId: "cochera", clave: "ADULTOS", adultos: 2, armadoId: null, armado: null }),
  ],
  CONCEPTOS,
);
const regla = (parcial: Partial<ReglaDeLaFicha>): ReglaDeLaFicha => ({
  id: "r",
  cuando: "DIA_DE_SEMANA",
  diaDeSemana: 6,
  productoId: "aloj",
  categoriaId: null,
  tipoDeHabitacion: null,
  clave: null,
  adultos: null,
  armadoId: null,
  armado: null,
  tipo: "PORCENTAJE",
  valor: "20.00",
  ...parcial,
});

describe("lo que se puede elegir en una regla", () => {
  it("por concepto y tipo; un concepto sin casillas (incluido) no está", () => {
    expect(PARA_REGLAS.map((c) => [c.producto, c.ocupacion?.etiqueta])).toEqual([
      ["Alojamiento", "Armado"],
      ["Cochera", "Adultos"],
    ]);
    const aloj = PARA_REGLAS[0];
    expect(aloj?.tipos.map((t) => [t.etiqueta, t.ocupaciones.map((o) => o.etiqueta)])).toEqual([
      ["Doble", ["Matrimonial"]],
      ["Triple", ["Tres camas"]],
    ]);
    expect(aloj?.ocupacionesDeTodos.map((o) => o.etiqueta)).toEqual(["Matrimonial", "Tres camas"]);
    expect(PARA_REGLAS[1]?.ocupacionesDeTodos).toEqual([{ valor: "2", etiqueta: "2 adultos" }]);
  });
});

describe("la lista de reglas", () => {
  it("ordena por día, con feriado al final, y dice el signo", () => {
    const filas = armarLasReglas(
      [
        regla({
          id: "f",
          cuando: "FERIADO",
          diaDeSemana: null,
          tipo: "REEMPLAZO",
          valor: "90000.00",
          categoriaId: "doble",
          tipoDeHabitacion: "Doble",
          clave: "ARMADO",
          armadoId: "mat",
          armado: "Matrimonial",
        }),
        regla({ id: "s" }),
        regla({
          id: "v",
          diaDeSemana: 5,
          productoId: "cochera",
          tipo: "SUMA_FIJA",
          valor: "-1000.00",
        }),
      ],
      CONCEPTOS,
      PARA_REGLAS,
    );
    expect(filas.map((f) => [f.titulo, f.detalle])).toEqual([
      ["Viernes, Cochera", "Todos los tipos, Todas las ocupaciones. Monto fijo -$ 1.000,00"],
      ["Sábado, Alojamiento", "Todos los tipos, Todos los armados. Porcentaje +20 %"],
      ["Feriado, Alojamiento", "Doble, Matrimonial. Precio de reemplazo $ 90.000,00"],
    ]);
  });
});
