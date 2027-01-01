import { describe, expect, it } from "vitest";
import {
  cotizarTurno,
  type ConceptoDeTurno,
  type PedidoDeTurno,
  type TarifaDeTurno,
  type ValorDeTurno,
} from "./cotizar-turno";
import type { ReglaAplicable } from "./precio-con-regla";

/** `cotizarTurno` (DEC-RES-191). El 2027-01-01 es viernes (5) y el 02 sábado (6). */
const ENERO = { id: "enero", desde: "2027-01-01", hasta: "2027-02-01" };
const concepto = (d: Partial<ConceptoDeTurno> = {}): ConceptoDeTurno => ({
  productoId: "cancha",
  rol: "BASE",
  cobro: "POR_TURNO",
  incluido: false,
  ...d,
});
const valor = (d: Partial<ValorDeTurno> = {}): ValorDeTurno => ({
  id: "v",
  periodoId: "enero",
  productoId: "cancha",
  clave: "TURNO",
  importe: "10000.00",
  ...d,
});
const regla = (d: Partial<ReglaAplicable> = {}): ReglaAplicable => ({
  id: "sabado",
  periodoId: "enero",
  cuando: "DIA_DE_SEMANA",
  diaDeSemana: 6,
  productoId: "cancha",
  categoriaId: null,
  clave: null,
  adultos: null,
  armadoId: null,
  tipo: "PORCENTAJE",
  valor: "20.00",
  ...d,
});
const tarifa = (d: Partial<TarifaDeTurno> = {}): TarifaDeTurno => ({
  pausada: false,
  redondeo: "100",
  periodos: [ENERO],
  conceptos: [concepto()],
  valores: [valor()],
  reglas: [],
  ...d,
});
const pedido = (d: Partial<PedidoDeTurno> = {}): PedidoDeTurno => ({
  fecha: "2027-01-02",
  personas: 4,
  feriados: [],
  ...d,
});
const total = (t: TarifaDeTurno, p = pedido()) => {
  const r = cotizarTurno(t, p);
  return r.ok ? r.valor.total : r.error;
};

describe("cotizar un turno", () => {
  it("por turno es un total; por persona, precio por personas", () => {
    expect(cotizarTurno(tarifa(), pedido())).toEqual({
      ok: true,
      valor: {
        total: "10000.00",
        renglones: [
          {
            fecha: "2027-01-02",
            productoId: "cancha",
            clave: "TURNO",
            cantidad: 1,
            importeUnitario: "10000.00",
            importe: "10000.00",
            periodoId: "enero",
            valorId: "v",
            reglaId: null,
            origen: "BASE",
          },
        ],
      },
    });
    const porPersona = tarifa({
      conceptos: [concepto({ cobro: "POR_PERSONA" })],
      valores: [valor({ clave: "PERSONA" })],
    });
    expect(total(porPersona)).toBe("40000.00");
  });

  it("suma los conceptos en orden de producto; el incluido figura en cero", () => {
    const t = tarifa({
      conceptos: [
        concepto(),
        concepto({ productoId: "arbitro", rol: "ADICIONAL" }),
        concepto({ productoId: "bebida", rol: "ADICIONAL", cobro: "POR_PERSONA", incluido: true }),
      ],
      valores: [valor(), valor({ id: "a", productoId: "arbitro", importe: "500.50" })],
    });
    const r = cotizarTurno(t, pedido());
    expect(r.ok && r.valor.total).toBe("10500.50");
    expect(
      r.ok && r.valor.renglones.map((x) => [x.productoId, x.clave, x.cantidad, x.importe]),
    ).toEqual([
      ["arbitro", "TURNO", 1, "500.50"],
      ["bebida", "INCLUIDO", 4, "0.00"],
      ["cancha", "TURNO", 1, "10000.00"],
    ]);
  });

  it("lo incluido no sale de ningún precio ni regla", () => {
    const t = tarifa({
      conceptos: [concepto({ incluido: true })],
      valores: [],
    });
    const r = cotizarTurno(t, pedido());
    expect(r.ok && r.valor.renglones[0]).toMatchObject({
      importeUnitario: "0.00",
      periodoId: "enero",
      valorId: null,
      reglaId: null,
      origen: "BASE",
    });
  });

  it("aplica la regla del día y la de feriado, que manda", () => {
    const feriado = regla({
      id: "f",
      cuando: "FERIADO",
      diaDeSemana: null,
      tipo: "REEMPLAZO",
      valor: "9000.00",
    });
    const t = tarifa({ reglas: [regla(), feriado] });
    const r = cotizarTurno(t, pedido());
    expect(r.ok && r.valor.renglones[0]).toMatchObject({
      importe: "12000.00",
      reglaId: "sabado",
      origen: "DIA_DE_SEMANA",
    });
    expect(total(t, pedido({ feriados: ["2027-01-02"] }))).toBe("9000.00");
    expect(total(t, pedido({ fecha: "2027-01-01" }))).toBe("10000.00");
  });

  it("una regla para otra clave no alcanza", () => {
    expect(total(tarifa({ reglas: [regla({ clave: "PERSONA" })] }))).toBe("10000.00");
    expect(total(tarifa({ reglas: [regla({ clave: "TURNO" })] }))).toBe("12000.00");
  });

  it("una regla que deja el precio negativo no cotiza", () => {
    const t = tarifa({ reglas: [regla({ tipo: "SUMA_FIJA", valor: "-10000.01" })] });
    expect(total(t)).toBe("REGLA_NEGATIVA");
  });

  it("no inventa precios: falta el valor del concepto, del período o de la clave", () => {
    expect(total(tarifa({ valores: [] }))).toBe("SIN_VALOR");
    expect(total(tarifa({ valores: [valor({ productoId: "otro" })] }))).toBe("SIN_VALOR");
    expect(total(tarifa({ valores: [valor({ periodoId: "otro" })] }))).toBe("SIN_VALOR");
    expect(total(tarifa({ valores: [valor({ clave: "PERSONA" })] }))).toBe("SIN_VALOR");
    expect(total(tarifa({ conceptos: [concepto({ rol: "ADICIONAL" })] }))).toBe(
      "SIN_CONCEPTO_BASE",
    );
  });

  it("el período incluye su primer día y excluye el último", () => {
    expect(total(tarifa(), pedido({ fecha: "2027-01-01" }))).toBe("10000.00");
    expect(total(tarifa(), pedido({ fecha: "2027-01-31" }))).toBe("10000.00");
    expect(total(tarifa(), pedido({ fecha: "2027-02-01" }))).toBe("SIN_PERIODO");
    expect(total(tarifa(), pedido({ fecha: "2026-12-31" }))).toBe("SIN_PERIODO");
  });

  it("rechaza tarifa pausada, fecha mal escrita y personas fuera de rango", () => {
    expect(total(tarifa({ pausada: true }))).toBe("TARIFA_PAUSADA");
    expect(total(tarifa(), pedido({ fecha: "2027-02-30" }))).toBe("FECHA_INVALIDA");
    for (const personas of [0, 100, 1.5]) {
      expect(total(tarifa(), pedido({ personas }))).toBe("PERSONAS_INVALIDAS");
    }
  });
});
