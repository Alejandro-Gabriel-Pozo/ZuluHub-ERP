import { describe, expect, it } from "vitest";
import type { TipoDeMedio } from "../estados";
import { hayEfectivoDoble, type MedioParaElAviso } from "./efectivo-doble";

const medio = (tipo: TipoDeMedio, nombre: string | null, activo = true): MedioParaElAviso => ({
  tipo,
  nombre,
  activo,
});
const REAL = medio("EFECTIVO", null);

describe("hayEfectivoDoble (C4)", () => {
  it("avisa con el efectivo real y un OTRO manual llamado «Efectivo»", () => {
    expect(hayEfectivoDoble([REAL, medio("OTRO", "Efectivo")])).toBe(true);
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
      expect(hayEfectivoDoble([REAL, medio("OTRO", nombre)]), nombre).toBe(true);
    }
  });

  it("no avisa si la palabra no es completa", () => {
    for (const nombre of ["Efectivos", "Inefectivo", "Efectiva", "Cheque", "QR"]) {
      expect(hayEfectivoDoble([REAL, medio("OTRO", nombre)]), nombre).toBe(false);
    }
  });

  it("no avisa si el manual está desactivado: el aviso se va solo cuando el dueño lo desactiva", () => {
    expect(hayEfectivoDoble([REAL, medio("OTRO", "Efectivo", false)])).toBe(false);
  });

  it("no avisa sin el efectivo real activo, ni con un medio de otro tipo llamado «efectivo», ni con un OTRO sin nombre", () => {
    expect(hayEfectivoDoble([medio("OTRO", "Efectivo")])).toBe(false);
    expect(hayEfectivoDoble([medio("EFECTIVO", null, false), medio("OTRO", "Efectivo")])).toBe(
      false,
    );
    expect(hayEfectivoDoble([REAL, medio("TRANSFERENCIA", "Efectivo")])).toBe(false);
    expect(hayEfectivoDoble([REAL, medio("OTRO", null)])).toBe(false);
  });

  it("sin medios o solo con el real: no avisa", () => {
    expect(hayEfectivoDoble([])).toBe(false);
    expect(hayEfectivoDoble([REAL])).toBe(false);
  });
});
