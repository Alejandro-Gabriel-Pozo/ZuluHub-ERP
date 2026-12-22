import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MODULO_DE_RESERVAS } from "../../src/capacidades/modulos/catalogo-reservas";

/**
 * Reservas no se enciende mientras la salida anticipada solo sepa «cobrar sin devolver» (dueño, 22/12/2026: «dejala como requisito obligatorio antes de encender Reservas»). La deuda se
 * cierra cuando existan la política configurable por empresa y devolver o dejar saldo a favor (M1/M2). Previene: que se abra el módulo y un hotel no pueda devolverle a un huésped que se va
 * antes. No ve: que quien borre la entrada de verdad haya construido la política (lo revisa quien lee el PR).
 */
const DEUDA = "reservas--salida-anticipada-sin-politica";

function problemas(estado: string, registro: readonly Readonly<{ id: string }>[]): string[] {
  return estado !== "en_desarrollo" && registro.some((d) => d.id === DEUDA)
    ? ["Reservas no puede salir de en_desarrollo con la política de salida anticipada pendiente"]
    : [];
}

const registro = JSON.parse(
  readFileSync(join(import.meta.dirname, "../../arquitectura/deuda/registro.json"), "utf8"),
) as readonly { id: string }[];

describe("Reservas no se enciende sin la política de salida anticipada", () => {
  it("el módulo real cumple", () => {
    expect(problemas(MODULO_DE_RESERVAS.estado, registro)).toEqual([]);
  });

  it("violación inyectada: encender el módulo con la deuda abierta se detecta", () => {
    expect(problemas("disponible", [{ id: DEUDA }])).toHaveLength(1);
    expect(problemas("disponible", [])).toEqual([]);
    expect(problemas("en_desarrollo", [{ id: DEUDA }])).toEqual([]);
  });
});
