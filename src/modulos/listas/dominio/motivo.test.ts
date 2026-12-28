import { describe, expect, it } from "vitest";
import {
  LARGO_MAXIMO_DEL_TEXTO_DE_MOTIVO,
  TIPOS_DE_MOTIVO,
  listaDeMotivosDesdeTexto,
  textoDeMotivoDesdeTexto,
  tipoDeMotivoDesdeTexto,
  type ListaDeMotivos,
} from "./motivo";

/**
 * Las reglas del motivo de una empresa (0290): qué lista, qué tipo y qué texto se permiten. Previene: un motivo en una lista que no existe, un tipo de otra
 * lista (cambia lo que el motivo HACE) o un texto que la base después rechaza. La base repite los tipos: eso lo compara la prueba de integración.
 */
const LISTAS = Object.keys(TIPOS_DE_MOTIVO) as ListaDeMotivos[];

describe("las listas de motivos", () => {
  it("son estas cuatro, cada una con sus tipos", () => {
    expect(TIPOS_DE_MOTIVO).toEqual({
      ANULAR_ENVIADO: ["CORRECCION_DE_CARGA", "NO_SE_PREPARO_O_VOLVIO", "SE_PERDIO_O_SE_CONSUMIO"],
      ANULAR_TICKET: ["CORRECCION_DE_CARGA", "VOLVIO", "SE_PERDIO"],
      CERRAR_SIN_COBRAR: ["PAGA_DESPUES", "SE_FUE_SIN_PAGAR"],
      DAR_POR_PERDIDA: ["PERDIDA"],
    });
  });

  it("acepta las declaradas y rechaza todo lo demás, también lo que hereda un objeto", () => {
    for (const lista of LISTAS) {
      expect(listaDeMotivosDesdeTexto(lista)).toEqual({ ok: true, valor: lista });
    }
    for (const otro of ["", "anular_ticket", "toString", "__proto__", null, undefined, 1]) {
      expect(listaDeMotivosDesdeTexto(otro)).toEqual({ ok: false, error: "LISTA_INVALIDA" });
    }
    // Algo que se convierte en el nombre de una lista no es un texto.
    expect(listaDeMotivosDesdeTexto(["ANULAR_TICKET"])).toEqual({
      ok: false,
      error: "LISTA_INVALIDA",
    });
  });
});

describe("el tipo de un motivo", () => {
  it("cada lista acepta los suyos", () => {
    for (const lista of LISTAS) {
      for (const tipo of TIPOS_DE_MOTIVO[lista]) {
        expect(tipoDeMotivoDesdeTexto(lista, tipo)).toEqual({ ok: true, valor: tipo });
      }
    }
  });

  it("rechaza el de otra lista y cualquier otra cosa", () => {
    for (const [lista, tipo] of [
      ["ANULAR_TICKET", "SE_PERDIO_O_SE_CONSUMIO"],
      ["DAR_POR_PERDIDA", "CORRECCION_DE_CARGA"],
      ["CERRAR_SIN_COBRAR", ""],
    ] as const) {
      expect(tipoDeMotivoDesdeTexto(lista, tipo)).toEqual({ ok: false, error: "TIPO_INVALIDO" });
    }
    expect(tipoDeMotivoDesdeTexto("DAR_POR_PERDIDA", null)).toEqual({
      ok: false,
      error: "TIPO_INVALIDO",
    });
  });
});

describe("el texto de un motivo", () => {
  const INVALIDO = { ok: false, error: "MOTIVO_TEXTO_INVALIDO" };

  it("queda en forma canónica", () => {
    expect(textoDeMotivoDesdeTexto("  Se  cayó ")).toEqual({ ok: true, valor: "Se cayó" });
  });

  it("admite hasta 60 caracteres, contados ya canónico", () => {
    expect(LARGO_MAXIMO_DEL_TEXTO_DE_MOTIVO).toBe(60);
    const justo = "a".repeat(LARGO_MAXIMO_DEL_TEXTO_DE_MOTIVO);
    expect(textoDeMotivoDesdeTexto(`  ${justo}  `)).toEqual({ ok: true, valor: justo });
    expect(textoDeMotivoDesdeTexto(`${justo}a`)).toEqual(INVALIDO);
  });

  it("rechaza vacío, en blanco, caracteres fuera de la lista y lo que no es texto", () => {
    for (const malo of ["", "   ", "Se cayó 🙂", null, undefined, 7, ["Se cayó"]]) {
      expect(textoDeMotivoDesdeTexto(malo)).toEqual(INVALIDO);
    }
  });
});
