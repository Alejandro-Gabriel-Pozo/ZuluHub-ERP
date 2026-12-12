import fc from "fast-check";
import { describe, expect, it } from "vitest";
import "../../../test/propiedades/configuracion";
import { CIEN_POR_CIENTO } from "../cantidad/interno";
import { porcentajeDesdeTexto } from "../cantidad/porcentaje";
import { precioUnitarioATexto, precioUnitarioDesdeTexto } from "./precio-unitario";
import { DECIMALES_DEL_NETO_UNITARIO, netoUnitarioDeUnPrecioConIva } from "./precio-neto";

const neto = (
  precio: string,
  alicuota: string,
  politica: "MITAD_SUBE_SIMETRICA" | "MITAD_PAR" = "MITAD_SUBE_SIMETRICA",
) =>
  precioUnitarioATexto(
    netoUnitarioDeUnPrecioConIva(
      precioUnitarioDesdeTexto(precio),
      porcentajeDesdeTexto(alicuota),
      politica,
    ),
  );

describe("netoUnitarioDeUnPrecioConIva", () => {
  it("el neto lleva 4 decimales (la escala del portal de ARCA)", () => {
    expect(DECIMALES_DEL_NETO_UNITARIO).toBe(4);
  });

  it("los tres precios de la guía de ARCA al 21 % (caso de $ 753.000): 4 decimales exactos", () => {
    expect(neto("168000", "21")).toBe("138842.975200");
    expect(neto("55000", "21")).toBe("45454.545500");
    expect(neto("28000", "21")).toBe("23140.495900");
  });

  it("si el neto es exacto no cambia nada: 121 al 21 % son 100 sin decimales de más", () => {
    expect(neto("121", "21")).toBe("100.000000");
    expect(neto("1210", "21")).toBe("1000.000000");
    expect(neto("110.5", "10.5")).toBe("100.000000");
  });

  it("las demás alícuotas de ARCA", () => {
    expect(neto("105", "5")).toBe("100.000000");
    expect(neto("102.5", "2.5")).toBe("100.000000");
    expect(neto("127", "27")).toBe("100.000000");
  });

  it("una alícuota cero devuelve el mismo precio, sin redondearlo a 4 decimales", () => {
    expect(neto("100.123456", "0")).toBe("100.123456");
    expect(neto("0", "0")).toBe("0.000000");
  });

  it("el precio cero es cero", () => {
    expect(neto("0", "21")).toBe("0.000000");
  });

  it("redondea a 4 decimales con la política; al 100 % el neto es la mitad y se arman empates exactos", () => {
    // Neto exacto 0,000150 (1,5 pasos de 4 decimales): empate entre 0,0001 y 0,0002; las dos políticas suben (el 2 es par).
    expect(neto("0.000300", "100", "MITAD_SUBE_SIMETRICA")).toBe("0.000200");
    expect(neto("0.000300", "100", "MITAD_PAR")).toBe("0.000200");
    // Neto exacto 0,000250 (2,5 pasos): empate entre 0,0002 y 0,0003; la mitad sube y el par baja: las políticas se separan.
    expect(neto("0.000500", "100", "MITAD_SUBE_SIMETRICA")).toBe("0.000300");
    expect(neto("0.000500", "100", "MITAD_PAR")).toBe("0.000200");
    // Neto exacto 0,000120 (1,2 pasos): no es empate, baja; 0,000180 (1,8 pasos): sube.
    expect(neto("0.000240", "100")).toBe("0.000100");
    expect(neto("0.000360", "100")).toBe("0.000200");
  });

  it("propiedad: el error nunca pasa de medio paso de 4 decimales, y el resultado es un múltiplo de 0,0001 que no supera al precio", () => {
    const alicuotas = ["2.5", "5", "10.5", "21", "27"];
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10n ** 12n }),
        fc.constantFrom(...alicuotas),
        (unidades, alicuota) => {
          const precio = precioUnitarioDesdeTexto(
            `${unidades / 10n ** 6n}.${(unidades % 10n ** 6n).toString().padStart(6, "0")}`,
          );
          const p = porcentajeDesdeTexto(alicuota);
          const n = netoUnitarioDeUnPrecioConIva(precio, p, "MITAD_SUBE_SIMETRICA");
          expect(n.unidades % 100n).toBe(0n);
          expect(n.unidades <= precio.unidades).toBe(true);
          // |n × (100 % + p) − precio × 100 %| ≤ medio paso × (100 % + p)
          const error =
            n.unidades * (CIEN_POR_CIENTO + p.unidades) - precio.unidades * CIEN_POR_CIENTO;
          const absoluto = error < 0n ? -error : error;
          expect(absoluto * 2n <= 100n * (CIEN_POR_CIENTO + p.unidades)).toBe(true);
        },
      ),
    );
  });
});
