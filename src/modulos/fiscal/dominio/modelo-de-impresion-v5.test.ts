import { describe, expect, it } from "vitest";
import {
  consumidorFinal,
  contextoDeEmision,
  emisorInstantaneo,
  facturaArmada,
  fecha,
  imprimibleDe as imprimible,
  renglon,
} from "../../../../test/utilidades/facturacion";
import { EMPRESA } from "../../../../test/utilidades/fiscal";
import {
  modeloDeImpresion,
  VERSION_DE_REPRESENTACION_ACTUAL,
  type ComprobanteParaImprimir,
  type MarcaParaImprimir,
  type ModeloImpreso,
} from "./modelo-de-impresion";
import { armarNotaAsociada } from "./nota-asociada";
import { servicioSegunLaVersion } from "./servicio-impreso";
import { PRIMERA_VERSION_CON_SERVICIO, VERSIONES_SOPORTADAS } from "./versiones-de-representacion";

/**
 * Versión de representación 5 (PR-2p, DEC-FIS-018 a 020): el comprobante con período imprime el período y el vencimiento del pago. Las
 * versiones 1 a 4 reimprimen idéntico aunque el comprobante guardado tenga período (lo sellado no cambia), y la 5 sin período sale como la 4.
 * Previene: que subir la versión cambie lo ya impreso, que un comprobante de productos muestre un bloque vacío o que una fecha civil se corra
 * por una zona horaria.
 */

const MARCA: MarcaParaImprimir = { nombreDeFantasia: null, logoUrl: null, colorPrincipal: null };
const PERIODO = {
  desde: fecha("2026-12-10"),
  hasta: fecha("2026-12-13"),
  vencimientoDePago: fecha("2026-12-13"),
} as const;

const modelo = (c: ComprobanteParaImprimir): ModeloImpreso => {
  const r = modeloDeImpresion(c, MARCA);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

const renglones = [renglon("605.00", "1", "21", null, "Alojamiento")];
const facturaDeServicio = facturaArmada(consumidorFinal, renglones, {
  concepto: "SERVICIOS",
  servicio: PERIODO,
});
const facturaDeProductos = facturaArmada(consumidorFinal, renglones);

/** Una nota sobre una factura B con el concepto y el período dados (la misma de los golden de la versión 2). */
function notaSobreFactura(
  clase: "NOTA_CREDITO" | "NOTA_DEBITO",
  servicio: typeof PERIODO | null,
): ComprobanteParaImprimir {
  const nota = armarNotaAsociada(
    {
      concepto: servicio === null ? "PRODUCTOS" : "SERVICIOS",
      servicio,
      empresaId: EMPRESA,
      emisorId: contextoDeEmision().emisorId,
      ambiente: "PRODUCCION",
      tipo: "FACTURA_B",
      estado: "AUTORIZADO",
      numero: 94n,
      fechaEmision: fecha("2026-12-10"),
      emisor: emisorInstantaneo({ puntoDeVentaNumero: 7 }),
      receptor: consumidorFinal,
    },
    {
      condicionDeVenta: ["CONTADO"],
      clase,
      motivo: "Devolución",
      modoDePrecio: "IVA_INCLUIDO",
      concepto: servicio === null ? "PRODUCTOS" : "SERVICIOS",
      servicio,
      renglones,
    },
    contextoDeEmision({ ambiente: "PRODUCCION" }),
  );
  if (!nota.ok) throw new Error("nota de prueba inválida");
  return imprimible(nota.valor, { numero: 12n, versionDeRepresentacion: 5 });
}

describe("modelo de impresión v5: el bloque de servicio", () => {
  it("la versión actual incluye el servicio y la 5 es la primera con servicio", () => {
    expect(PRIMERA_VERSION_CON_SERVICIO).toBe(5);
    expect(VERSION_DE_REPRESENTACION_ACTUAL).toBeGreaterThanOrEqual(PRIMERA_VERSION_CON_SERVICIO);
    expect(VERSIONES_SOPORTADAS.slice(0, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it("golden: factura con período lleva desde, hasta y vencimiento del pago, como fechas civiles tal cual", async () => {
    const m = modelo(imprimible(facturaDeServicio, { versionDeRepresentacion: 5 }));
    expect(m.servicio).toEqual({
      desde: "2026-12-10",
      hasta: "2026-12-13",
      vencimientoDePago: "2026-12-13",
    });
    await expect(JSON.stringify(m, null, 2)).toMatchFileSnapshot(
      "./golden/modelo-v5-factura-b-con-periodo.golden.txt",
    );
  });

  it("golden: la nota de crédito con período también lo imprime", async () => {
    const m = modelo(notaSobreFactura("NOTA_CREDITO", PERIODO));
    expect(m.fiscal.rotulo).toBe("NOTA DE CRÉDITO");
    expect(m.servicio).toEqual({
      desde: "2026-12-10",
      hasta: "2026-12-13",
      vencimientoDePago: "2026-12-13",
    });
    await expect(JSON.stringify(m, null, 2)).toMatchFileSnapshot(
      "./golden/modelo-v5-nota-de-credito-b-con-periodo.golden.txt",
    );
  });

  it("la nota de débito con período también lo imprime", () => {
    const m = modelo(notaSobreFactura("NOTA_DEBITO", PERIODO));
    expect(m.fiscal.rotulo).toBe("NOTA DE DÉBITO");
    expect(m.servicio?.desde).toBe("2026-12-10");
  });

  it("un período de un solo día y un vencimiento posterior salen tal cual", () => {
    const m = modelo(
      imprimible(facturaDeServicio, {
        servicio: {
          desde: fecha("2026-12-31"),
          hasta: fecha("2026-12-31"),
          vencimientoDePago: fecha("2027-01-02"),
        },
      }),
    );
    expect(m.servicio).toEqual({
      desde: "2026-12-31",
      hasta: "2026-12-31",
      vencimientoDePago: "2027-01-02",
    });
  });

  it("sin período, la 5 imprime igual que la 4: ni la clave ni nada más cambian", () => {
    const v5 = modelo(imprimible(facturaDeProductos, { versionDeRepresentacion: 5 }));
    const v4 = modelo(imprimible(facturaDeProductos, { versionDeRepresentacion: 4 }));
    expect(Object.hasOwn(v5, "servicio")).toBe(false);
    expect({ ...v5, versionDeRepresentacion: 4 }).toEqual(v4);
    const nota5 = modelo(notaSobreFactura("NOTA_CREDITO", null));
    expect(Object.hasOwn(nota5, "servicio")).toBe(false);
  });

  it("con período, la 5 es la 4 más el bloque y nada más (el QR, los totales y los textos no cambian)", () => {
    const v5 = modelo(imprimible(facturaDeServicio, { versionDeRepresentacion: 5 }));
    const v4 = modelo(imprimible(facturaDeServicio, { versionDeRepresentacion: 4 }));
    const sinBloque = Object.fromEntries(Object.entries(v5).filter(([k]) => k !== "servicio"));
    expect({ ...sinBloque, versionDeRepresentacion: 4 }).toEqual(v4);
    expect(v5.qr).toEqual(v4.qr);
    expect(v5.totales).toEqual(v4.totales);
  });

  it("las versiones 1 a 4 reimprimen idéntico aunque el comprobante guardado tenga período", () => {
    for (const version of [1, 2, 3, 4]) {
      const conPeriodo = modelo(
        imprimible(facturaDeServicio, { versionDeRepresentacion: version }),
      );
      const sinPeriodo = modelo(
        imprimible(facturaDeServicio, { versionDeRepresentacion: version, servicio: null }),
      );
      expect(JSON.stringify(conPeriodo), `versión ${version}`).toBe(JSON.stringify(sinPeriodo));
      expect(Object.hasOwn(conPeriodo, "servicio"), `versión ${version}`).toBe(false);
    }
  });

  it("una versión desconocida se rechaza como siempre, también con período", () => {
    expect(
      modeloDeImpresion(imprimible(facturaDeServicio, { versionDeRepresentacion: 8 }), MARCA),
    ).toEqual({ ok: false, error: "VERSION_DE_REPRESENTACION_DESCONOCIDA" });
  });
});

describe("servicioSegunLaVersion", () => {
  it("solo da el bloque desde la versión 5 y cuando hay período", () => {
    expect(servicioSegunLaVersion(5, PERIODO)).toEqual({ servicio: PERIODO });
    expect(servicioSegunLaVersion(6, PERIODO)).toEqual({ servicio: PERIODO });
    expect(servicioSegunLaVersion(5, null)).toEqual({});
    for (const version of [0, 1, 2, 3, 4]) {
      expect(servicioSegunLaVersion(version, PERIODO), `versión ${version}`).toEqual({});
    }
  });
});
