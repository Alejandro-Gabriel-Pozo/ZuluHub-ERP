import { describe, expect, it } from "vitest";
import {
  consumidorFinal,
  contextoDeEmision,
  emisorInstantaneo,
  facturaArmada,
  fecha,
  imprimibleDe as imprimible,
  receptorInscripto,
  renglon,
} from "../../../../test/utilidades/facturacion";
import { EMPRESA } from "../../../../test/utilidades/fiscal";
import { condicionDeVentaSegunLaVersion } from "./condicion-de-venta-impresa";
import { CONDICIONES_DE_VENTA, condicionesDeVentaValidas } from "./condicion-de-venta";
import {
  modeloDeImpresion,
  VERSION_DE_REPRESENTACION_ACTUAL,
  type ComprobanteParaImprimir,
  type MarcaParaImprimir,
  type ModeloImpreso,
} from "./modelo-de-impresion";
import { armarNotaAsociada } from "./nota-asociada";
import {
  PRIMERA_VERSION_CON_CONDICION_DE_VENTA,
  VERSIONES_SOPORTADAS,
} from "./versiones-de-representacion";

/**
 * Versión de representación 7 (DEC-FIS-045, RG 1415 Anexo II B.e): el bloque del receptor suma la condición de venta que eligió quien emite,
 * como CÓDIGOS en el orden canónico (los textos los pone la vista). Lo sellado con 1 a 6 reimprime idéntico aunque el comprobante la tenga, y un
 * comprobante sin condición (emitido antes de 0188) no la imprime: no se inventa. Previene: que subir la versión cambie lo ya impreso o que
 * aparezca una condición que nadie eligió.
 */

const MARCA: MarcaParaImprimir = { nombreDeFantasia: null, logoUrl: null, colorPrincipal: null };

const modelo = (c: ComprobanteParaImprimir): ModeloImpreso => {
  const r = modeloDeImpresion(c, MARCA);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

const renglones = [renglon("1210.00", "1", "21", null, "Torta")];
const facturaB = facturaArmada(consumidorFinal, renglones, {
  condicionDeVenta: ["CUENTA_CORRIENTE", "CONTADO", "TARJETA_DEBITO"],
});

describe("modelo de impresión v7: la condición de venta", () => {
  it("la 7 es la versión actual y la primera con condición de venta", () => {
    expect(PRIMERA_VERSION_CON_CONDICION_DE_VENTA).toBe(7);
    expect(VERSION_DE_REPRESENTACION_ACTUAL).toBe(7);
    expect(VERSIONES_SOPORTADAS).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("golden: la factura B imprime lo tildado en el orden de la lista de RCEL, no en el orden en que se tildó", async () => {
    const m = modelo(imprimible(facturaB));
    expect(m.versionDeRepresentacion).toBe(7);
    expect(m.receptor.condicionDeVenta).toEqual(["CONTADO", "TARJETA_DEBITO", "CUENTA_CORRIENTE"]);
    await expect(JSON.stringify(m, null, 2)).toMatchFileSnapshot(
      "./golden/modelo-v7-factura-b-con-condicion-de-venta.golden.txt",
    );
  });

  it("golden: la nota de crédito A imprime la suya, no la de la factura que corrige", async () => {
    const nota = armarNotaAsociada(
      {
        concepto: "PRODUCTOS",
        servicio: null,
        empresaId: EMPRESA,
        emisorId: contextoDeEmision().emisorId,
        ambiente: "PRODUCCION",
        tipo: "FACTURA_A",
        estado: "AUTORIZADO",
        numero: 41n,
        fechaEmision: fecha("2026-12-14"),
        emisor: emisorInstantaneo({ puntoDeVentaNumero: 7 }),
        receptor: receptorInscripto,
      },
      {
        clase: "NOTA_CREDITO",
        motivo: "Devolución",
        modoDePrecio: "IVA_DISCRIMINADO",
        concepto: "PRODUCTOS",
        servicio: null,
        renglones,
        condicionDeVenta: ["TRANSFERENCIA_BANCARIA"],
      },
      contextoDeEmision({ ambiente: "PRODUCCION" }),
    );
    if (!nota.ok) throw new Error("nota de prueba inválida");
    const m = modelo(imprimible(nota.valor, { numero: 12n }));
    expect(m.fiscal.rotulo).toBe("NOTA DE CRÉDITO");
    expect(m.receptor.condicionDeVenta).toEqual(["TRANSFERENCIA_BANCARIA"]);
    await expect(JSON.stringify(m, null, 2)).toMatchFileSnapshot(
      "./golden/modelo-v7-nota-de-credito-a-con-condicion-de-venta.golden.txt",
    );
  });

  it("las versiones 1 a 6 reimprimen idéntico aunque el comprobante tenga condición: la 7 solo suma esa clave", () => {
    for (const version of [1, 2, 3, 4, 5, 6]) {
      const m = modelo(imprimible(facturaB, { versionDeRepresentacion: version }));
      expect(Object.keys(m.receptor), String(version)).not.toContain("condicionDeVenta");
    }
    const v6 = modelo(imprimible(facturaB, { versionDeRepresentacion: 6 }));
    const v7 = modelo(imprimible(facturaB));
    const { condicionDeVenta, ...receptorSinCondicion } = v7.receptor;
    expect(condicionDeVenta).toBeDefined();
    expect({ ...v7, receptor: receptorSinCondicion, versionDeRepresentacion: 6 }).toEqual(v6);
  });

  it("un comprobante sin condición (anterior a 0188) no la imprime, ni con la versión 7: no se inventa", () => {
    const m = modelo(imprimible(facturaB, { condicionDeVenta: null }));
    expect(Object.keys(m.receptor)).not.toContain("condicionDeVenta");
  });

  it("cada código de la lista se imprime tal cual, solo y todos juntos", () => {
    for (const codigo of CONDICIONES_DE_VENTA) {
      const una = condicionesDeVentaValidas([codigo]);
      if (!una.ok) throw new Error(codigo);
      expect(
        modelo(imprimible(facturaB, { condicionDeVenta: una.valor })).receptor.condicionDeVenta,
      ).toEqual([codigo]);
    }
    const todas = condicionesDeVentaValidas([...CONDICIONES_DE_VENTA].reverse());
    if (!todas.ok) throw new Error("todas");
    expect(condicionDeVentaSegunLaVersion(7, todas.valor)).toEqual({
      condicionDeVenta: [...CONDICIONES_DE_VENTA],
    });
  });

  it("la frontera de la versión: la 6 no la lleva, la 7 sí", () => {
    const una = condicionesDeVentaValidas(["CHEQUE"]);
    if (!una.ok) throw new Error("cheque");
    expect(condicionDeVentaSegunLaVersion(6, una.valor)).toEqual({});
    expect(condicionDeVentaSegunLaVersion(7, una.valor)).toEqual({ condicionDeVenta: ["CHEQUE"] });
    expect(condicionDeVentaSegunLaVersion(7, null)).toEqual({});
  });

  it("el modelo no comparte el arreglo del comprobante: imprimirlo no lo expone a cambios", () => {
    const una = condicionesDeVentaValidas(["OTRA"]);
    if (!una.ok) throw new Error("otra");
    const impresa = condicionDeVentaSegunLaVersion(7, una.valor).condicionDeVenta;
    expect(impresa).toEqual(["OTRA"]);
    expect(impresa).not.toBe(una.valor);
  });
});
