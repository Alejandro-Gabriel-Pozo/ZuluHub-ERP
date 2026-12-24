import { describe, expect, it } from "vitest";
import {
  TIPOS_DE_RETENCION_PARA_ELEGIR,
  anticipoListo,
  faltanDatosDelCertificado,
  pagoACuentaListo,
  repartoCierraEnCien,
  repartoEnPartesIguales,
  resumenDelPago,
  retencionEnBlanco,
  avisaDiferencias,
  retencionLista,
  sumaDeImportes,
  sumaDePorcentajesEnCentesimas,
  type FilaDeFacturaAbierta,
  type FilaDeRetencion,
} from "../../apps/web/ui/plantillas/compras/cuenta/modelo-de-cuenta";
import {
  armarLosPagos,
  facturasParaElegir,
  type PagoParaLaPantalla,
} from "../../apps/web/ui/plantillas/compras/cuenta/modelo-de-pagos";
import { textosDeCuenta } from "../../apps/web/ui/plantillas/compras/cuenta/textos-de-cuenta";
import { TIPOS_DE_RETENCION } from "../../src/modulos/compras/publico";

const medio = (id: number, tipo: string, importe: string) => ({ id, medio: tipo, importe });
const retencion = (cambios: Partial<FilaDeRetencion> = {}): FilaDeRetencion => ({
  ...retencionEnBlanco(1),
  tipo: "GANANCIAS",
  importe: "100.00",
  ...cambios,
});
const factura = (
  id: string,
  pendiente: string,
  elegida = false,
  importe = "",
): FilaDeFacturaAbierta => ({
  comprobanteId: id,
  pendiente,
  elegida,
  importe,
});
const hoy = "2026-12-04";
const base = {
  fecha: hoy,
  modo: "ANTIGUA" as const,
  filas: [medio(0, "TRANSFERENCIA", "1000.00")],
  retenciones: [],
  facturas: [factura("a", "500.00"), factura("b", "700.50")],
  cajaId: "",
  motivoDeCaja: "",
};

describe("el modelo de la cuenta del proveedor", () => {
  it("los tipos de retención de la pantalla son los del dominio (una regla, un lugar)", () => {
    expect([...TIPOS_DE_RETENCION_PARA_ELEGIR]).toEqual([...TIPOS_DE_RETENCION]);
  });

  describe("el reparto del anticipo", () => {
    it("tres partes: 33,34 / 33,33 / 33,33 (el sobrante de centésimas a la primera)", () => {
      expect(repartoEnPartesIguales(3)).toEqual(["33.34", "33.33", "33.33"]);
    });
    it("una parte es 100; dos son 50 y 50; seis cierran en 100", () => {
      expect(repartoEnPartesIguales(1)).toEqual(["100"]);
      expect(repartoEnPartesIguales(2)).toEqual(["50", "50"]);
      const seis = repartoEnPartesIguales(6);
      expect(seis).toEqual(["16.7", "16.66", "16.66", "16.66", "16.66", "16.66"]);
      expect(
        sumaDePorcentajesEnCentesimas(seis.map((porcentaje) => ({ sucursalId: "x", porcentaje }))),
      ).toBe(10_000n);
    });
    it("cualquier cantidad razonable cierra en 100 exacto", () => {
      for (let n = 1; n <= 40; n++) {
        const partes = repartoEnPartesIguales(n).map((porcentaje) => ({
          sucursalId: "x",
          porcentaje,
        }));
        expect(repartoCierraEnCien(partes)).toBe(true);
      }
    });
    it("sin filas o con una cantidad inválida no hay reparto", () => {
      expect(repartoEnPartesIguales(0)).toEqual([]);
      expect(repartoEnPartesIguales(-1)).toEqual([]);
      expect(repartoEnPartesIguales(1.5)).toEqual([]);
    });
    it("no cierra si no suma 100, si hay una fila vacía o con cero, o si no es un porcentaje", () => {
      const f = (...ps: string[]) => ps.map((porcentaje) => ({ sucursalId: "x", porcentaje }));
      expect(repartoCierraEnCien(f("50", "49.99"))).toBe(false);
      expect(repartoCierraEnCien(f("50", "50.01"))).toBe(false);
      expect(repartoCierraEnCien(f("100", ""))).toBe(false);
      expect(repartoCierraEnCien(f("100", "0"))).toBe(false);
      expect(repartoCierraEnCien(f("abc"))).toBe(false);
      expect(repartoCierraEnCien([])).toBe(false);
      expect(repartoCierraEnCien(f("33.34", "33.33", "33.33"))).toBe(true);
    });
  });

  describe("la vista previa del pago", () => {
    it("la suma de importes es exacta al centavo (nada de flotantes)", () => {
      expect(sumaDeImportes(["0.10", "0.20"])).toBe("0.30");
      expect(sumaDeImportes(["", "abc", "1.00"])).toBe("1.00");
    });
    it("lo transferido más las retenciones cancela deuda; lo que sobra es saldo a favor", () => {
      const r = resumenDelPago({ ...base, retenciones: [retencion({ importe: "300.00" })] });
      expect(r).toEqual({ total: "1300.00", seCancela: "1200.50", saldoAFavor: "99.50" });
    });
    it("si no alcanza, se cancela todo lo pagado y no hay saldo a favor", () => {
      const r = resumenDelPago({ ...base, filas: [medio(0, "QR", "600.00")] });
      expect(r).toEqual({ total: "600.00", seCancela: "600.00", saldoAFavor: "0.00" });
    });
    it("eligiendo facturas, se cancela hasta lo que se puso en cada una", () => {
      const r = resumenDelPago({
        ...base,
        modo: "ELEGIR",
        facturas: [factura("a", "500.00", true, "400.00"), factura("b", "700.50", false, "700.50")],
      });
      expect(r).toEqual({ total: "1000.00", seCancela: "400.00", saldoAFavor: "600.00" });
    });
    it("sin nada escrito todo es cero", () => {
      expect(resumenDelPago({ ...base, filas: [medio(0, "", "")], facturas: [] })).toEqual({
        total: "0.00",
        seCancela: "0.00",
        saldoAFavor: "0.00",
      });
    });
  });

  describe("las retenciones", () => {
    it("avisan que faltan datos con tipo e importe y algo en blanco; la referencia no cuenta; no bloquea", () => {
      expect(faltanDatosDelCertificado(retencion())).toBe(true);
      expect(
        faltanDatosDelCertificado(
          retencion({
            numero: "1",
            fecha: "2026-12-01",
            regimen: "r",
            base: "10.00",
            alicuota: "3",
          }),
        ),
      ).toBe(false);
      expect(faltanDatosDelCertificado(retencion({ tipo: "", importe: "" }))).toBe(false);
      expect(retencionLista(retencion())).toBe(true);
    });
    it("piden tipo, importe mayor que cero y, con «Otra», su descripción", () => {
      expect(retencionLista(retencion({ tipo: "" }))).toBe(false);
      expect(retencionLista(retencion({ tipo: "CHEQUE" }))).toBe(false);
      expect(retencionLista(retencion({ importe: "" }))).toBe(false);
      expect(retencionLista(retencion({ importe: "0.00" }))).toBe(false);
      expect(retencionLista(retencion({ tipo: "OTRA" }))).toBe(false);
      expect(retencionLista(retencion({ tipo: "OTRA", descripcion: "Tasa municipal" }))).toBe(true);
    });
  });

  describe("cuándo se puede guardar", () => {
    it("el pago, con medio e importe, se puede guardar", () => {
      expect(pagoACuentaListo(base)).toBe(true);
    });
    it("no sin fecha, sin medio, con importe cero o con un medio repetido", () => {
      expect(pagoACuentaListo({ ...base, fecha: "" })).toBe(false);
      expect(pagoACuentaListo({ ...base, filas: [medio(0, "", "10.00")] })).toBe(false);
      expect(pagoACuentaListo({ ...base, filas: [medio(0, "QR", "0.00")] })).toBe(false);
      expect(
        pagoACuentaListo({ ...base, filas: [medio(0, "QR", "1.00"), medio(1, "QR", "2.00")] }),
      ).toBe(false);
    });
    it("con efectivo pide la caja y el motivo", () => {
      const efectivo = { ...base, filas: [medio(0, "EFECTIVO", "10.00")] };
      expect(pagoACuentaListo(efectivo)).toBe(false);
      expect(pagoACuentaListo({ ...efectivo, cajaId: "c" })).toBe(false);
      expect(pagoACuentaListo({ ...efectivo, cajaId: "c", motivoDeCaja: "  " })).toBe(false);
      expect(pagoACuentaListo({ ...efectivo, cajaId: "c", motivoDeCaja: "Pago a cuenta" })).toBe(
        true,
      );
    });
    it("eligiendo facturas pide al menos una con su importe", () => {
      expect(pagoACuentaListo({ ...base, modo: "ELEGIR" })).toBe(false);
      expect(
        pagoACuentaListo({ ...base, modo: "ELEGIR", facturas: [factura("a", "5.00", true, "")] }),
      ).toBe(false);
      expect(
        pagoACuentaListo({
          ...base,
          modo: "ELEGIR",
          facturas: [factura("a", "5.00", true, "5.00")],
        }),
      ).toBe(true);
    });
    it("una retención incompleta bloquea; una con datos faltantes del certificado no", () => {
      expect(pagoACuentaListo({ ...base, retenciones: [retencion({ importe: "" })] })).toBe(false);
      expect(pagoACuentaListo({ ...base, retenciones: [retencion()] })).toBe(true);
    });
    it("el anticipo pide además el reparto cerrando en 100", () => {
      const sucursales = (...ps: string[]) =>
        ps.map((porcentaje, i) => ({ sucursalId: `s${String(i)}`, porcentaje }));
      expect(anticipoListo({ ...base, reparto: sucursales("33.34", "33.33", "33.33") })).toBe(true);
      expect(anticipoListo({ ...base, reparto: sucursales("33.33", "33.33", "33.33") })).toBe(
        false,
      );
      expect(anticipoListo({ ...base, fecha: "", reparto: sucursales("100") })).toBe(false);
    });
  });

  describe("la sección «Pagos»", () => {
    const t = textosDeCuenta();
    const pago = (cambios: Partial<PagoParaLaPantalla> = {}): PagoParaLaPantalla => ({
      pagoId: "p1",
      tipo: "PAGO",
      fechaDePago: "2026-12-01",
      importe: "1300.00",
      medios: [{ medio: "TRANSFERENCIA", importe: "1000.00" }],
      estado: "VIGENTE",
      motivoDeAnulacion: null,
      retenciones: [
        {
          retencionId: "r1",
          tipo: "GANANCIAS",
          descripcion: null,
          importe: "300.00",
          estado: "VIGENTE",
        },
        {
          retencionId: "r2",
          tipo: "OTRA",
          descripcion: "Tasa",
          importe: "0.01",
          estado: "ANULADA",
        },
      ],
      ...cambios,
    });
    it("un pago vigente ofrece anular el pago y cada retención vigente, con el aviso de ARCA", () => {
      const [p] = armarLosPagos([pago()], t);
      expect(p).toMatchObject({
        anulable: true,
        anulado: false,
        conRetencionesVigentes: true,
        importe: "$ 1.300,00",
      });
      expect(p?.retenciones.map((r) => [r.nombre, r.anulable, r.anulada])).toEqual([
        [t.ganancias, true, false],
        [`${t.otra} · Tasa`, false, true],
      ]);
      expect(p?.medios[0]?.texto).toBe(`${t.medios.TRANSFERENCIA} · $ 1.000,00`);
    });
    it("un pago anulado no ofrece anular nada, ni sus retenciones, y muestra el motivo", () => {
      const [p] = armarLosPagos([pago({ estado: "ANULADO", motivoDeAnulacion: "error" })], t);
      expect(p).toMatchObject({ anulable: false, anulado: true, motivoDeAnulacion: "error" });
      expect(p?.retenciones.every((r) => !r.anulable)).toBe(true);
    });
    it("un anticipo lleva su título y uno sin retenciones vigentes no avisa", () => {
      const [p] = armarLosPagos([pago({ tipo: "ANTICIPO", retenciones: [] })], t);
      expect(p?.titulo).toBe(t.registrarAnticipo);
      expect(p?.conRetencionesVigentes).toBe(false);
    });
    it("las facturas abiertas salen con su nombre y su vencimiento; sin tipo o número, una raya", () => {
      const [a, b] = facturasParaElegir([
        {
          comprobanteId: "a",
          tipo: "FACTURA_A",
          puntoDeVenta: 1,
          numero: 123,
          vencimientoDePago: "2026-12-10",
          pendiente: "50.00",
        },
        {
          comprobanteId: "b",
          tipo: null,
          puntoDeVenta: null,
          numero: null,
          vencimientoDePago: null,
          pendiente: "7.00",
        },
      ]);
      expect(a).toMatchObject({ comprobanteId: "a", vence: "10/12/2026", pendiente: "50.00" });
      expect(a?.nombre).toContain("0001-00000123");
      expect(b).toMatchObject({ nombre: "—", vence: null });
    });
  });
});

describe("avisaDiferencias", () => {
  const facturas = [
    { comprobanteId: "a", conDiferencias: false },
    { comprobanteId: "b", conDiferencias: true },
  ];
  it("más antigua primero: alguna abierta; eligiendo: solo las tildadas", () => {
    expect(avisaDiferencias("ANTIGUA", facturas, {})).toBe(true);
    expect(avisaDiferencias("ELEGIR", facturas, {})).toBe(false);
    expect(avisaDiferencias("ELEGIR", facturas, { a: { elegida: true } })).toBe(false);
    expect(avisaDiferencias("ELEGIR", facturas, { b: { elegida: false } })).toBe(false);
    expect(avisaDiferencias("ELEGIR", facturas, { b: { elegida: true } })).toBe(true);
    expect(avisaDiferencias("ANTIGUA", facturas.slice(0, 1), {})).toBe(false);
  });
});
