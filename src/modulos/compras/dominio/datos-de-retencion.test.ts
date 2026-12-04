import { describe, expect, it } from "vitest";
import { CAMPOS_QUE_COMPLETAN, combinarLosDatos, estaIncompleta } from "./datos-de-retencion";
import type { DatosDelCertificado } from "./retencion";

const vacios: DatosDelCertificado = {
  numeroDeCertificado: null,
  fechaDelCertificado: null,
  regimenOCodigo: null,
  base: null,
  alicuota: null,
  referencia: null,
};
const completos: DatosDelCertificado = {
  numeroDeCertificado: "0001-1",
  fechaDelCertificado: "2026-10-10",
  regimenOCodigo: "116",
  base: "100.00",
  alicuota: "2.00",
  referencia: "x",
};

describe("combinarLosDatos", () => {
  it("completar lo que faltaba no pide motivo y deja lo demás como estaba", () => {
    const r = combinarLosDatos(
      { ...vacios, base: "5.00" },
      { ...vacios, numeroDeCertificado: "9" },
    );
    expect(r).toEqual({
      datos: { ...vacios, base: "5.00", numeroDeCertificado: "9" },
      pisaUnoInformado: false,
      cambia: true,
    });
  });

  it("pisar un dato ya informado con otro valor sí lo pide; repetir el mismo valor no cambia nada", () => {
    expect(combinarLosDatos(completos, { ...vacios, base: "6.00" })).toMatchObject({
      pisaUnoInformado: true,
      cambia: true,
      datos: { ...completos, base: "6.00" },
    });
    expect(combinarLosDatos(completos, { ...vacios, base: "100.00" })).toEqual({
      datos: completos,
      pisaUnoInformado: false,
      cambia: false,
    });
    expect(combinarLosDatos(completos, vacios)).toMatchObject({ cambia: false });
  });

  it("cada campo cuenta por separado (también la referencia)", () => {
    for (const campo of Object.keys(vacios) as (keyof DatosDelCertificado)[]) {
      const r = combinarLosDatos(vacios, { ...vacios, [campo]: "1" });
      expect(r.cambia).toBe(true);
      expect(r.pisaUnoInformado).toBe(false);
      expect(r.datos[campo]).toBe("1");
      const pisa = combinarLosDatos({ ...vacios, [campo]: "0" }, { ...vacios, [campo]: "1" });
      expect(pisa.pisaUnoInformado).toBe(true);
    }
  });
});

describe("estaIncompleta", () => {
  it("falta alguno de los cinco; la referencia no cuenta", () => {
    expect(estaIncompleta(completos)).toBe(false);
    expect(estaIncompleta({ ...completos, referencia: null })).toBe(false);
    expect([...CAMPOS_QUE_COMPLETAN]).toHaveLength(5);
    for (const campo of CAMPOS_QUE_COMPLETAN) {
      expect(estaIncompleta({ ...completos, [campo]: null })).toBe(true);
    }
    expect(estaIncompleta(vacios)).toBe(true);
  });
});
