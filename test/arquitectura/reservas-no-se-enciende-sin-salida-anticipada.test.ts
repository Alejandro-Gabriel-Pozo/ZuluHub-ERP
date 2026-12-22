import { describe, expect, it } from "vitest";
import { MODULO_DE_RESERVAS } from "../../src/capacidades/modulos/catalogo-reservas";

/**
 * REQUISITO ANTES DE ENCENDER RESERVAS (dueño, 22/12/2026; decisión de la salida anticipada en el registro): la salida anticipada hoy solo sabe «cobrar sin devolver». Faltan la política por empresa y las opciones devolver y
 * saldo a favor (solo cliente identificado), con nota de crédito si la noche ya se facturó (M1/M2 y un tramo propio). Quien lo construya cambia `POLITICA_DE_SALIDA_ANTICIPADA_CONSTRUIDA`.
 * Vive acá y no en el registro de deuda porque ese registro tiene su tope de excepciones completo. Previene: abrir el módulo y que un hotel no pueda devolverle a un huésped que se va antes.
 * No ve: que quien cambie la constante de verdad haya construido la política (lo revisa quien lee el PR).
 */
const POLITICA_DE_SALIDA_ANTICIPADA_CONSTRUIDA = false;

function problemas(estado: string, construida: boolean): string[] {
  return estado !== "en_desarrollo" && !construida
    ? ["Reservas no puede salir de en_desarrollo sin la política de salida anticipada"]
    : [];
}

describe("Reservas no se enciende sin la política de salida anticipada", () => {
  it("el módulo real cumple", () => {
    expect(problemas(MODULO_DE_RESERVAS.estado, POLITICA_DE_SALIDA_ANTICIPADA_CONSTRUIDA)).toEqual(
      [],
    );
  });

  it("violación inyectada: encender el módulo sin la política se detecta", () => {
    expect(problemas("disponible", false)).toHaveLength(1);
    expect(problemas("disponible", true)).toEqual([]);
    expect(problemas("en_desarrollo", false)).toEqual([]);
  });
});
