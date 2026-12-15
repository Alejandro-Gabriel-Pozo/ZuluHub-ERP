import { describe, expect, it } from "vitest";
import type { PartesDeDireccion } from "../../../capacidades/activos/direccion-externa";
import { empresaId, sucursalId } from "../../../primitivas/identificadores/marca";
import { logoParaImprimirDeLaSucursal, type PiezasDelLogoParaImprimir } from "./logo-para-imprimir";

/**
 * El logo para imprimir de una sucursal (DEC-FIS-052): hoy el de la carta de ESA sucursal, con la cuenta declarada y activa de ESA empresa.
 * Acá las lecturas son falsos que dicen para qué empresa y sucursal se pidió; el aislamiento real lo prueban las políticas de la base (`test/integracion/fiscal-logo-de-impresion.test.ts`).
 */

const E1 = empresaId("11111111-1111-4111-8111-111111111111");
const E2 = empresaId("22222222-2222-4222-8222-222222222222");
const S1 = sucursalId("33333333-3333-4333-8333-333333333333");
const S2 = sucursalId("44444444-4444-4444-8444-444444444444");
const LOGO: PartesDeDireccion = {
  proveedor: "CLOUDINARY",
  cuenta: "mi-cuenta",
  idPublico: "logo",
  version: "1700000000",
  extension: "webp",
};

function armar(
  cartas: Record<string, PartesDeDireccion | null>,
  cuentas: Record<string, readonly string[]>,
) {
  const pedidos: string[] = [];
  const piezas: PiezasDelLogoParaImprimir = {
    cartasPublicas: {
      deLaSucursal: (empresa, sucursal) => {
        pedidos.push(`carta ${empresa} ${sucursal}`);
        const logo = cartas[`${empresa}|${sucursal}`];
        return Promise.resolve(logo === undefined ? null : ({ logo } as never));
      },
    },
    cuentasDeImagen: {
      activas: (empresa) => {
        pedidos.push(`cuentas ${empresa}`);
        return Promise.resolve(
          (cuentas[empresa] ?? []).map((cuenta) => ({ proveedor: "CLOUDINARY", cuenta }) as never),
        );
      },
    },
  };
  return { piezas, pedidos };
}

describe("logoParaImprimirDeLaSucursal", () => {
  it("el logo de la carta de LA sucursal, con su cuenta activa, sale (el orden de resolución hoy es: carta o nada)", async () => {
    const { piezas, pedidos } = armar({ [`${E1}|${S1}`]: LOGO }, { [E1]: ["mi-cuenta"] });
    expect(await logoParaImprimirDeLaSucursal(piezas, E1, S1)).toEqual(LOGO);
    expect(pedidos).toEqual([`carta ${E1} ${S1}`, `cuentas ${E1}`]);
  });

  it("repetir la lectura da lo mismo y no escribe nada", async () => {
    const { piezas } = armar({ [`${E1}|${S1}`]: LOGO }, { [E1]: ["mi-cuenta"] });
    expect(await logoParaImprimirDeLaSucursal(piezas, E1, S1)).toEqual(
      await logoParaImprimirDeLaSucursal(piezas, E1, S1),
    );
  });

  it("sin carta, sin logo o de otra sucursal u otra empresa: ninguno (la carta no hereda el logo de otra sucursal)", async () => {
    const { piezas } = armar(
      { [`${E1}|${S1}`]: LOGO, [`${E1}|${S2}`]: null },
      { [E1]: ["mi-cuenta"], [E2]: ["mi-cuenta"] },
    );
    expect(await logoParaImprimirDeLaSucursal(piezas, E1, S2)).toBeNull();
    expect(await logoParaImprimirDeLaSucursal(piezas, E2, S1)).toBeNull();
    expect(
      await logoParaImprimirDeLaSucursal(
        piezas,
        E1,
        sucursalId("55555555-5555-4555-8555-555555555555"),
      ),
    ).toBeNull();
  });

  it("si la empresa ya no tiene declarada y activa la cuenta del logo, no hay logo", async () => {
    const retirada = armar({ [`${E1}|${S1}`]: LOGO }, { [E1]: [] });
    expect(await logoParaImprimirDeLaSucursal(retirada.piezas, E1, S1)).toBeNull();
    const otra = armar({ [`${E1}|${S1}`]: LOGO }, { [E1]: ["otra-cuenta"] });
    expect(await logoParaImprimirDeLaSucursal(otra.piezas, E1, S1)).toBeNull();
  });

  it("unas partes que la base guardó mal no llegan a la hoja", async () => {
    const { piezas } = armar(
      { [`${E1}|${S1}`]: { ...LOGO, idPublico: "../x", extension: "svg" } },
      { [E1]: ["mi-cuenta"] },
    );
    expect(await logoParaImprimirDeLaSucursal(piezas, E1, S1)).toBeNull();
  });
});
