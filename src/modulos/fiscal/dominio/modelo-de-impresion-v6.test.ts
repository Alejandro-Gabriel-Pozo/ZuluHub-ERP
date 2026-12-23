import { describe, expect, it } from "vitest";
import {
  consumidorFinal,
  contextoDeEmision,
  emisorInstantaneo,
  facturaArmada,
  fecha,
  imprimibleDe,
  receptorInscripto,
  renglon,
} from "../../../../test/utilidades/facturacion";
import { EMPRESA } from "../../../../test/utilidades/fiscal";
import { importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { precioUnitarioATexto } from "../../../primitivas/dinero/precio-unitario";
import {
  modeloDeImpresion,
  VERSION_DE_REPRESENTACION_ACTUAL,
  type ComprobanteParaImprimir,
  type MarcaParaImprimir,
  type ModeloImpreso,
} from "./modelo-de-impresion";
import { armarNotaAsociada } from "./nota-asociada";
import { conNetoEnLaA, precioUnitarioImpreso } from "./precio-neto-impreso";
import {
  PRIMERA_VERSION_CON_NETO_EN_LA_A,
  VERSIONES_SOPORTADAS,
} from "./versiones-de-representacion";

/**
 * Versión de representación 6 (PF-5, DEC-FIS-041 a 043): la Factura A cargada con IVA incluido imprime el precio unitario SIN IVA (4 decimales);
 * el importe de la línea sigue con IVA y los totales no cambian. La B, la C, la A cargada sin IVA y las versiones 1 a 5 reimprimen idéntico.
 * Previene: que subir la versión cambie lo ya impreso, que el neto se calcule distinto del bloque de totales o que la B muestre un precio neto.
 */

const MARCA: MarcaParaImprimir = { nombreDeFantasia: null, logoUrl: null, colorPrincipal: null };

/** Esta prueba fija la 6 (la 7, con la condición de venta, tiene la suya): sin versión explícita, sella la 6, no la actual. */
const imprimible: typeof imprimibleDe = (contenido, cambios = {}) =>
  imprimibleDe(contenido, { versionDeRepresentacion: 6, ...cambios });

const modelo = (c: ComprobanteParaImprimir): ModeloImpreso => {
  const r = modeloDeImpresion(c, MARCA);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

/** Los tres precios de la guía de ARCA al 21 %, uno exento y uno al 10,5 %: lo que Ventas manda con precio final. */
const RENGLONES = [
  renglon("168000.00", "1", "21", null, "Paquete"),
  renglon("55000.00", "1", "21", null, "Cena"),
  renglon("28000.00", "1", "21", null, "Traslado"),
  renglon("1000.00", "1", "EXENTO", null, "Tasa"),
  renglon("110.50", "2", "10.5", null, "Pan"),
];
const facturaA = facturaArmada(receptorInscripto, RENGLONES);

const precios = (m: ModeloImpreso) => m.renglones.map((r) => r.precioUnitario);

describe("modelo de impresión v6: el precio neto en la Factura A", () => {
  it("la 6 es la primera con neto en la A y sigue soportada (la actual es posterior)", () => {
    expect(PRIMERA_VERSION_CON_NETO_EN_LA_A).toBe(6);
    expect(VERSION_DE_REPRESENTACION_ACTUAL).toBeGreaterThan(6);
    expect(VERSIONES_SOPORTADAS).toContain(6);
  });

  it("golden: la A con precio final imprime el neto con 4 decimales y el importe sigue con IVA", async () => {
    const m = modelo(imprimible(facturaA));
    expect(m.fiscal.letra).toBe("A");
    expect(m.precioUnitarioSinIva).toBe(true);
    expect(precios(m)).toEqual([
      "138842.975200",
      "45454.545500",
      "23140.495900",
      "1000.000000",
      "100.000000",
    ]);
    expect(m.renglones.map((r) => r.importe)).toEqual([
      "168000.00",
      "55000.00",
      "28000.00",
      "1000.00",
      "221.00",
    ]);
    await expect(JSON.stringify(m, null, 2)).toMatchFileSnapshot(
      "./golden/modelo-v6-factura-a-con-precio-neto.golden.txt",
    );
  });

  it("los totales y todo lo demás son los de la versión 5: solo cambian el precio y la marca de neto", () => {
    const v6 = modelo(imprimible(facturaA, { versionDeRepresentacion: 6 }));
    const v5 = modelo(imprimible(facturaA, { versionDeRepresentacion: 5 }));
    expect(Object.hasOwn(v5, "precioUnitarioSinIva")).toBe(false);
    expect(precios(v5)).toEqual(RENGLONES.map((r) => precioUnitarioATexto(r.precioUnitario)));
    expect(v6.totales).toEqual(v5.totales);
    expect(v6.renglones.map((r) => r.importe)).toEqual(v5.renglones.map((r) => r.importe));
    expect(v6.qr).toEqual(v5.qr);
    const sinNeto = {
      ...v6,
      versionDeRepresentacion: 5,
      renglones: v6.renglones.map((r, i) => ({
        ...r,
        precioUnitario: v5.renglones[i]?.precioUnitario,
      })),
    };
    delete (sinNeto as { precioUnitarioSinIva?: true }).precioUnitarioSinIva;
    expect(sinNeto).toEqual(v5);
  });

  it("las versiones 1 a 5 reimprimen idéntico: precio con IVA y sin la marca", () => {
    for (const version of [1, 2, 3, 4, 5]) {
      const m = modelo(imprimible(facturaA, { versionDeRepresentacion: version }));
      expect(Object.hasOwn(m, "precioUnitarioSinIva"), `versión ${version}`).toBe(false);
      expect(m.renglones[0]?.precioUnitario, `versión ${version}`).toBe("168000.000000");
    }
  });

  it("la B y la C no cambian: el precio sale con IVA y sin la marca", () => {
    const facturaB = facturaArmada(consumidorFinal, RENGLONES);
    const b = modelo(imprimible(facturaB));
    expect(b.fiscal.letra).toBe("B");
    expect(Object.hasOwn(b, "precioUnitarioSinIva")).toBe(false);
    expect(b.renglones[0]?.precioUnitario).toBe("168000.000000");
    const contextoC = contextoDeEmision({
      emisor: emisorInstantaneo({ condicionIva: "MONOTRIBUTO" }),
    });
    const facturaC = facturaArmada(consumidorFinal, [renglon("100.00", "3", null)], {}, contextoC);
    const c = modelo(imprimible(facturaC));
    expect(c.fiscal.letra).toBe("C");
    expect(Object.hasOwn(c, "precioUnitarioSinIva")).toBe(false);
    expect(c.renglones[0]?.precioUnitario).toBe("100.000000");
  });

  it("la A cargada SIN IVA ya tiene el neto: no se toca ni se marca", () => {
    const cargadaNeta = facturaArmada(receptorInscripto, [renglon("100.00", "1", "21")], {
      modoDePrecio: "IVA_DISCRIMINADO",
    });
    const m = modelo(imprimible(cargadaNeta));
    expect(m.modoDePrecio).toBe("IVA_DISCRIMINADO");
    expect(Object.hasOwn(m, "precioUnitarioSinIva")).toBe(false);
    expect(m.renglones[0]?.precioUnitario).toBe("100.000000");
  });

  it("la nota de crédito sobre una A con precio final hereda la forma de su factura", async () => {
    const nota = armarNotaAsociada(
      {
        concepto: "PRODUCTOS",
        servicio: null,
        empresaId: EMPRESA,
        emisorId: contextoDeEmision().emisorId,
        ambiente: "PRODUCCION",
        tipo: "FACTURA_A",
        estado: "AUTORIZADO",
        numero: 94n,
        fechaEmision: fecha("2026-12-10"),
        emisor: emisorInstantaneo({ puntoDeVentaNumero: 7 }),
        receptor: receptorInscripto,
      },
      {
        condicionDeVenta: ["CONTADO"],
        clase: "NOTA_CREDITO",
        motivo: "Devolución",
        modoDePrecio: "IVA_INCLUIDO",
        concepto: "PRODUCTOS",
        servicio: null,
        renglones: [renglon("168000.00", "1", "21", null, "Paquete")],
      },
      contextoDeEmision({ ambiente: "PRODUCCION" }),
    );
    if (!nota.ok) throw new Error("nota de prueba inválida");
    const m = modelo(imprimible(nota.valor, { numero: 12n }));
    expect(m.fiscal.rotulo).toBe("NOTA DE CRÉDITO");
    expect(m.fiscal.letra).toBe("A");
    expect(m.precioUnitarioSinIva).toBe(true);
    expect(m.renglones[0]?.precioUnitario).toBe("138842.975200");
    expect(m.renglones[0]?.importe).toBe("168000.00");
    await expect(JSON.stringify(m, null, 2)).toMatchFileSnapshot(
      "./golden/modelo-v6-nota-de-credito-a-con-precio-neto.golden.txt",
    );
  });

  it("una versión desconocida se rechaza como siempre", () => {
    expect(modeloDeImpresion(imprimible(facturaA, { versionDeRepresentacion: 8 }), MARCA)).toEqual({
      ok: false,
      error: "VERSION_DE_REPRESENTACION_DESCONOCIDA",
    });
  });
});

describe("conNetoEnLaA", () => {
  const caso = (
    version: number,
    letra: "A" | "B" | "C",
    modo: "IVA_INCLUIDO" | "IVA_DISCRIMINADO",
  ) => conNetoEnLaA({ versionDeRepresentacion: version, modoDePrecio: modo }, letra);

  it("solo desde la versión 6, solo en la A y solo con el precio cargado con IVA incluido", () => {
    expect(caso(6, "A", "IVA_INCLUIDO")).toBe(true);
    expect(caso(7, "A", "IVA_INCLUIDO")).toBe(true);
    expect(caso(5, "A", "IVA_INCLUIDO")).toBe(false);
    expect(caso(6, "B", "IVA_INCLUIDO")).toBe(false);
    expect(caso(6, "C", "IVA_INCLUIDO")).toBe(false);
    expect(caso(6, "A", "IVA_DISCRIMINADO")).toBe(false);
  });
});

describe("precioUnitarioImpreso", () => {
  const con = (precio: string, alicuota: "21" | "EXENTO" | "NO_GRAVADO" | "0" | null) => ({
    ...renglon(precio, "1", alicuota),
    importe: importeDesdeTexto("ARS", "1.00"),
  });

  it("sin neto, el precio sale tal cual", () => {
    expect(precioUnitarioImpreso(con("121.00", "21"), false)).toBe("121.000000");
  });
  it("con neto, la alícuota con IVA lo divide y la exenta, la no gravada, la nula y la 0 lo dejan igual", () => {
    expect(precioUnitarioImpreso(con("121.00", "21"), true)).toBe("100.000000");
    expect(precioUnitarioImpreso(con("121.00", "EXENTO"), true)).toBe("121.000000");
    expect(precioUnitarioImpreso(con("121.00", "NO_GRAVADO"), true)).toBe("121.000000");
    expect(precioUnitarioImpreso(con("121.00", null), true)).toBe("121.000000");
    expect(precioUnitarioImpreso(con("121.123457", "0"), true)).toBe("121.123457");
  });
  it("redondea a 4 decimales", () => {
    expect(precioUnitarioImpreso(con("1.00", "21"), true)).toBe("0.826400");
  });
});
