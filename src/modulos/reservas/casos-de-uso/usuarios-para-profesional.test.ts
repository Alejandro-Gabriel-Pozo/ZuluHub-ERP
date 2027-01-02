import { describe, expect, it } from "vitest";
import { usuariosParaElegir } from "./usuarios-para-profesional";

const miembro = (personaId: string, nombre: string | null, activo = true) =>
  ({
    membresia: { personaId, activo, rol: "OPERADOR" },
    email: `${personaId}@ejemplo.test`,
    nombreParaMostrar: nombre,
  }) as unknown as Parameters<typeof usuariosParaElegir>[0][number];

const LISTA = [
  miembro("c", "Sol"),
  miembro("a", "Ana"),
  miembro("b", "sol "),
  miembro("d", null),
  miembro("e", "Ana", false),
];

describe("usuarios para vincular a un profesional", () => {
  it("solo los vigentes, por nombre; con un nombre único no sale ningún otro dato", () => {
    const lista = usuariosParaElegir(LISTA, true);
    expect(lista.map((u) => u.personaId)).toEqual(["d", "a", "b", "c"]);
    expect(lista[1]).toEqual({
      personaId: "a",
      nombre: "Ana",
      correo: null,
      rol: null,
      numero: null,
    });
  });

  it("nombre repetido o sin cargar: el correo, si quien mira ya lo ve en «Usuarios»", () => {
    const lista = usuariosParaElegir(LISTA, true);
    expect(lista.map((u) => u.correo)).toEqual([
      "d@ejemplo.test",
      null,
      "b@ejemplo.test",
      "c@ejemplo.test",
    ]);
  });

  it("sin ese permiso, nunca el correo: rol y número", () => {
    const lista = usuariosParaElegir(LISTA, false);
    expect(lista.every((u) => u.correo === null)).toBe(true);
    expect(lista.map((u) => [u.rol, u.numero])).toEqual([
      ["OPERADOR", 1],
      [null, null],
      ["OPERADOR", 1],
      ["OPERADOR", 2],
    ]);
  });
});
