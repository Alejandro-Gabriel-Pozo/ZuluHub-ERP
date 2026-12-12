import { beforeEach, describe, expect, it, vi } from "vitest";
import { err, ok } from "../../src/primitivas/resultado/resultado";

/**
 * Los botones de «Tipos de habitación» y «Habitaciones» (Reservas): cada uno sale activo solo si `permisosDelActor` (el mismo cálculo que el guard) incluye SU acción. Previene: ofrecer un botón a
 * quien el servidor va a rechazar (un operador que solo mira), con el módulo en desarrollo o apagado, o si no se pudieron leer los permisos («todo nace cerrado»). Es solo una ayuda: la acción
 * vuelve a pasar por el guard.
 */
vi.mock("server-only", () => ({}));
const mundo = vi.hoisted((): { permisos: unknown; fallan: boolean } => ({
  permisos: null,
  fallan: false,
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        mundo.fallan
          ? Promise.reject(new Error("la base no responde"))
          : Promise.resolve(mundo.permisos),
    }),
  },
}));
const RUTA = "../../apps/web/servidor/ofertas-de-reservas";
const ofertas = async (): Promise<Record<string, boolean>> => {
  const modulo = (await import(/* @vite-ignore */ RUTA)) as {
    ofertasDeReservas: (contexto: never) => Promise<Record<string, boolean>>;
  };
  return modulo.ofertasDeReservas({ empresaId: "e-1" } as never);
};
const conPermisos = (acciones: string[], activos: string[] = ["reservas"]) => {
  mundo.permisos = ok({
    acciones,
    modulos: { activos, enSoloLectura: [] },
    funcionesEncendidas: [],
  });
};
const NINGUNA = {
  crearTipo: false,
  editarTipo: false,
  desactivarTipo: false,
  reactivarTipo: false,
  crearHabitacion: false,
  editarHabitacion: false,
  darDeBajaHabitacion: false,
  reactivarHabitacion: false,
  crearBloqueo: false,
  levantarBloqueo: false,
};
beforeEach(() => {
  mundo.fallan = false;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("ofertasDeReservas", () => {
  it("con todas las acciones (gerente o administrador): todos los botones", async () => {
    conPermisos([
      "tipos_de_habitacion.ver",
      "tipos_de_habitacion.crear",
      "tipos_de_habitacion.editar",
      "tipos_de_habitacion.desactivar",
      "tipos_de_habitacion.reactivar",
      "habitaciones.ver",
      "habitaciones.crear",
      "habitaciones.editar",
      "habitaciones.dar_de_baja",
      "habitaciones.reactivar",
      "bloqueos.ver",
      "bloqueos.crear",
      "bloqueos.levantar",
    ]);
    expect(await ofertas()).toEqual({
      crearTipo: true,
      editarTipo: true,
      desactivarTipo: true,
      reactivarTipo: true,
      crearHabitacion: true,
      editarHabitacion: true,
      darDeBajaHabitacion: true,
      reactivarHabitacion: true,
      crearBloqueo: true,
      levantarBloqueo: true,
    });
  });

  it("cada botón cuelga de SU acción", async () => {
    conPermisos(["tipos_de_habitacion.ver", "habitaciones.ver", "habitaciones.dar_de_baja"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, darDeBajaHabitacion: true });
    conPermisos(["tipos_de_habitacion.editar"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, editarTipo: true });
  });

  it("solo con ver (un operador), con el módulo en desarrollo o sin permisos leídos: ninguno", async () => {
    conPermisos(["tipos_de_habitacion.ver", "habitaciones.ver"]);
    expect(await ofertas()).toEqual(NINGUNA);
    conPermisos([], []);
    expect(await ofertas()).toEqual(NINGUNA);
    mundo.permisos = err("SIN_PERMISO");
    expect(await ofertas()).toEqual(NINGUNA);
    mundo.fallan = true;
    expect(await ofertas()).toEqual(NINGUNA);
  });
});

describe("pantallasVisiblesDeReservas (las pestañas)", () => {
  const pantallas = async (): Promise<Record<string, boolean>> => {
    const modulo = (await import(/* @vite-ignore */ RUTA)) as {
      pantallasVisiblesDeReservas: (contexto: never) => Promise<Record<string, boolean>>;
    };
    return modulo.pantallasVisiblesDeReservas({ empresaId: "e-1" } as never);
  };

  it("cada pestaña cuelga del «ver» de su pantalla", async () => {
    conPermisos(["tipos_de_habitacion.ver", "habitaciones.ver"]);
    expect(await pantallas()).toEqual({ tipos: true, habitaciones: true });
    conPermisos(["habitaciones.ver"]);
    expect(await pantallas()).toEqual({ tipos: false, habitaciones: true });
    conPermisos(["tipos_de_habitacion.editar"]);
    expect(await pantallas()).toEqual({ tipos: false, habitaciones: false });
  });

  it("sin permisos leídos, o con el módulo apagado: ninguna (cierra)", async () => {
    conPermisos([], []);
    expect(await pantallas()).toEqual({ tipos: false, habitaciones: false });
    mundo.permisos = err("SIN_PERMISO");
    expect(await pantallas()).toEqual({ tipos: false, habitaciones: false });
    mundo.fallan = true;
    expect(await pantallas()).toEqual({ tipos: false, habitaciones: false });
  });
});
