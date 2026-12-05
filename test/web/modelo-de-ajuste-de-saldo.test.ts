import { describe, expect, it } from "vitest";
import {
  agregarUnaFila,
  ajusteListo,
  enPartesIguales,
  esUnaDireccion,
  filaDelReparto,
  quitarUnaFila,
  repartoInicial,
  SIN_SUCURSAL,
  type FilaDelAjuste,
} from "../../apps/web/ui/plantillas/compras/cuenta/modelo-de-ajuste-de-saldo";

const fila = (id: number, sucursalId: string, porcentaje: string): FilaDelAjuste => ({
  id,
  sucursalId,
  porcentaje,
});
const OPCIONES = [SIN_SUCURSAL, "centro", "norte", "sur"];
const completo = {
  direccion: "DEBEMOS_MAS",
  importe: "1000.00",
  motivo: "Diferencia de inventario",
  filas: repartoInicial(),
};

describe("«Ajustar saldo»: el reparto por sucursal", () => {
  it("nace con una fila «Sin sucursal» al 100", () => {
    expect(repartoInicial()).toEqual([{ id: 0, sucursalId: "", porcentaje: "100" }]);
  });

  it("«Agregar» suma la primera sucursal que falta y reparte en partes iguales (el sobrante a la primera)", () => {
    const dos = agregarUnaFila(repartoInicial(), OPCIONES, 1);
    expect(dos.map(filaDelReparto)).toEqual([
      { sucursalId: "", porcentaje: "50" },
      { sucursalId: "centro", porcentaje: "50" },
    ]);
    const tres = agregarUnaFila(dos, OPCIONES, 2);
    expect(tres.map((f) => f.porcentaje)).toEqual(["33.34", "33.33", "33.33"]);
    expect(tres.map((f) => f.sucursalId)).toEqual(["", "centro", "norte"]);
  });

  it("«Agregar» sin sucursales libres deja el reparto como estaba", () => {
    const todas = OPCIONES.map((o, i) => fila(i, o, "25"));
    expect(agregarUnaFila(todas, OPCIONES, 9)).toBe(todas);
  });

  it("«Quitar» saca la fila y vuelve a repartir en partes iguales; sin filas, vuelve a «Sin sucursal» al 100", () => {
    const tres = enPartesIguales([fila(0, "", ""), fila(1, "centro", ""), fila(2, "norte", "")]);
    expect(quitarUnaFila(tres, 1, 7).map(filaDelReparto)).toEqual([
      { sucursalId: "", porcentaje: "50" },
      { sucursalId: "norte", porcentaje: "50" },
    ]);
    expect(quitarUnaFila([fila(0, "norte", "100")], 0, 7)).toEqual([
      { id: 7, sucursalId: "", porcentaje: "100" },
    ]);
  });

  it("el reparto en partes iguales siempre suma 100", () => {
    for (let n = 1; n <= 12; n += 1) {
      const filas = enPartesIguales(
        Array.from({ length: n }, (_, i) => fila(i, `s${String(i)}`, "")),
      );
      const centesimas = filas.reduce(
        (suma, f) => suma + Math.round(Number(f.porcentaje) * 100),
        0,
      );
      expect(centesimas).toBe(10_000);
    }
  });
});

describe("«Ajustar saldo»: cuándo se puede enviar", () => {
  it("con dirección, importe mayor que cero, motivo y un reparto que suma 100", () => {
    expect(ajusteListo(completo)).toBe(true);
    expect(ajusteListo({ ...completo, direccion: "DEBEMOS_MENOS" })).toBe(true);
  });

  it("sin motivo (o en blanco) no se envía: el motivo es siempre obligatorio", () => {
    expect(ajusteListo({ ...completo, motivo: "" })).toBe(false);
    expect(ajusteListo({ ...completo, motivo: "   " })).toBe(false);
  });

  it("el importe tiene que ser mayor que cero", () => {
    for (const importe of ["", "0", "0.00", "-5", "abc"]) {
      expect(ajusteListo({ ...completo, importe })).toBe(false);
    }
  });

  it("la dirección tiene que ser una de las dos", () => {
    expect(esUnaDireccion("DEBEMOS_MAS")).toBe(true);
    expect(esUnaDireccion("DEBEMOS_MENOS")).toBe(true);
    for (const direccion of ["", "OTRA", "debemos_mas"]) {
      expect(esUnaDireccion(direccion)).toBe(false);
      expect(ajusteListo({ ...completo, direccion })).toBe(false);
    }
  });

  it("el reparto tiene que sumar 100, con cada porcentaje mayor que cero y cada sucursal una sola vez", () => {
    expect(ajusteListo({ ...completo, filas: [fila(0, "", "60"), fila(1, "centro", "30")] })).toBe(
      false,
    );
    expect(ajusteListo({ ...completo, filas: [fila(0, "", "60"), fila(1, "centro", "40")] })).toBe(
      true,
    );
    expect(ajusteListo({ ...completo, filas: [fila(0, "", "100"), fila(1, "centro", "0")] })).toBe(
      false,
    );
    expect(
      ajusteListo({ ...completo, filas: [fila(0, "centro", "50"), fila(1, "centro", "50")] }),
    ).toBe(false);
    expect(ajusteListo({ ...completo, filas: [] })).toBe(false);
  });
});
