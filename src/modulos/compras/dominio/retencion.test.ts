import { describe, expect, it } from "vitest";
import {
  LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_RETENCION,
  LARGO_MAXIMO_DE_LA_REFERENCIA_DE_RETENCION,
  LARGO_MAXIMO_DEL_CERTIFICADO,
  LARGO_MAXIMO_DEL_REGIMEN,
  MAXIMO_DE_RETENCIONES_POR_PAGO,
  TIPOS_DE_RETENCION,
  camposDeHuellaDeRetencion,
  esTipoDeRetencion,
  leerDatosDelCertificado,
  leerRetencion,
  leerRetenciones,
} from "./retencion";

const AHORA = new Date("2026-10-11T12:00:00Z");
const completa = {
  tipo: "GANANCIAS",
  importe: "10000.00",
  numeroDeCertificado: "0001-00012345",
  fechaDelCertificado: "2026-10-10",
  regimen: "Régimen 116",
  base: "100000.00",
  alicuota: "10.00",
  referencia: "Pago de octubre",
};

describe("leerRetencion", () => {
  it("solo obligan el tipo y el importe; el resto es opcional y queda en null", () => {
    expect(leerRetencion({ tipo: "IVA", importe: "5" }, AHORA)).toEqual({
      ok: true,
      valor: {
        tipo: "IVA",
        descripcion: null,
        importe: "5.00",
        datos: {
          numeroDeCertificado: null,
          fechaDelCertificado: null,
          regimenOCodigo: null,
          base: null,
          alicuota: null,
          referencia: null,
        },
      },
    });
  });

  it("guarda lo que se informó tal cual, con los decimales canónicos", () => {
    const r = leerRetencion({ ...completa, base: "1000", alicuota: "21.5" }, AHORA);
    expect(r).toMatchObject({
      ok: true,
      valor: {
        datos: {
          numeroDeCertificado: "0001-00012345",
          fechaDelCertificado: "2026-10-10",
          regimenOCodigo: "Régimen 116",
          base: "1000.00",
          alicuota: "21.50",
          referencia: "Pago de octubre",
        },
      },
    });
  });

  it("el tipo es de la lista cerrada y `OTRA` exige su descripción (las demás no la llevan)", () => {
    expect([...TIPOS_DE_RETENCION]).toEqual([
      "GANANCIAS",
      "IVA",
      "INGRESOS_BRUTOS",
      "SUSS",
      "OTRA",
    ]);
    for (const tipo of TIPOS_DE_RETENCION) expect(esTipoDeRetencion(tipo)).toBe(true);
    expect(esTipoDeRetencion("ganancias")).toBe(false);
    expect(esTipoDeRetencion(undefined)).toBe(false);
    expect(leerRetencion({ importe: "1.00" }, AHORA)).toEqual({
      ok: false,
      error: "RETENCION_INVALIDA",
    });
    expect(leerRetencion({ tipo: "OTRA", importe: "1.00" }, AHORA)).toEqual({
      ok: false,
      error: "RETENCION_INVALIDA",
    });
    expect(
      leerRetencion({ tipo: "OTRA", importe: "1.00", descripcion: "Municipal" }, AHORA),
    ).toMatchObject({
      ok: true,
      valor: { tipo: "OTRA", descripcion: "Municipal" },
    });
    expect(leerRetencion({ tipo: "IVA", importe: "1.00", descripcion: "No va" }, AHORA)).toEqual({
      ok: false,
      error: "RETENCION_INVALIDA",
    });
    expect(leerRetencion({ tipo: "OTRA", importe: "1.00", descripcion: "123" }, AHORA)).toEqual({
      ok: false,
      error: "RETENCION_INVALIDA",
    });
  });

  it("el importe es mayor que cero, con hasta 2 decimales y dentro del tope del libro", () => {
    for (const importe of [
      "0.00",
      "-1.00",
      "1.234",
      "abc",
      "",
      10,
      null,
      undefined,
      "1000000000.00",
    ]) {
      expect(leerRetencion({ tipo: "IVA", importe }, AHORA)).toEqual({
        ok: false,
        error: "RETENCION_INVALIDA",
      });
    }
    expect(leerRetencion({ tipo: "IVA", importe: "999999999.99" }, AHORA)).toMatchObject({
      ok: true,
    });
    expect(leerRetencion(null, AHORA)).toEqual({ ok: false, error: "RETENCION_INVALIDA" });
    expect(leerRetencion([], AHORA)).toEqual({ ok: false, error: "RETENCION_INVALIDA" });
  });
});

describe("leerDatosDelCertificado", () => {
  it("la fecha del certificado es civil y no futura", () => {
    for (const f of ["2026-10-12", "2026-02-30", "ayer", 20261010]) {
      expect(leerDatosDelCertificado({ fechaDelCertificado: f }, AHORA)).toEqual({
        ok: false,
        error: "FECHA_INVALIDA",
      });
    }
    expect(leerDatosDelCertificado({ fechaDelCertificado: "2026-10-11" }, AHORA)).toMatchObject({
      ok: true,
    });
  });

  it("la alícuota va de 0 a 100 y la base de 0 al tope, con hasta 2 decimales", () => {
    for (const alicuota of ["-0.01", "100.01", "1.005", "x", 5]) {
      expect(leerDatosDelCertificado({ alicuota }, AHORA)).toEqual({
        ok: false,
        error: "RETENCION_INVALIDA",
      });
    }
    for (const base of ["-1.00", "1000000000.00", "x"]) {
      expect(leerDatosDelCertificado({ base }, AHORA)).toEqual({
        ok: false,
        error: "RETENCION_INVALIDA",
      });
    }
    expect(leerDatosDelCertificado({ alicuota: "0", base: "0" }, AHORA)).toMatchObject({
      ok: true,
      valor: { alicuota: "0.00", base: "0.00" },
    });
    expect(
      leerDatosDelCertificado({ alicuota: "100.00", base: "999999999.99" }, AHORA),
    ).toMatchObject({ ok: true });
  });

  it("los textos tienen su largo máximo y la lista de permitidos; uno vacío o que no es texto es inválido (ausente es null)", () => {
    const largos: [string, number][] = [
      ["numeroDeCertificado", LARGO_MAXIMO_DEL_CERTIFICADO],
      ["regimen", LARGO_MAXIMO_DEL_REGIMEN],
      ["referencia", LARGO_MAXIMO_DE_LA_REFERENCIA_DE_RETENCION],
    ];
    for (const [campo, largo] of largos) {
      expect(leerDatosDelCertificado({ [campo]: "a".repeat(largo) }, AHORA)).toMatchObject({
        ok: true,
      });
      for (const malo of ["a".repeat(largo + 1), "", "   ", "<b>", 5, "+formula"]) {
        expect(leerDatosDelCertificado({ [campo]: malo }, AHORA)).toEqual({
          ok: false,
          error: "RETENCION_INVALIDA",
        });
      }
    }
    expect(LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_RETENCION).toBe(60);
    expect(leerDatosDelCertificado({ numeroDeCertificado: null }, AHORA)).toMatchObject({
      ok: true,
      valor: { numeroDeCertificado: null },
    });
  });
});

describe("leerRetenciones", () => {
  it("ausente es ninguna; respeta el orden y el tope por pago", () => {
    expect(leerRetenciones(undefined, AHORA)).toEqual({ ok: true, valor: [] });
    expect(leerRetenciones(null, AHORA)).toEqual({ ok: true, valor: [] });
    const dos = leerRetenciones(
      [
        { tipo: "IVA", importe: "1.00" },
        { tipo: "SUSS", importe: "2.00" },
      ],
      AHORA,
    );
    expect(dos.ok && dos.valor.map((r) => r.tipo)).toEqual(["IVA", "SUSS"]);
    const tope = Array.from({ length: MAXIMO_DE_RETENCIONES_POR_PAGO }, () => ({
      tipo: "IVA",
      importe: "1.00",
    }));
    expect(leerRetenciones(tope, AHORA)).toMatchObject({ ok: true });
    expect(leerRetenciones([...tope, { tipo: "IVA", importe: "1.00" }], AHORA)).toEqual({
      ok: false,
      error: "RETENCION_INVALIDA",
    });
    expect(leerRetenciones("no es lista", AHORA)).toEqual({
      ok: false,
      error: "RETENCION_INVALIDA",
    });
    expect(leerRetenciones([{ tipo: "IVA", importe: "0.00" }], AHORA)).toEqual({
      ok: false,
      error: "RETENCION_INVALIDA",
    });
  });

  it("los campos de huella son todos, en orden fijo", () => {
    const r = leerRetencion(completa, AHORA);
    if (!r.ok) throw new Error("retención inválida");
    expect(camposDeHuellaDeRetencion(r.valor)).toEqual([
      "GANANCIAS",
      null,
      "10000.00",
      "0001-00012345",
      "2026-10-10",
      "Régimen 116",
      "100000.00",
      "10.00",
      "Pago de octubre",
    ]);
  });
});
