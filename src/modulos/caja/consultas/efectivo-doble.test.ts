import { describe, expect, it } from "vitest";
import type { TipoDeMedio } from "../estados";
import { buscarEfectivoDoble, type MedioParaElAviso } from "./efectivo-doble";

const medio = (tipo: TipoDeMedio, nombre: string | null, activo = true): MedioParaElAviso => ({
  tipo,
  nombre,
  activo,
});
const REAL = medio("EFECTIVO", null);

describe("buscarEfectivoDoble (C4)", () => {
  it("devuelve los dos nombres: el del real (null si no tiene) y el del manual", () => {
    expect(buscarEfectivoDoble([REAL, medio("OTRO", "Efectivo (manual)")])).toEqual({
      real: null,
      manual: "Efectivo (manual)",
    });
    expect(
      buscarEfectivoDoble([medio("EFECTIVO", "Efectivo"), medio("OTRO", "Efectivo caja")]),
    ).toEqual({ real: "Efectivo", manual: "Efectivo caja" });
  });

  it("avisa con el efectivo real y un OTRO manual llamado «Efectivo»", () => {
    expect(buscarEfectivoDoble([REAL, medio("OTRO", "Efectivo")])).not.toBeNull();
  });

  it("ignora mayúsculas, tildes, puntuación y espacios de más; acepta la palabra completa dentro del nombre", () => {
    for (const nombre of [
      "EFECTIVO",
      "  efectivo  ",
      "Efectivo.",
      "Éfectivo",
      "Efectivo caja chica",
      "caja (efectivo)",
    ]) {
      expect(buscarEfectivoDoble([REAL, medio("OTRO", nombre)]), nombre).not.toBeNull();
    }
  });

  it("no avisa si la palabra no es completa", () => {
    for (const nombre of ["Efectivos", "Inefectivo", "Efectiva", "Cheque", "QR"]) {
      expect(buscarEfectivoDoble([REAL, medio("OTRO", nombre)]), nombre).toBeNull();
    }
  });

  it("no avisa si el manual está desactivado: el aviso se va solo cuando el dueño lo desactiva", () => {
    expect(buscarEfectivoDoble([REAL, medio("OTRO", "Efectivo", false)])).toBeNull();
  });

  it("no avisa sin el efectivo real activo, ni con un medio de otro tipo llamado «efectivo», ni con un OTRO sin nombre", () => {
    expect(buscarEfectivoDoble([medio("OTRO", "Efectivo")])).toBeNull();
    expect(
      buscarEfectivoDoble([medio("EFECTIVO", null, false), medio("OTRO", "Efectivo")]),
    ).toBeNull();
    expect(buscarEfectivoDoble([REAL, medio("TRANSFERENCIA", "Efectivo")])).toBeNull();
    expect(buscarEfectivoDoble([REAL, medio("OTRO", null)])).toBeNull();
  });

  it("sin medios o solo con el real: no avisa", () => {
    expect(buscarEfectivoDoble([])).toBeNull();
    expect(buscarEfectivoDoble([REAL])).toBeNull();
  });
});
