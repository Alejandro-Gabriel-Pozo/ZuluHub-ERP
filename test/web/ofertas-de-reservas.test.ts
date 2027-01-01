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
  editarTiposDeEmpresa: false,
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
  crearArmado: false,
  editarArmado: false,
  desactivarArmado: false,
  reactivarArmado: false,
  crearCama: false,
  editarCama: false,
  desactivarCama: false,
  reactivarCama: false,
  crearReserva: false,
  registrarEntrada: false,
  registrarSalida: false,
  habilitarConsumos: false,
  noSePresento: false,
  cancelarEstadia: false,
  deshacerEstadia: false,
  editarEstadia: false,
  crearCliente: false,
  verClientes: false,
  editarCliente: false,
  verCuenta: false,
  reprogramarEstadia: false,
  ajustarPrecio: false,
  copiarPrecio: false,
  darCortesia: false,
  crearTarifa: false,
  editarTarifa: false,
  pausarTarifa: false,
  reactivarTarifa: false,
};
beforeEach(() => {
  mundo.fallan = false;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("ofertasDeReservas", () => {
  it("con todas las acciones (gerente o administrador): todos los botones", async () => {
    conPermisos([
      "tipos_de_habitacion.ver",
      "tipos_de_empresa.editar",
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
      "armados.ver",
      "armados.crear",
      "armados.editar",
      "armados.desactivar",
      "armados.reactivar",
      "camas.ver",
      "camas.crear",
      "camas.editar",
      "camas.desactivar",
      "camas.reactivar",
      "estadias.crear",
      "estadias.registrar_entrada",
      "estadias.registrar_salida",
      "estadias.marcar_no_show",
      "estadias.cancelar",
      "estadias.deshacer",
      "estadias.editar",
      "estadias.reprogramar",
      "partes.ver",
      "partes.crear",
      "partes.editar",
      "folios.ver",
      "tarifas.ver",
      "tarifas.crear",
      "tarifas.editar",
      "tarifas.pausar",
      "tarifas.reactivar",
      "estadias.ajustar_precio",
      "estadias.pactar_precio",
      "estadias.dar_cortesia",
      "estadias.habilitar_consumos",
    ]);
    expect(await ofertas()).toEqual({
      editarTiposDeEmpresa: true,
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
      crearArmado: true,
      editarArmado: true,
      desactivarArmado: true,
      reactivarArmado: true,
      crearCama: true,
      editarCama: true,
      desactivarCama: true,
      reactivarCama: true,
      crearReserva: true,
      registrarEntrada: true,
      registrarSalida: true,
      habilitarConsumos: true,
      noSePresento: true,
      cancelarEstadia: true,
      deshacerEstadia: true,
      editarEstadia: true,
      crearCliente: true,
      verClientes: true,
      editarCliente: true,
      verCuenta: true,
      reprogramarEstadia: true,
      ajustarPrecio: true,
      copiarPrecio: true,
      darCortesia: true,
      crearTarifa: true,
      editarTarifa: true,
      pausarTarifa: true,
      reactivarTarifa: true,
    });
  });

  it("«Reprogramar» cuelga de SU acción (`estadias.reprogramar`), no de editar (DEC-RES-049)", async () => {
    conPermisos(["estadias.reprogramar"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, reprogramarEstadia: true });
    conPermisos(["estadias.editar"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, editarEstadia: true });
  });

  it("cada botón cuelga de SU acción", async () => {
    conPermisos(["tipos_de_habitacion.ver", "habitaciones.ver", "habitaciones.dar_de_baja"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, darDeBajaHabitacion: true });
    conPermisos(["tipos_de_habitacion.editar"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, editarTipo: true });
    conPermisos(["armados.ver", "armados.desactivar", "camas.reactivar"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, desactivarArmado: true, reactivarCama: true });
    conPermisos(["estadias.crear"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, crearReserva: true });
    conPermisos(["estadias.registrar_entrada"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, registrarEntrada: true });
    conPermisos(["estadias.registrar_salida"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, registrarSalida: true });
    conPermisos(["estadias.marcar_no_show"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, noSePresento: true });
    conPermisos(["estadias.cancelar"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, cancelarEstadia: true });
    conPermisos(["estadias.editar"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, editarEstadia: true });
  });

  it("«crear cliente» cuelga del permiso de Clientes (`partes.crear`) con su módulo activo, no del de Reservas (DEC-RES-048)", async () => {
    conPermisos(["partes.ver"], ["reservas", "clientes"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, verClientes: true });
    conPermisos(["partes.crear"], ["reservas", "clientes"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, crearCliente: true });
    conPermisos(["estadias.editar", "partes.crear"], ["reservas", "clientes"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, editarEstadia: true, crearCliente: true });
    conPermisos(["estadias.editar"], ["reservas", "clientes"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, editarEstadia: true });
    conPermisos(["partes.editar"], ["reservas", "clientes"]);
    expect(await ofertas()).toEqual({ ...NINGUNA, editarCliente: true });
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
  const NINGUNA_PANTALLA = {
    tipos: false,
    habitaciones: false,
    armados: false,
    camas: false,
    tarifas: false,
    cortesias: false,
    sinPrecio: false,
    cuentasAbiertas: false,
  };
  const pantallas = async (): Promise<Record<string, boolean>> => {
    const modulo = (await import(/* @vite-ignore */ RUTA)) as {
      pantallasVisiblesDeReservas: (contexto: never) => Promise<Record<string, boolean>>;
    };
    return modulo.pantallasVisiblesDeReservas({ empresaId: "e-1" } as never);
  };

  it("cada pestaña cuelga del «ver» de su pantalla", async () => {
    conPermisos([
      "tipos_de_habitacion.ver",
      "habitaciones.ver",
      "armados.ver",
      "camas.ver",
      "tarifas.ver",
      "estadias.dar_cortesia",
      "estadias.pactar_precio",
      "folios.ver",
    ]);
    expect(await pantallas()).toEqual({
      ...NINGUNA_PANTALLA,
      tipos: true,
      habitaciones: true,
      armados: true,
      camas: true,
      tarifas: true,
      cortesias: true,
      sinPrecio: true,
      cuentasAbiertas: true,
    });
    conPermisos(["habitaciones.ver"]);
    expect(await pantallas()).toEqual({ ...NINGUNA_PANTALLA, habitaciones: true });
    conPermisos(["camas.ver"]);
    expect(await pantallas()).toEqual({ ...NINGUNA_PANTALLA, camas: true });
    conPermisos(["tipos_de_habitacion.editar", "armados.crear"]);
    expect(await pantallas()).toEqual(NINGUNA_PANTALLA);
  });

  it("sin permisos leídos, o con el módulo apagado: ninguna (cierra)", async () => {
    conPermisos([], []);
    expect(await pantallas()).toEqual(NINGUNA_PANTALLA);
    mundo.permisos = err("SIN_PERMISO");
    expect(await pantallas()).toEqual(NINGUNA_PANTALLA);
    mundo.fallan = true;
    expect(await pantallas()).toEqual(NINGUNA_PANTALLA);
  });
});
