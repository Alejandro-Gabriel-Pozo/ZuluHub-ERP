import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { enCentavos } from "../../apps/web/ui/plantillas/compras/cuenta/modelo-de-saldos";
import {
  repartoCierraEnCien,
  sumaDePorcentajesEnCentesimas,
} from "../../apps/web/ui/plantillas/compras/cuenta/modelo-de-cuenta";
import { centavos } from "../../src/composicion/libro-de-proveedores-apoyo";
import { repartoDelGasto } from "../../src/modulos/compras/dominio/reparto-del-gasto";
import { CIEN_POR_CIENTO as CIEN_DE_COMPRAS } from "../../src/modulos/compras/dominio/comprobante";
import { leerTolerancias } from "../../src/modulos/compras/dominio/diferencias";
import {
  CENTESIMAS_DEL_TOTAL,
  centesimasDesdeTexto,
} from "../../src/modulos/portal/dominio/portal";
import { netoComoTexto } from "../../src/modulos/stock/dominio/merma";
import { cantidadDesdeTexto } from "../../src/primitivas/cantidad/cantidad";
import { CIEN_POR_CIENTO as CIEN_DE_CANTIDAD } from "../../src/primitivas/cantidad/interno";
import { mermaDesdeTexto } from "../../src/primitivas/cantidad/merma";
import { porcentajeDesdeTexto } from "../../src/primitivas/cantidad/porcentaje";
import { repartirPorPorcentaje } from "../../src/primitivas/cuentas/reparto";
import { importeATexto, importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import {
  esVariacionValida,
  variarPorcentaje,
} from "../../src/primitivas/dinero/variacion-de-tarifa";
import "./configuracion";

/**
 * Propiedad cruzada del «100 %» (auditoría de invariantes del 18/12/2026, P6b; sin unificar escalas). Hay ocho lugares que escriben su propio 100 % en su propia
 * escala (`primitivas/cantidad/interno.ts`, `dinero/variacion-de-tarifa.ts`, `cuentas/reparto.ts`, `cuentas/reparto-por-porcentaje.ts`, compras `comprobante.ts` y
 * `diferencias.ts`, stock `merma.ts`, portal `portal.ts`) y el parseo de centavos/porcentajes de compras y de apps/web. Las escalas pueden ser distintas A PROPÓSITO (la
 * base las copia con sus `CHECK`), pero TODAS tienen que decir lo mismo de un porcentaje con hasta dos decimales: «el p % de 100 es p» y «100 % es el borde que pasa, 100,01 % no».
 * Previene: que una escala o un borde se desfase en un solo lugar (un 100 % que no es el de los demás reparte de más o de menos, sin que nada lo marque).
 * También fija que el parseo de centavos y de porcentajes de la pantalla de compras (apps/web: `modelo-de-saldos`, `modelo-de-cuenta`) coincide con el del servidor
 * (`libro-de-proveedores-apoyo`, `repartoDelGasto`): lo que la pantalla da por cerrado en 100 % el servidor lo acepta, y lo que no cierra, lo rechaza.
 * `reparto-por-porcentaje.ts` (escala de la pantalla de dividir la cuenta) lo cubre su propia prueba.
 */

/** Un porcentaje de 0,00 a 99,99 expresado en centésimas de punto, y su texto con dos decimales. */
const centesimas = fc.integer({ min: 0, max: 9_999 });
const texto2 = (c: number) => `${Math.trunc(c / 100)}.${String(c % 100).padStart(2, "0")}`;

describe("el 100 % escrito en cada lugar vale lo mismo", () => {
  it("las dos constantes exportadas son el 100 % de la primitiva de porcentaje", () => {
    expect(CIEN_DE_CANTIDAD).toBe(porcentajeDesdeTexto("100").unidades);
    expect(CIEN_DE_COMPRAS).toBe(CIEN_DE_CANTIDAD);
  });

  it("el portal guarda 100 % como 10.000 centésimas y la escala de la primitiva lo divide exacto", () => {
    expect(CENTESIMAS_DEL_TOTAL).toBe(10_000);
    expect(CIEN_DE_CANTIDAD % BigInt(CENTESIMAS_DEL_TOTAL)).toBe(0n);
  });
});

describe("el borde del 100 %: pasa 100 y no pasa más de 100, en todos los lugares", () => {
  it("la primitiva de porcentaje", () => {
    expect(porcentajeDesdeTexto("100").unidades).toBe(CIEN_DE_CANTIDAD);
    expect(() => porcentajeDesdeTexto("100.0001")).toThrow();
  });
  it("repartir por porcentaje (cuentas/reparto)", () => {
    expect(repartirPorPorcentaje("100.00", ["100"]).ok).toBe(true);
    expect(repartirPorPorcentaje("100.00", ["100.0001"])).toEqual({
      ok: false,
      error: "PORCENTAJE_INVALIDO",
    });
    // Dos porcentajes que suman más de 100: la primera parte quedaría negativa.
    expect(repartirPorPorcentaje("100.00", ["60", "40.01"])).toEqual({
      ok: false,
      error: "PORCENTAJE_INVALIDO",
    });
  });
  it("las tolerancias de compras (diferencias)", () => {
    expect(leerTolerancias({ cantidad: "100", precio: "100", recepcion: "100" }).ok).toBe(true);
    for (const campo of ["cantidad", "precio", "recepcion"]) {
      expect(leerTolerancias({ [campo]: "100.0001" })).toEqual({
        ok: false,
        error: "TOLERANCIA_INVALIDA",
      });
    }
  });
  it("el porcentaje de una imagen del portal", () => {
    expect(centesimasDesdeTexto("100")).toBe(10_000);
    expect(centesimasDesdeTexto("100.00")).toBe(10_000);
    expect(centesimasDesdeTexto("100.01")).toBeNull();
  });
  it("la merma: 99,9999 % pasa y 100 % no (el borde es DISTINTO a propósito: no queda nada para el plato)", () => {
    expect(mermaDesdeTexto("99.9999").ok).toBe(true);
    expect(mermaDesdeTexto("100")).toEqual({ ok: false, error: "MERMA_INVALIDA" });
  });
  it("la variación de tarifa: de −100 % a +1000 % (otro borde, a propósito)", () => {
    expect(esVariacionValida("-100")).toBe(true);
    expect(esVariacionValida("-100.01")).toBe(false);
    expect(esVariacionValida("1000")).toBe(true);
    expect(esVariacionValida("1000.01")).toBe(false);
  });
});

describe("el p % de 100 es p, con cualquier escala (propiedad cruzada)", () => {
  it("repartir un total grande (un error de escala se ve en el centavo) con el porcentaje p da p a la parte 2 y 100 − p a la 1", () => {
    // 1.000.000,00 = 100.000.000 centavos: cada centésima de punto vale exactamente 10.000 centavos, sin resto.
    const enPesos = (centavos: bigint) =>
      `${centavos / 100n}.${String(centavos % 100n).padStart(2, "0")}`;
    fc.assert(
      fc.property(centesimas, (c) => {
        const r = repartirPorPorcentaje("1000000.00", [texto2(c)]);
        if (!r.ok) return false;
        const importes = r.valor.map((p) => p.importe);
        return (
          importes[1] === enPesos(10_000n * BigInt(c)) &&
          importes[0] === enPesos(10_000n * BigInt(10_000 - c))
        );
      }),
    );
  });

  it("subir 100,00 un p % da 100 + p (variación de tarifa)", () => {
    fc.assert(
      fc.property(centesimas, (c) => {
        const r = variarPorcentaje(importeDesdeTexto(ARS, "100.00"), texto2(c), "0.01");
        return r.ok && importeATexto(r.valor) === texto2(10_000 + c);
      }),
    );
  });

  it("la merma p % de un bruto de 100 deja 100 − p de neto (stock)", () => {
    fc.assert(
      fc.property(centesimas, (c) => {
        const merma = mermaDesdeTexto(texto2(c));
        if (!merma.ok) return false;
        const neto = netoComoTexto(cantidadDesdeTexto("100"), merma.valor);
        // Cantidad y porcentaje comparten la escala de 4 decimales: el neto es `100 − p` con cuatro decimales.
        return neto === `${texto2(10_000 - c)}00`;
      }),
    );
  });

  it("el portal guarda p % como p en centésimas, la misma cifra que usa el reparto", () => {
    fc.assert(fc.property(centesimas, (c) => centesimasDesdeTexto(texto2(c)) === c));
  });
});

describe("el parseo de centavos y de porcentajes de la pantalla coincide con el del servidor", () => {
  it("un importe canónico (pesos con dos decimales) vale los mismos centavos en la pantalla y en el servidor", () => {
    fc.assert(
      fc.property(fc.bigInt({ min: 0n, max: 99_999_999_999_999n }), (n) => {
        const texto = `${n / 100n}.${String(n % 100n).padStart(2, "0")}`;
        return enCentavos(texto) === n && centavos(texto) === n;
      }),
    );
  });

  it("un importe con más de dos decimales no se acepta en la pantalla ni en el servidor", () => {
    expect(enCentavos("1.234")).toBeNull();
    expect(() => centavos("1.234")).toThrow();
  });

  it("un reparto en dos sucursales que suma 100 % lo cierra la pantalla y lo acepta el servidor; uno que suma más o menos, ninguno", () => {
    const pesos = importeDesdeTexto(ARS, "1000.00");
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 9_999 }),
        fc.integer({ min: -3, max: 3 }),
        (c, desvio) => {
          const resto = 10_000 - c + desvio;
          // Un porcentaje negativo no es un texto que alguien pueda escribir (`texto2` armaría «0.-1»): ese caso no es de esta propiedad.
          fc.pre(resto >= 0);
          const filas = [
            { sucursalId: "a", porcentaje: texto2(c) },
            { sucursalId: "b", porcentaje: texto2(resto) },
          ];
          const imputaciones = filas.map((f) => ({
            sucursalId: f.sucursalId,
            porcentaje: f.porcentaje,
          }));
          const sumaPantalla = sumaDePorcentajesEnCentesimas(filas);
          const cierra = repartoCierraEnCien(filas);
          const servidor = repartoDelGasto([{ concepto: "neto:21", importe: pesos }], imputaciones);
          // Con desvío cero cierra en los dos; con otro, en ninguno (y la suma que ve la pantalla es la que se escribió).
          return (
            sumaPantalla === BigInt(10_000 + desvio) &&
            cierra === (desvio === 0) &&
            servidor.ok === (desvio === 0)
          );
        },
      ),
    );
  });

  it("un porcentaje con más de dos decimales o mayor que 100 no cierra en ningún lado", () => {
    for (const texto of ["100.001", "100.01", "abc", "1e2", ""]) {
      expect(repartoCierraEnCien([{ sucursalId: "a", porcentaje: texto }])).toBe(false);
      expect(
        repartoDelGasto(
          [{ concepto: "neto:21", importe: importeDesdeTexto(ARS, "10.00") }],
          [{ sucursalId: "a", porcentaje: texto }],
        ).ok,
      ).toBe(false);
    }
    expect(repartoCierraEnCien([{ sucursalId: "a", porcentaje: "100" }])).toBe(true);
    expect(
      repartoDelGasto(
        [{ concepto: "neto:21", importe: importeDesdeTexto(ARS, "10.00") }],
        [{ sucursalId: "a", porcentaje: "100" }],
      ).ok,
    ).toBe(true);
  });
});
