import { describe, expect, it } from "vitest";
import { texto } from "./vocabulario";

/** El aviso de señas apagadas dice qué permiso pedir (DEC-PAN-138). Previene: que mande a buscar a un rol cuando el permiso se le puede dar a otro. */
describe("el aviso de señas apagadas", () => {
  it("nombra el permiso como figura en «Roles», dice dónde se enciende y que el cobro al salir sigue", () => {
    const aviso = texto({}, "reservas.error.senas_apagadas");
    expect(aviso).toContain(`«${texto({}, "roles.accion.reservas.configurar_cobro_de_senas")}»`);
    expect(aviso).toContain("Cuenta → Configuración");
    expect(aviso).toContain("se puede cobrar al salir");
    expect(aviso).not.toContain("gerente");
    expect(aviso.length).toBeLessThanOrEqual(200);
  });
});
