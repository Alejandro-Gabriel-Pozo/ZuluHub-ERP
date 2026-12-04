import { describe, expect, it } from "vitest";
import {
  anticiposParaAplicar,
  importeDeAplicacionListo,
  importeSugerido,
} from "../../apps/web/ui/plantillas/compras/cuenta/modelo-de-anticipos";
import {
  armarLasIncompletas,
  datosParaCompletar,
  pisaUnDatoInformado,
  type PaginaDeIncompletasParaLaPantalla,
} from "../../apps/web/ui/plantillas/compras/cuenta/modelo-de-retenciones-incompletas";
import { textosDeCuenta } from "../../apps/web/ui/plantillas/compras/cuenta/textos-de-cuenta";

describe("el modelo de aplicar anticipos", () => {
  it("suma exacto lo abierto de cada pago (el anticipo y sus retenciones) en UN renglón, del más antiguo al más nuevo", () => {
    const filas = anticiposParaAplicar([
      { pagoId: "b", fechaDePago: "2026-12-03", pendiente: "0.10" },
      { pagoId: "a", fechaDePago: "2026-12-01", pendiente: "1000.00" },
      { pagoId: "a", fechaDePago: "2026-12-01", pendiente: "0.20" },
      { pagoId: "b", fechaDePago: "2026-12-03", pendiente: "0.20" },
    ]);
    expect(filas.map((f) => [f.pagoId, f.pendiente, f.pendienteConFormato])).toEqual([
      ["a", "1000.20", "$ 1.000,20"],
      ["b", "0.30", "$ 0,30"],
    ]);
  });

  it("lo que no tiene nada pendiente no se ofrece; sin asientos, nada", () => {
    expect(
      anticiposParaAplicar([{ pagoId: "a", fechaDePago: "2026-12-01", pendiente: "0.00" }]),
    ).toEqual([]);
    expect(anticiposParaAplicar([])).toEqual([]);
  });

  it("el importe sugerido es el MENOR entre lo del anticipo y lo que falta de la factura, al centavo", () => {
    expect(importeSugerido("1000.00", "250.55")).toBe("250.55");
    expect(importeSugerido("100.10", "250.55")).toBe("100.10");
    expect(importeSugerido("0.00", "250.55")).toBe("");
    expect(importeSugerido("abc", "10.00")).toBe("");
    expect(importeSugerido("5.00", "")).toBe("");
  });

  it("un importe escrito sirve si es texto decimal mayor que cero", () => {
    expect(importeDeAplicacionListo("0.01")).toBe(true);
    expect(importeDeAplicacionListo("0.00")).toBe(false);
    expect(importeDeAplicacionListo("")).toBe(false);
    expect(importeDeAplicacionListo("abc")).toBe(false);
  });
});

describe("el modelo de completar datos y del listado de incompletas", () => {
  const actual = { numero: "A-1", fecha: "", regimen: "", base: "100.00", alicuota: "3.00" };
  it("completar uno que faltaba no pisa; cambiar uno informado sí; dejar vacío lo informado no cuenta; 3 y 3.00 son lo mismo", () => {
    expect(pisaUnDatoInformado(actual, { ...actual, fecha: "2026-12-01", regimen: "R" })).toBe(
      false,
    );
    expect(pisaUnDatoInformado(actual, { ...actual, numero: "A-2" })).toBe(true);
    expect(pisaUnDatoInformado(actual, { ...actual, base: "100.01" })).toBe(true);
    expect(pisaUnDatoInformado(actual, { ...actual, numero: "" })).toBe(false);
    expect(pisaUnDatoInformado(actual, { ...actual, base: "100", alicuota: "3" })).toBe(false);
    expect(pisaUnDatoInformado(actual, { ...actual, alicuota: "3.5" })).toBe(true);
  });

  const t = textosDeCuenta();
  const pagina: PaginaDeIncompletasParaLaPantalla = {
    periodo: { desde: "2026-12-01", hasta: "2026-12-31" },
    resumen: { incompletas: 2, total: 5, sumaIncompleta: "330.00" },
    siguiente: "2026-12-03_x_y",
    filas: [
      {
        retencionId: "r1",
        fechaDePago: "2026-12-02",
        proveedorNombre: "Frigorífico",
        proveedorCuit: null,
        tipo: "OTRA",
        descripcion: "Tasa",
        importe: "250.00",
        versionDeLosDatos: 2,
        datos: {
          numeroDeCertificado: null,
          fechaDelCertificado: null,
          regimenOCodigo: "830",
          base: "10000.00",
          alicuota: "3.50",
          referencia: null,
        },
      },
    ],
  };
  it("arma cada dato con su valor o «Falta», formatea importes y fechas y conserva el período en la página siguiente", () => {
    const m = armarLasIncompletas(pagina, t);
    expect(m.incompletas).toBe("2");
    const f = m.filas[0];
    expect(f).toMatchObject({
      fecha: "02/12/2026",
      proveedor: "Frigorífico",
      importe: "$ 250,00",
      numero: { falta: true },
      fechaDelCertificado: { falta: true },
      regimen: { texto: "830", falta: false },
      base: { texto: "$ 10.000,00", falta: false },
      alicuota: { texto: "3,5", falta: false },
    });
    expect(f?.tipo).toBe(`${t.otra} · Tasa`);
    expect(m.siguiente?.href).toBe(
      "/compras/retenciones-incompletas?desde=2026-12-01&hasta=2026-12-31&despues=2026-12-03_x_y",
    );
    expect(armarLasIncompletas({ ...pagina, siguiente: null }, t).siguiente).toBeNull();
  });
  it("precarga la hoja con lo vigente (vacío si falta)", () => {
    expect(datosParaCompletar(pagina.filas[0]!.datos)).toEqual({
      numero: "",
      fecha: "",
      regimen: "830",
      base: "10000.00",
      alicuota: "3.50",
      referencia: "",
    });
  });
});
