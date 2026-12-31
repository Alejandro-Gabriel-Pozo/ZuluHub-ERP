import { describe, expect, it } from "vitest";
import { MEDIOS_PARA_ELEGIR } from "../../apps/web/ui/plantillas/compras/pago/modelo-de-pago";
import {
  MEDIOS_DEL_REINTEGRO,
  creditoDelValor,
  mediosOfrecidos,
  opcionesDeCredito,
  reintegroListo,
  valorDelCredito,
  type CajaParaElegir,
  type CreditoParaElegir,
} from "../../apps/web/ui/plantillas/compras/cuenta/modelo-de-reintegro";
import { TIPOS_DE_CREDITO } from "../../src/modulos/compras/publico";

const ID = "11111111-1111-4111-8111-111111111111";
const otro = "22222222-2222-4222-8222-222222222222";
const anticipo: CreditoParaElegir = {
  tipo: "PAGO_A_CUENTA",
  id: ID,
  orden: 1,
  fecha: "2026-11-10",
  importe: "100000.00",
  abierto: "70000.00",
};
const nota: CreditoParaElegir = {
  tipo: "NOTA_DE_CREDITO",
  id: otro,
  orden: 1,
  fecha: "2026-11-20",
  importe: "605.00",
  abierto: "605.00",
};
const CAJA: CajaParaElegir = { cajaId: "33333333-3333-4333-8333-333333333333", nombre: "Caja 1" };
const completo = {
  credito: valorDelCredito(anticipo),
  medio: "TRANSFERENCIA",
  caja: "",
  importe: "30000.00",
  fecha: "2026-12-05",
  motivo: "El proveedor devolvió el anticipo",
};

describe("los medios del reintegro", () => {
  it("son los de un pago; el efectivo solo se ofrece si hay una caja abierta adonde entre la plata", () => {
    expect(MEDIOS_DEL_REINTEGRO).toEqual(MEDIOS_PARA_ELEGIR);
    expect(MEDIOS_DEL_REINTEGRO).toContain("EFECTIVO");
    expect(mediosOfrecidos([CAJA])).toEqual(MEDIOS_PARA_ELEGIR);
    expect(mediosOfrecidos([])).toEqual(MEDIOS_PARA_ELEGIR.filter((m) => m !== "EFECTIVO"));
    expect(mediosOfrecidos([])).not.toContain("EFECTIVO");
  });
});

describe("el saldo elegido viaja como tipo:id:orden", () => {
  it("se escribe y se lee igual (los tipos son los del dominio)", () => {
    expect(["PAGO_A_CUENTA", "NOTA_DE_CREDITO", "AJUSTE_DE_SALDO"]).toEqual([...TIPOS_DE_CREDITO]);
    expect(valorDelCredito(anticipo)).toBe(`PAGO_A_CUENTA:${ID}:1`);
    for (const c of [anticipo, nota, { ...anticipo, orden: 2 }, { ...nota, orden: 1000 }]) {
      expect(creditoDelValor(valorDelCredito(c))).toEqual({
        tipo: c.tipo,
        id: c.id,
        orden: c.orden,
      });
    }
  });

  it("lo que no tiene la forma exacta no se lee (lista de permitidos)", () => {
    for (const malo of [
      "",
      "PAGO_A_CUENTA",
      `PAGO_A_CUENTA:${ID}`,
      `PAGO_A_CUENTA:${ID}:0`,
      `PAGO_A_CUENTA:${ID}:01`,
      `PAGO_A_CUENTA:${ID}:10000`,
      `PAGO_A_CUENTA:${ID}:1:extra`,
      `AJUSTE:${ID}:1`,
      `pago_a_cuenta:${ID}:1`,
      `PAGO_A_CUENTA:no-es-un-id:1`,
      ` PAGO_A_CUENTA:${ID}:1`,
      `PAGO_A_CUENTA:${ID}:1\n`,
      "PAGO_A_CUENTA:AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA:1",
      `PAGO_A_CUENTA:${"-".repeat(36)}:1`,
    ]) {
      expect(creditoDelValor(malo), malo).toBeNull();
    }
  });
});

describe("las opciones del selector", () => {
  it("muestran la fecha y lo que queda abierto, en el orden que da el servidor", () => {
    const o = opcionesDeCredito([anticipo, nota]);
    expect(o.map((x) => x.valor)).toEqual([valorDelCredito(anticipo), valorDelCredito(nota)]);
    expect(o[0]?.etiqueta).toBe("10/11/2026 · $ 70.000,00");
    expect(o[1]?.etiqueta).toBe("20/11/2026 · $ 605,00");
    expect(opcionesDeCredito([])).toEqual([]);
  });
});

describe("el formulario está completo", () => {
  const creditos = [anticipo, nota];
  it("con saldo, medio, importe, fecha y motivo se puede enviar", () => {
    expect(reintegroListo(completo, creditos, [])).toBe(true);
    expect(reintegroListo({ ...completo, credito: valorDelCredito(nota) }, creditos, [])).toBe(
      true,
    );
  });

  it("falta algo, o es efectivo, o el saldo no es de los que se ofrecen: no se puede enviar", () => {
    for (const cambio of [
      { credito: "" },
      { credito: `PAGO_A_CUENTA:${otro}:1` },
      { medio: "" },
      { medio: "CHEQUE" },
      { importe: "" },
      { importe: "0" },
      { importe: "0.00" },
      { importe: "-5.00" },
      { importe: "abc" },
      { fecha: "" },
      { fecha: "05/12/2026" },
      { motivo: "" },
      { motivo: "   " },
    ]) {
      expect(reintegroListo({ ...completo, ...cambio }, creditos, []), JSON.stringify(cambio)).toBe(
        false,
      );
    }
    expect(reintegroListo(completo, [], [])).toBe(false);
  });

  it("con efectivo hace falta una caja de las abiertas elegida; sin cajas abiertas el efectivo no se puede enviar", () => {
    const conEfectivo = { ...completo, medio: "EFECTIVO" };
    expect(reintegroListo(conEfectivo, creditos, [])).toBe(false);
    expect(reintegroListo({ ...conEfectivo, caja: CAJA.cajaId }, creditos, [])).toBe(false);
    expect(reintegroListo(conEfectivo, creditos, [CAJA])).toBe(false);
    expect(reintegroListo({ ...conEfectivo, caja: "otra" }, creditos, [CAJA])).toBe(false);
    expect(reintegroListo({ ...conEfectivo, caja: CAJA.cajaId }, creditos, [CAJA])).toBe(true);
    // Con otro medio la caja no se pide.
    expect(reintegroListo(completo, creditos, [CAJA])).toBe(true);
  });

  it("no compara contra lo abierto: eso lo decide el servidor (pedir de más devuelve el genérico)", () => {
    expect(reintegroListo({ ...completo, importe: "80000.00" }, creditos, [])).toBe(true);
  });
});
