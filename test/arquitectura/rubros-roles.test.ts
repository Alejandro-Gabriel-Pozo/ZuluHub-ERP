import { describe, expect, it } from "vitest";
import { armarLaFichaDeRol } from "../../apps/web/ui/plantillas/roles/modelo-de-roles";

/** La ficha de un rol no dibuja los módulos apagados, y nunca esconde un permiso tildado que se puede sacar. */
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

const rolSinSalon = (visibles?: ReadonlySet<string>) =>
  armarLaFichaDeRol(
    { nombre: "Cajero", activo: true, acciones: ["ventas.ver"] } as unknown as Parameters<
      typeof armarLaFichaDeRol
    >[0],
    [modulo("salon", "mesas.ver"), modulo("ventas", "ventas.ver")],
    {},
    { editar: true },
    visibles,
  );

describe("roles según los módulos", () => {
  const sinSalon = new Set(["ventas"]);

  it("un módulo apagado del que el rol no tiene nada no se dibuja ni viaja", () => {
    const { grupos, marcadas } = rolSinSalon(sinSalon).queHace;
    expect(grupos.map((g) => g.modulo)).toEqual(["ventas"]);
    expect([...marcadas]).toEqual(["ventas.ver"]);
  });

  it("si el rol tiene algo tildado de un módulo apagado, se ve para poder sacarlo", () => {
    const { grupos } = ficha(sinSalon).queHace;
    expect(grupos.map((g) => g.modulo)).toEqual(["salon", "ventas"]);
  });

  it("lo que está fuera del plan se sigue viendo, apagado y con su nota", () => {
    const fuera = armarLaFichaDeRol(
      { nombre: "Cajero", activo: true, acciones: [] } as unknown as Parameters<
        typeof armarLaFichaDeRol
      >[0],
      [modulo("salon", "mesas.ver", false)],
      {},
      { editar: true },
      sinSalon,
    );
    expect(fuera.queHace.grupos[0]?.opciones[0]).toMatchObject({ deshabilitada: true });
  });

  it("con el módulo, se ve; sin decir cuáles hay, se ven todos", () => {
    const grupos = (v?: ReadonlySet<string>) => rolSinSalon(v).queHace.grupos.map((g) => g.modulo);
    expect(grupos(new Set(["ventas", "salon"]))).toEqual(["salon", "ventas"]);
    expect(grupos()).toEqual(["salon", "ventas"]);
  });
});
