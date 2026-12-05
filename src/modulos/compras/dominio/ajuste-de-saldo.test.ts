import { describe, expect, it } from "vitest";
import {
  claveDelEspejoDelAjuste,
  idDelAjusteDeSaldo,
  leerAjusteDeSaldo,
  type AjustePedido,
} from "./ajuste-de-saldo";

const UNA = "11111111-1111-4111-8111-111111111111";
const OTRA = "22222222-2222-4222-8222-222222222222";
const bueno = {
  direccion: "DEBEMOS_MAS",
  importe: "1000.00",
  motivo: "Diferencia de inventario",
};

const leido = (valor: unknown): AjustePedido => {
  const r = leerAjusteDeSaldo(valor);
  if (!r.ok) throw new Error(`se esperaba ok y vino ${r.error}`);
  return r.valor;
};
const error = (valor: unknown): string => {
  const r = leerAjusteDeSaldo(valor);
  if (r.ok) throw new Error("se esperaba un error");
  return r.error;
};

describe("leer el pedido de un ajuste de saldo", () => {
  it("lee la dirección, el importe en centavos, el motivo y, sin reparto, «sin sucursal»", () => {
    expect(leido(bueno)).toEqual({
      direccion: "DEBEMOS_MAS",
      importe: 100000n,
      motivo: "Diferencia de inventario",
      porcentajes: null,
    });
    expect(leido({ ...bueno, direccion: "DEBEMOS_MENOS", importe: "0.01" })).toMatchObject({
      direccion: "DEBEMOS_MENOS",
      importe: 1n,
    });
    expect(leido({ ...bueno, importe: "999999999.99" }).importe).toBe(99_999_999_999n);
  });

  it("el motivo es siempre obligatorio: vacío, en blanco, sin una letra o de otro tipo es MOTIVO_REQUERIDO", () => {
    for (const motivo of [undefined, null, "", "   ", "...", "123", 5, {}, "uno\ndos"]) {
      expect(error({ ...bueno, motivo })).toBe("MOTIVO_REQUERIDO");
    }
  });

  it("solo pasa lo declarado: la dirección, el importe y el reparto fuera de la lista se rechazan", () => {
    for (const direccion of [undefined, null, "", "MAS", "debemos_mas", "DEBEMOS_MAS ", 1]) {
      expect(error({ ...bueno, direccion })).toBe("AJUSTE_INVALIDO");
    }
    for (const importe of [
      undefined,
      null,
      "",
      "0",
      "0.00",
      "-1.00",
      "1e3",
      "abc",
      "1.005",
      "1,50",
      "1000000000.00",
      10,
      100n,
    ]) {
      expect(error({ ...bueno, importe })).toBe("AJUSTE_INVALIDO");
    }
    for (const valor of [undefined, null, "texto", 5, []]) {
      expect(error(valor)).toBe("AJUSTE_INVALIDO");
    }
  });

  it("el reparto es el de un gasto: porcentaje a mano, suma 100, sin repetir; sale en el orden del libro y «sin sucursal» solo y al 100 %", () => {
    expect(
      leido({
        ...bueno,
        reparto: [
          { sucursalId: OTRA, porcentaje: "33.34" },
          { sucursalId: UNA, porcentaje: "66.66" },
        ],
      }).porcentajes,
    ).toEqual([
      { sucursalId: UNA, porcentaje: "66.66" },
      { sucursalId: OTRA, porcentaje: "33.34" },
    ]);
    expect(
      leido({ ...bueno, reparto: [{ sucursalId: null, porcentaje: "100" }] }).porcentajes,
    ).toEqual([{ sucursalId: null, porcentaje: "100.00" }]);
    expect(leido({ ...bueno, reparto: null }).porcentajes).toBeNull();
    for (const reparto of [
      [],
      "x",
      [{ sucursalId: UNA, porcentaje: "99.99" }],
      [{ sucursalId: UNA, porcentaje: "100.5" }],
      [
        { sucursalId: UNA, porcentaje: "50" },
        { sucursalId: UNA, porcentaje: "50" },
      ],
      [
        { sucursalId: null, porcentaje: "50" },
        { sucursalId: UNA, porcentaje: "50" },
      ],
      [{ sucursalId: "no-es-uuid", porcentaje: "100" }],
      [{ sucursalId: UNA, porcentaje: 100 }],
      Array.from({ length: 21 }, (_, i) => ({
        sucursalId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
        porcentaje: "5",
      })),
    ]) {
      expect(error({ ...bueno, reparto })).toBe("AJUSTE_INVALIDO");
    }
  });
});

describe("las claves del ajuste", () => {
  it("son deterministas, canónicas y distintas entre el asiento y su espejo", () => {
    expect(idDelAjusteDeSaldo(UNA)).toBe(idDelAjusteDeSaldo(UNA));
    expect(idDelAjusteDeSaldo(UNA)).not.toBe(idDelAjusteDeSaldo(OTRA));
    expect(idDelAjusteDeSaldo(UNA)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(claveDelEspejoDelAjuste(UNA)).toBe(claveDelEspejoDelAjuste(UNA));
    expect(claveDelEspejoDelAjuste(UNA)).not.toBe(claveDelEspejoDelAjuste(OTRA));
    expect(claveDelEspejoDelAjuste(UNA)).not.toBe(idDelAjusteDeSaldo(UNA));
  });
});
