import { describe, expect, it } from "vitest";
import {
  mensajesDeImpedimento,
  ofreceAnonimizar,
  opcionesDeMotivo,
} from "../../apps/web/ui/plantillas/clientes/modelo-de-anonimizar";
import { textosDeAnonimizar } from "../../apps/web/ui/plantillas/clientes/textos-de-anonimizar";
import {
  MOTIVOS_DE_ANONIMIZACION,
  MOTIVOS_DE_IMPEDIMENTO,
} from "../../src/modulos/clientes/publico";

/**
 * El modelo de «Anonimizar» (DEC-CLI-001): los motivos salen de la lista cerrada del dominio (no se copian), un mensaje por motivo de impedimento y sin códigos internos, y el botón solo se ofrece
 * con todo en orden. Previene: una lista de motivos copiada que se desfasa del dominio, un código interno a la vista y un botón ofrecido sin el permiso o sin las fuentes de impedimento.
 */
const T = textosDeAnonimizar({});

describe("opcionesDeMotivo", () => {
  it("ofrece cada motivo del dominio con su texto aprobado, en el orden de la lista cerrada", () => {
    expect(opcionesDeMotivo(MOTIVOS_DE_ANONIMIZACION, T)).toEqual([
      { valor: "PEDIDO_DEL_TITULAR", etiqueta: "Pedido del titular" },
      { valor: "BAJA_DE_EMPRESA", etiqueta: "Baja de la empresa" },
    ]);
  });
  it("un motivo sin texto aprobado no se ofrece (no se inventa ninguno)", () => {
    expect(opcionesDeMotivo(["PEDIDO_DEL_TITULAR", "NUEVO", "toString"], T)).toEqual([
      { valor: "PEDIDO_DEL_TITULAR", etiqueta: "Pedido del titular" },
    ]);
    expect(opcionesDeMotivo([], T)).toEqual([]);
  });
});

describe("mensajesDeImpedimento", () => {
  it("un mensaje por motivo del dominio, con el texto aprobado y sin ningún código interno", () => {
    const todos = mensajesDeImpedimento(MOTIVOS_DE_IMPEDIMENTO, T);
    expect(todos).toEqual([
      "Tiene saldo distinto de cero.",
      "Tiene una cuenta corriente.",
      "Tiene operaciones pendientes.",
    ]);
    for (const mensaje of todos) expect(mensaje).not.toMatch(/[A-Z]{3,}_[A-Z_]+/);
  });
  it("no repite y respeta el orden en que llegan; un motivo desconocido sale como el genérico aprobado, nunca como el código", () => {
    expect(
      mensajesDeImpedimento(["OPERACIONES_PENDIENTES", "ALGO_NUEVO", "SALDO_DISTINTO_DE_CERO"], T),
    ).toEqual(["Tiene operaciones pendientes.", "Tiene saldo distinto de cero."]);
    expect(mensajesDeImpedimento([], T)).toEqual([]);
  });
});

describe("ofreceAnonimizar", () => {
  const BIEN = { puede: true, anonimizada: false, disponible: true } as const;
  it("solo con permiso, persona no anonimizada y todas las fuentes registradas", () => {
    expect(ofreceAnonimizar(BIEN)).toBe(true);
    expect(ofreceAnonimizar({ ...BIEN, puede: false })).toBe(false);
    expect(ofreceAnonimizar({ ...BIEN, anonimizada: true })).toBe(false);
    expect(ofreceAnonimizar({ ...BIEN, disponible: false })).toBe(false);
  });
  it("lo que no es exactamente verdadero o falso cierra", () => {
    expect(ofreceAnonimizar({ puede: undefined, anonimizada: false, disponible: true })).toBe(
      false,
    );
    expect(ofreceAnonimizar({ puede: true, anonimizada: undefined, disponible: true })).toBe(false);
    expect(ofreceAnonimizar({ puede: true, anonimizada: false, disponible: undefined })).toBe(
      false,
    );
  });
});
