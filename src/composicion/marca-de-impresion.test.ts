import { describe, expect, it } from "vitest";
import { empresaId, sucursalId } from "../primitivas/identificadores/marca";
import { MARCA_DE_IMPRESION_VACIA, crearMarcaDeImpresion } from "./marca-de-impresion";

/**
 * La marca de impresión (DEC-FIS-052): del logo que decide el catálogo, la dirección canónica; sin logo, la marca vacía; nombre de fantasía y color siguen sin dato por empresa (D-112).
 * El orden de resolución y el aislamiento los prueban `logo-para-imprimir.test.ts` y `test/integracion/fiscal-logo-de-impresion.test.ts`.
 */

const E = empresaId("11111111-1111-4111-8111-111111111111");
const S = sucursalId("33333333-3333-4333-8333-333333333333");

const marcaCon = (logo: Record<string, string> | null) =>
  crearMarcaDeImpresion({
    cartasPublicas: {
      deLaSucursal: () => Promise.resolve(logo === null ? null : ({ logo } as never)),
    },
    cuentasDeImagen: {
      activas: () => Promise.resolve([{ proveedor: "CLOUDINARY", cuenta: "mi-cuenta" } as never]),
    },
  });

describe("crearMarcaDeImpresion", () => {
  it("con logo, su dirección canónica y nada más; repetir da lo mismo", async () => {
    const marca = marcaCon({
      proveedor: "CLOUDINARY",
      cuenta: "mi-cuenta",
      idPublico: "logo",
      version: "1700000000",
      extension: "webp",
    });
    const esperado = {
      nombreDeFantasia: null,
      logoUrl: "https://res.cloudinary.com/mi-cuenta/image/upload/v1700000000/logo.webp",
      colorPrincipal: null,
    };
    expect(await marca.deLaEmpresa(E, S)).toEqual(esperado);
    expect(await marca.deLaEmpresa(E, S)).toEqual(esperado);
  });

  it("sin logo, la marca vacía; nombre de fantasía y color siguen sin dato", async () => {
    expect(await marcaCon(null).deLaEmpresa(E, S)).toBe(MARCA_DE_IMPRESION_VACIA);
    expect(MARCA_DE_IMPRESION_VACIA).toEqual({
      nombreDeFantasia: null,
      logoUrl: null,
      colorPrincipal: null,
    });
  });
});
