import { describe, expect, it } from "vitest";
import { armarLaFichaDeRol } from "../../apps/web/ui/plantillas/roles/modelo-de-roles";

/** La ficha de un rol no dibuja los módulos que la empresa no tiene, y no pierde lo que el rol ya traía de ellos. */
const modulo = (nombre: string, accion: string, enElPlan = true) => ({
  modulo: nombre,
  enElPlan,
  acciones: [{ accion, piso: null }],
});
const ficha = (visibles?: ReadonlySet<string>) =>
  armarLaFichaDeRol(
    {
      nombre: "Encargado",
      activo: true,
      acciones: ["ventas.ver", "mesas.ver"],
    } as unknown as Parameters<typeof armarLaFichaDeRol>[0],
    [modulo("salon", "mesas.ver"), modulo("ventas", "ventas.ver")],
    {},
    { editar: true },
    visibles,
  );

describe("roles según los módulos", () => {
  it("oculta el módulo que la empresa no tiene y conserva su permiso entre lo marcado", () => {
    const sinSalon = ficha(new Set(["ventas"]));
    expect(sinSalon.queHace.grupos.map((g) => g.modulo)).toEqual(["ventas"]);
    expect([...sinSalon.queHace.marcadas].sort()).toEqual(["mesas.ver", "ventas.ver"]);
  });

  it("con el módulo, se ve; sin decir cuáles hay, se ven todos", () => {
    const grupos = (v?: ReadonlySet<string>) => ficha(v).queHace.grupos.map((g) => g.modulo);
    expect(grupos(new Set(["ventas", "salon"]))).toEqual(["salon", "ventas"]);
    expect(grupos()).toEqual(["salon", "ventas"]);
  });
});
