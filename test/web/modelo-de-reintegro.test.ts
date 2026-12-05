import { describe, expect, it } from "vitest";
import { MEDIOS_PARA_ELEGIR } from "../../apps/web/ui/plantillas/compras/pago/modelo-de-pago";
import {
  MEDIOS_DEL_REINTEGRO,
  creditoDelValor,
  esUnMedioDelReintegro,
  opcionesDeCredito,
  reintegroListo,
  valorDelCredito,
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
const completo = {
  credito: valorDelCredito(anticipo),
  medio: "TRANSFERENCIA",
  importe: "30000.00",
  fecha: "2026-12-05",
  motivo: "El proveedor devolvió el anticipo",
};

describe("los medios del reintegro", () => {
  it("son los de un pago menos el efectivo (el efectivo espera a Caja)", () => {
    expect(MEDIOS_DEL_REINTEGRO).toEqual(MEDIOS_PARA_ELEGIR.filter((m) => m !== "EFECTIVO"));
    expect(esUnMedioDelReintegro("EFECTIVO")).toBe(false);
    for (const m of MEDIOS_DEL_REINTEGRO) expect(esUnMedioDelReintegro(m)).toBe(true);
    for (const malo of ["", "efectivo", "CHEQUE", "TRANSFERENCIA "]) {
      expect(esUnMedioDelReintegro(malo)).toBe(false);
    }
  });
});

describe("el saldo elegido viaja como tipo:id:orden", () => {
  it("se escribe y se lee igual (los tipos son los del dominio)", () => {
    expect(["PAGO_A_CUENTA", "NOTA_DE_CREDITO"]).toEqual([...TIPOS_DE_CREDITO]);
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
      `AJUSTE_DE_SALDO:${ID}:1`,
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
    expect(reintegroListo(completo, creditos)).toBe(true);
    expect(reintegroListo({ ...completo, credito: valorDelCredito(nota) }, creditos)).toBe(true);
  });

  it("falta algo, o es efectivo, o el saldo no es de los que se ofrecen: no se puede enviar", () => {
    for (const cambio of [
      { credito: "" },
      { credito: `PAGO_A_CUENTA:${otro}:1` },
      { medio: "" },
      { medio: "EFECTIVO" },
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
      expect(reintegroListo({ ...completo, ...cambio }, creditos), JSON.stringify(cambio)).toBe(
        false,
      );
    }
    expect(reintegroListo(completo, [])).toBe(false);
  });

  it("no compara contra lo abierto: eso lo decide el servidor (pedir de más devuelve el genérico)", () => {
    expect(reintegroListo({ ...completo, importe: "80000.00" }, creditos)).toBe(true);
  });
});
