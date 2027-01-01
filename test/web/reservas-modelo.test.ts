import { describe, expect, it } from "vitest";
import {
  HORA_DE_ENTRADA_POR_DEFECTO,
  HORA_DE_SALIDA_POR_DEFECTO,
} from "../../src/modulos/reservas/dominio/habitaciones";
import {
  armarLasHabitaciones,
  HORAS_POR_DEFECTO,
} from "../../apps/web/ui/plantillas/reservas/modelo-de-habitaciones";
import {
  armarLosTipos,
  diaSiguiente,
  fechaDeReservas,
  resumenDeCapacidad,
  type CapacidadDeLaLista,
  type HabitacionDeLaLista,
  type OfertasDeLaPantalla,
  type TipoDeLaLista,
} from "../../apps/web/ui/plantillas/reservas/modelo-de-reservas";
import { armarLasPestanas } from "../../apps/web/ui/plantillas/reservas/modelo-de-pestanas";

/**
 * El modelo de «Tipos de habitación» y «Habitaciones» (PR-RES-1, maqueta aprobada: DEC-RES-030): qué renglón ve cada tipo y cada habitación, qué botones salen según las acciones de la persona y
 * las fechas que se ofrecen. Previene: un botón ofrecido sin la acción, un «1 adultos», una fecha en otro formato y unas horas por defecto distintas de las del dominio.
 */

const TODAS: OfertasDeLaPantalla = {
  habilitarConsumos: true,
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
  noSePresento: true,
  cancelarEstadia: true,
  editarEstadia: true,
  crearCliente: true,
  verClientes: true,
  editarCliente: true,
  verCuenta: true,
  reprogramarEstadia: true,
  deshacerEstadia: true,
};
const DOBLE: CapacidadDeLaLista = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 2,
  maximoCamasExtra: 0,
  maximoCunas: 1,
};
const tipo = (cambios: Partial<TipoDeLaLista> = {}): TipoDeLaLista => ({
  id: "t1",
  nombre: "Doble",
  encuadre: "HOSPEDAJE",
  activo: true,
  version: 3,
  capacidad: DOBLE,
  proximaCapacidad: null,
  habitaciones: 3,
  tipoDeEmpresaId: null,
  ...cambios,
});
const habitacion = (cambios: Partial<HabitacionDeLaLista> = {}): HabitacionDeLaLista => ({
  id: "h1",
  nombre: "Doble 6",
  horaEntrada: "14:00",
  horaSalida: "10:00",
  version: 2,
  dadaDeBaja: false,
  bajaProgramada: null,
  tipo: { id: "t1", nombre: "Doble" },
  proximoTipo: null,
  ...cambios,
});
const TIPOS = [
  { id: "t1", nombre: "Doble", activo: true },
  { id: "t2", nombre: "Suite", activo: true },
  { id: "t3", nombre: "Vieja", activo: false },
];

describe("resumen de la capacidad y fechas", () => {
  it("usa el singular con uno y el plural con los demás", () => {
    expect(resumenDeCapacidad(DOBLE)).toBe("2 adultos · 1 menor · 2 plazas");
    expect(resumenDeCapacidad({ ...DOBLE, maximoAdultos: 1, maximoMenores: 0, plazas: 1 })).toBe(
      "1 adulto · 0 menores · 1 plaza",
    );
  });

  it("muestra dd/mm/aaaa, cuenta el día siguiente y rechaza lo que no es una fecha", () => {
    expect(fechaDeReservas("2027-03-01")).toBe("01/03/2027");
    expect(diaSiguiente("2026-12-31")).toBe("2027-01-01");
    expect(() => diaSiguiente("31/12/2026")).toThrow(RangeError);
  });
});

describe("«Tipos de habitación»", () => {
  it("con todas las acciones: renglón, capacidad cargada para más adelante y los botones", () => {
    const lista = armarLosTipos(
      {
        hoy: "2026-12-11",
        tiposDeEmpresa: [],
        tipos: [
          tipo({
            proximaCapacidad: {
              vigenteDesde: "2027-03-01",
              capacidad: { ...DOBLE, maximoAdultos: 3 },
            },
          }),
        ],
      },
      TODAS,
    );
    expect(lista.agregar?.texto).toBe("Agregar tipo de habitación");
    expect(lista.minimoDeCapacidad).toBe("2026-12-12");
    const [fila] = lista.filas;
    expect(fila).toMatchObject({
      nombre: "Doble",
      marca: null,
      detalle: "Hospedaje · 2 adultos · 1 menor · 2 plazas · 3 habitaciones",
      proxima: "Desde el 01/03/2027: 3 adultos · 1 menor · 2 plazas",
      editar: { texto: "Editar tipo", nombre: "Doble", encuadre: "HOSPEDAJE" },
      capacidad: { titulo: "Cambiar la capacidad · Doble" },
      estado: { texto: "Desactivar", reactivar: false },
    });
    expect(fila?.capacidad?.valores.maximoAdultos).toBe("2");
  });

  it("un tipo desactivado lleva la marca y se ofrece reactivar; locación y una habitación en singular", () => {
    const [fila] = armarLosTipos(
      {
        hoy: "2026-12-11",
        tipos: [tipo({ activo: false, encuadre: "LOCACION", habitaciones: 1 })],
        tiposDeEmpresa: [],
      },
      TODAS,
    ).filas;
    expect(fila?.marca).toBe("Desactivado");
    expect(fila?.detalle).toBe("Locación · 2 adultos · 1 menor · 2 plazas · 1 habitación");
    expect(fila?.estado).toEqual({ texto: "Reactivar", reactivar: true });
  });

  it("sin acciones solo se lista: ningún botón", () => {
    const lista = armarLosTipos(
      { hoy: "2026-12-11", tipos: [tipo(), tipo({ id: "t2", activo: false })], tiposDeEmpresa: [] },
      {},
    );
    expect(lista.agregar).toBeNull();
    for (const f of lista.filas) {
      expect(f.editar).toBeNull();
      expect(f.capacidad).toBeNull();
      expect(f.estado).toBeNull();
    }
  });

  it("con desactivar y sin reactivar, el desactivado no ofrece botón de estado", () => {
    const [activo, inactivo] = armarLosTipos(
      { hoy: "2026-12-11", tipos: [tipo(), tipo({ id: "t2", activo: false })], tiposDeEmpresa: [] },
      { desactivarTipo: true },
    ).filas;
    expect(activo?.estado?.reactivar).toBe(false);
    expect(inactivo?.estado).toBeNull();
  });
});

describe("«Habitaciones»", () => {
  it("las horas por defecto son las del dominio", () => {
    expect(HORAS_POR_DEFECTO).toEqual({
      entrada: HORA_DE_ENTRADA_POR_DEFECTO,
      salida: HORA_DE_SALIDA_POR_DEFECTO,
    });
  });

  it("con tipos activos ofrece agregar con las horas de siempre y solo los tipos activos", () => {
    const lista = armarLasHabitaciones(
      { hoy: "2026-12-11", habitaciones: [], tipos: TIPOS },
      TODAS,
    );
    expect(lista.agregar).toEqual({
      texto: "Agregar habitación",
      horaEntrada: "14:00",
      horaSalida: "10:00",
    });
    expect(lista.irATipos).toBeNull();
    expect(lista.tiposActivos.map((t) => t.etiqueta)).toEqual(["Doble", "Suite"]);
    expect(lista.minimoDeBaja).toBe("2026-12-12");
  });

  it("sin tipos activos, en lugar de agregar va el enlace a «Tipos de habitación»; sin la acción, ninguno", () => {
    const soloInactivos = { hoy: "2026-12-11", habitaciones: [], tipos: [TIPOS[2]!] };
    const lista = armarLasHabitaciones(soloInactivos, TODAS);
    expect(lista.agregar).toBeNull();
    expect(lista.irATipos).toEqual({ texto: "Tipos de habitación" });
    expect(armarLasHabitaciones(soloInactivos, {}).irATipos).toBeNull();
  });

  it("una habitación en uso: renglón, cambio y baja cargados, y el cambio de tipo ofrece los otros tipos activos", () => {
    const [fila] = armarLasHabitaciones(
      {
        hoy: "2026-12-11",
        habitaciones: [
          habitacion({
            proximoTipo: { id: "t2", nombre: "Suite", vigenteDesde: "2027-03-01" },
            bajaProgramada: "2027-03-31",
          }),
        ],
        tipos: TIPOS,
      },
      TODAS,
    ).filas;
    expect(fila).toMatchObject({
      marca: null,
      detalle: "Doble · entrada 14:00 · salida 10:00",
      proximoTipo: "Pasa a Suite el 01/03/2027",
      bajaProgramada: "Se da de baja el 31/03/2027",
      editar: { titulo: "Editar habitación · Doble 6", horaEntrada: "14:00" },
      darDeBaja: { titulo: "Dar de baja · Doble 6" },
      reactivar: null,
    });
    expect(fila?.cambiarTipo?.opciones).toEqual([{ valor: "t2", etiqueta: "Suite" }]);
  });

  it("una dada de baja: marca, solo reactivar y sin la baja cargada", () => {
    const [fila] = armarLasHabitaciones(
      {
        hoy: "2026-12-11",
        habitaciones: [habitacion({ dadaDeBaja: true, bajaProgramada: "2026-12-01" })],
        tipos: TIPOS,
      },
      TODAS,
    ).filas;
    expect(fila).toMatchObject({
      marca: "Dada de baja",
      bajaProgramada: null,
      editar: null,
      cambiarTipo: null,
      darDeBaja: null,
      reactivar: { titulo: "Reactivar · Doble 6", detalle: "Doble 6 · Doble" },
    });
  });

  it("sin acciones solo se lista: ningún botón", () => {
    const lista = armarLasHabitaciones(
      {
        hoy: "2026-12-11",
        habitaciones: [habitacion(), habitacion({ id: "h2", dadaDeBaja: true })],
        tipos: TIPOS,
      },
      {},
    );
    expect(lista.agregar).toBeNull();
    for (const f of lista.filas) {
      expect([f.editar, f.cambiarTipo, f.darDeBaja, f.reactivar]).toEqual([null, null, null, null]);
    }
  });
});

describe("pestañas de Reservas", () => {
  const TODAS_LAS_PANTALLAS = {
    tipos: true,
    habitaciones: true,
    armados: true,
    camas: true,
    tarifas: true,
    cortesias: true,
    sinPrecio: true,
    cuentasAbiertas: true,
  };
  const SOLO = (
    ...claves: (
      | "tipos"
      | "habitaciones"
      | "armados"
      | "camas"
      | "tarifas"
      | "cortesias"
      | "sinPrecio"
      | "cuentasAbiertas"
    )[]
  ) => ({
    tipos: claves.includes("tipos"),
    habitaciones: claves.includes("habitaciones"),
    armados: claves.includes("armados"),
    camas: claves.includes("camas"),
    tarifas: claves.includes("tarifas"),
    cortesias: claves.includes("cortesias"),
    sinPrecio: claves.includes("sinPrecio"),
    cuentasAbiertas: claves.includes("cuentasAbiertas"),
  });

  it("con las ocho pantallas a la vista: las ocho pestañas, con la actual marcada", () => {
    const desdeTipos = armarLasPestanas("tipos", TODAS_LAS_PANTALLAS);
    expect(desdeTipos).toEqual({
      etiqueta: "Reservas",
      items: [
        { href: "/reservas/tipos-de-habitacion", texto: "Tipos de habitación", actual: true },
        { href: "/reservas/habitaciones", texto: "Habitaciones", actual: false },
        { href: "/reservas/armados", texto: "Armados", actual: false },
        { href: "/reservas/camas", texto: "Camas", actual: false },
        { href: "/reservas/tarifas", texto: "Tarifas", actual: false },
        { href: "/reservas/cortesias", texto: "Cortesías", actual: false },
        { href: "/reservas/sin-precio", texto: "Sin precio", actual: false },
        { href: "/reservas/cuentas-abiertas", texto: "Cuentas abiertas", actual: false },
      ],
    });
    for (const [actual, posicion] of [
      ["habitaciones", 1],
      ["armados", 2],
      ["camas", 3],
      ["tarifas", 4],
      ["cortesias", 5],
      ["sinPrecio", 6],
      ["cuentasAbiertas", 7],
    ] as const) {
      expect(armarLasPestanas(actual, TODAS_LAS_PANTALLAS)?.items.map((i) => i.actual)).toEqual(
        [0, 1, 2, 3, 4, 5, 6, 7].map((i) => i === posicion),
      );
    }
  });

  it("cada pestaña sale solo si la persona puede ver esa pantalla", () => {
    const desdeArmados = armarLasPestanas("armados", SOLO("habitaciones"));
    expect(desdeArmados?.items.map((i) => i.texto)).toEqual(["Habitaciones", "Armados"]);
    expect(armarLasPestanas("camas", SOLO("armados"))?.items.map((i) => i.texto)).toEqual([
      "Armados",
      "Camas",
    ]);
  });

  it("sin acceso a las otras pantallas no hay adónde cambiar: no se dibuja nada", () => {
    expect(armarLasPestanas("tipos", SOLO("tipos"))).toBeNull();
    expect(armarLasPestanas("habitaciones", SOLO("habitaciones"))).toBeNull();
    expect(armarLasPestanas("armados", SOLO("armados"))).toBeNull();
    expect(armarLasPestanas("camas", SOLO())).toBeNull();
  });

  it("la pantalla actual figura aunque el permiso de verla no llegue (la página ya pasó por su guard)", () => {
    expect(armarLasPestanas("tipos", SOLO("habitaciones"))?.items).toHaveLength(2);
  });
});

describe("armarLosTipos: los tipos de la empresa", () => {
  const datos = {
    hoy: "2026-12-11",
    tipos: [tipo({ tipoDeEmpresaId: "e1" }), tipo({ id: "t2" })],
    tiposDeEmpresa: [{ id: "e1", nombre: "Doble", version: 2 }],
  };

  it("cada tipo de la sucursal dice a cuál corresponde y la ventana lo ofrece elegido", () => {
    const lista = armarLosTipos(datos, TODAS);
    expect(lista.filas.map((f) => f.deEmpresa)).toEqual([
      "Tipo de la empresa: Doble",
      "Sin tipo de la empresa",
    ]);
    expect(lista.filas.map((f) => f.editar?.tipoDeEmpresa?.valor)).toEqual(["e1", ""]);
    expect(lista.deEmpresa.filas.map((f) => [f.nombre, f.editar?.texto, f.baja?.texto])).toEqual([
      ["Doble", "Editar", "Dar de baja"],
    ]);
  });

  it("sin el permiso de la lista no hay botones de la empresa; sin tipos de empresa no hay selector", () => {
    const sinPermiso = armarLosTipos(datos, { ...TODAS, editarTiposDeEmpresa: false });
    expect(sinPermiso.deEmpresa.agregar).toBeNull();
    expect(sinPermiso.deEmpresa.filas.map((f) => [f.editar, f.baja])).toEqual([[null, null]]);
    const sinTipos = armarLosTipos({ ...datos, tiposDeEmpresa: [] }, TODAS);
    expect(sinTipos.filas.map((f) => f.editar?.tipoDeEmpresa)).toEqual([null, null]);
  });
});
