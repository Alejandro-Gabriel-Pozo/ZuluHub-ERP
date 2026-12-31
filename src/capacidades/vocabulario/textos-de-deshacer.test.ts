import { describe, expect, it } from "vitest";
import { TEXTOS_DE_ACCIONES_DE_ESTADIAS } from "./textos-de-acciones-de-estadias";
import { TEXTOS_DE_BLOQUEO_CON_RESERVAS } from "./textos-de-bloqueo-con-reservas";
import { TEXTOS_DE_DESHACER } from "./textos-de-deshacer";

const todos = [
  ...Object.values(TEXTOS_DE_DESHACER),
  ...Object.values(TEXTOS_DE_BLOQUEO_CON_RESERVAS),
].map((t) => t.porDefecto as string);

describe("a quién mandan los avisos de Reservas", () => {
  it("nunca a «gerencia» ni a «administración» (dueño, 26/12: «Avisale a un administrador»)", () => {
    for (const texto of todos) expect(texto).not.toMatch(/gerencia|administración/i);
  });

  it("el que pide un permiso lo nombra igual que en Roles", () => {
    const nombre = TEXTOS_DE_ACCIONES_DE_ESTADIAS["roles.accion.estadias.deshacer"].porDefecto;
    expect(TEXTOS_DE_DESHACER["reservas.error.deshacer_con_permiso"].porDefecto).toContain(
      `«${nombre}»`,
    );
  });
});
