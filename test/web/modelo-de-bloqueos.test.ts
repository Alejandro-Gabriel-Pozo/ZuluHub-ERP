import { describe, expect, it } from "vitest";
import {
  armarLosBloqueos,
  lineaDeLasNoches,
  reservasEnLasNoches,
  type DatosDeLaListaDeBloqueos,
} from "../../apps/web/ui/plantillas/reservas/modelo-de-bloqueos";
import type { OfertasDeLaPantalla } from "../../apps/web/ui/plantillas/reservas/modelo-de-reservas";

/**
 * El modelo de «Bloqueos» (maqueta v6/v7 del dueño, DEC-RES-032 y 034): qué renglón ve cada bloqueo, qué botones salen según las acciones de la persona y la línea de las noches de la ventana.
 * Previene: un botón ofrecido sin la acción, un «1 noches», una fecha en otro formato, un levantado que se vuelve a levantar y un estado vacío que aparece con bloqueos vigentes.
 */

const SIN: OfertasDeLaPantalla = {
  habilitarConsumos: false,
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
  noSePresento: false,
  cancelarEstadia: false,
  editarEstadia: false,
  crearCliente: false,
  verClientes: false,
  editarCliente: false,
  verCuenta: false,
  reprogramarEstadia: false,
  deshacerEstadia: false,
};
const BLOQUEAR_Y_LEVANTAR = { ...SIN, crearBloqueo: true, levantarBloqueo: true };

const DATOS: DatosDeLaListaDeBloqueos = {
  hoy: "2026-12-11",
  reservas: [
    {
      id: "e1",
      habitacionId: "h2",
      titular: "Ana Paz",
      desde: "2026-12-16",
      hasta: "2026-12-18",
    },
  ],
  paraResolver: [
    {
      estadiaId: "e1",
      reservaId: "00000000-0000-4000-8000-000000000001",
      titular: "Ana Paz",
      habitacion: "Doble 3",
      desde: "2026-12-16",
      hasta: "2026-12-18",
      cambio: { versionEsperada: 2, libres: [{ id: "h1", nombre: "Doble 1" }] },
    },
    {
      estadiaId: "e2",
      reservaId: null,
      titular: "Luis Sosa",
      habitacion: "Suite 5",
      desde: "2026-12-20",
      hasta: "2026-12-21",
      cambio: { versionEsperada: 1, libres: [] },
    },
  ],
  habitaciones: [
    { id: "h1", nombre: "Doble 1" },
    { id: "h2", nombre: "Doble 3" },
  ],
  bloqueos: [
    {
      id: "b1",
      habitacion: "Doble 3",
      desde: "2026-12-15",
      hasta: "2026-12-18",
      noches: 3,
      motivo: "Pintura",
      estado: "VIGENTE",
      levantadoDesde: null,
    },
    {
      id: "b2",
      habitacion: "Familiar 4",
      desde: "2026-12-08",
      hasta: "2026-12-13",
      noches: 5,
      motivo: "Arreglo de la ducha",
      estado: "VIGENTE",
      levantadoDesde: null,
    },
    {
      id: "b3",
      habitacion: "Suite 5",
      desde: "2026-12-20",
      hasta: "2026-12-21",
      noches: 1,
      motivo: "Cambio de alfombra",
      estado: "LEVANTADO",
      levantadoDesde: "2026-12-20",
    },
  ],
};

describe("«Bloqueos»: lo que ve cada fila", () => {
  it("la fecha en dd/mm/aaaa, el singular de «1 noche» y la marca del levantado", () => {
    const { filas } = armarLosBloqueos(DATOS, SIN);
    expect(filas.map((f) => f.detalle)).toEqual([
      "Del 15/12/2026 al 18/12/2026 · 3 noches",
      "Del 08/12/2026 al 13/12/2026 · 5 noches",
      "Del 20/12/2026 al 21/12/2026 · 1 noche",
    ]);
    expect(filas.map((f) => f.marca)).toEqual([null, null, "Levantado desde el 20/12/2026"]);
    expect(filas.map((f) => f.motivo)).toEqual([
      "Pintura",
      "Arreglo de la ducha",
      "Cambio de alfombra",
    ]);
  });

  it("«Levantar» sale solo con la oferta y solo en los vigentes; uno en curso avisa que se levanta desde hoy", () => {
    expect(armarLosBloqueos(DATOS, SIN).filas.map((f) => f.levantar)).toEqual([null, null, null]);
    const [futuro, enCurso, levantado] = armarLosBloqueos(DATOS, BLOQUEAR_Y_LEVANTAR).filas;
    expect(futuro?.levantar).toEqual({
      texto: "Levantar",
      titulo: "Levantar · Doble 3",
      detalle: "Doble 3 · Del 15/12/2026 al 18/12/2026 · 3 noches · Pintura",
      enCurso: null,
    });
    expect(enCurso?.levantar?.enCurso).toBe("El bloqueo está en curso: se levanta desde hoy.");
    expect(levantado?.levantar).toBeNull();
  });

  it("lo que no es exactamente `true` cierra: sin oferta no hay botones", () => {
    const lista = armarLosBloqueos(DATOS, { levantarBloqueo: false });
    expect(lista.bloquear).toBeNull();
    expect(lista.filas.every((f) => f.levantar === null)).toBe(true);
  });
});

describe("«Bloqueos»: bloquear y el estado vacío", () => {
  it("«Bloquear habitación» ofrece las habitaciones y las fechas desde hoy y desde mañana", () => {
    const { bloquear } = armarLosBloqueos(DATOS, BLOQUEAR_Y_LEVANTAR);
    expect(bloquear).toEqual({
      texto: "Bloquear habitación",
      habitaciones: [
        { valor: "h1", etiqueta: "Doble 1" },
        { valor: "h2", etiqueta: "Doble 3" },
      ],
      hoy: "2026-12-11",
      manana: "2026-12-12",
      reservas: [
        {
          id: "e1",
          habitacionId: "h2",
          desde: "2026-12-16",
          hasta: "2026-12-18",
          linea: "Ana Paz · Del 16/12/2026 al 18/12/2026 · 2 noches",
        },
      ],
    });
  });

  it("sin la oferta, o sin habitaciones que ofrecer, no se bloquea", () => {
    expect(armarLosBloqueos(DATOS, SIN).bloquear).toBeNull();
    expect(
      armarLosBloqueos({ ...DATOS, habitaciones: [] }, BLOQUEAR_Y_LEVANTAR).bloquear,
    ).toBeNull();
  });

  it("«No hay bloqueos vigentes.» solo sin vigentes: los levantados no cuentan", () => {
    expect(armarLosBloqueos(DATOS, SIN).vacio).toBeNull();
    const sinVigentes = {
      ...DATOS,
      bloqueos: DATOS.bloqueos.filter((b) => b.estado === "LEVANTADO"),
    };
    expect(armarLosBloqueos(sinVigentes, SIN).vacio).toBe("No hay bloqueos vigentes.");
    expect(armarLosBloqueos({ ...DATOS, bloqueos: [] }, SIN).vacio).toBe(
      "No hay bloqueos vigentes.",
    );
  });

  it("los textos de la ventana son los aprobados (Guardar, Cancelar, Desde, Hasta, Motivo y los propios)", () => {
    const { textos } = armarLosBloqueos(DATOS, SIN);
    expect(textos).toMatchObject({
      guardar: "Guardar",
      cancelar: "Cancelar",
      habitacion: "Habitación",
      desde: "Desde",
      hasta: "Hasta",
      motivo: "Motivo",
      levantar: "Levantar",
    });
  });
});

describe("la línea de las noches de la ventana", () => {
  const textos = armarLosBloqueos(DATOS, SIN).textos;

  it("dice cuántas noches son y cuándo vuelve a estar libre la habitación (el día «Hasta»)", () => {
    expect(lineaDeLasNoches(textos, "2026-12-15", "2026-12-18")).toBe(
      "3 noches. La habitación vuelve a estar libre el 18/12/2026.",
    );
    expect(lineaDeLasNoches(textos, "2026-12-15", "2026-12-16")).toBe(
      "1 noche. La habitación vuelve a estar libre el 16/12/2026.",
    );
    expect(lineaDeLasNoches(textos, "2026-12-30", "2027-01-02")).toBe(
      "3 noches. La habitación vuelve a estar libre el 02/01/2027.",
    );
  });

  it("vacía si falta una fecha o «Hasta» no es posterior a «Desde»", () => {
    for (const [d, h] of [
      ["", "2026-12-18"],
      ["2026-12-15", ""],
      ["2026-12-15", "2026-12-15"],
      ["2026-12-18", "2026-12-15"],
    ] as const) {
      expect(lineaDeLasNoches(textos, d, h), `${d} ${h}`).toBe("");
    }
  });
});

describe("«Bloqueos»: las reservas que quedan bajo el bloqueo", () => {
  const reservas = armarLosBloqueos(DATOS, BLOQUEAR_Y_LEVANTAR).bloquear?.reservas ?? [];

  it("son las de la habitación con alguna noche elegida; la noche del día «Hasta» y la de salida no cuentan", () => {
    const de = (h: string, desde: string, hasta: string): number =>
      reservasEnLasNoches(reservas, h, desde, hasta).length;
    expect(de("h2", "2026-12-17", "2026-12-20")).toBe(1);
    expect(de("h2", "2026-12-14", "2026-12-16")).toBe(0);
    expect(de("h2", "2026-12-18", "2026-12-20")).toBe(0);
    expect(de("h1", "2026-12-16", "2026-12-18")).toBe(0);
    expect(de("h2", "2026-12-16", "")).toBe(0);
    expect(reservas[0]?.linea).toBe("Ana Paz · Del 16/12/2026 al 18/12/2026 · 2 noches");
  });

  it("«Para resolver» muestra quién, dónde y cuándo, con enlace a su reserva; sin ninguna no sale", () => {
    const lista = armarLosBloqueos(DATOS, SIN).paraResolver;
    expect(lista?.filas.map((f) => f.texto)).toEqual([
      "Ana Paz · Doble 3 · Del 16/12/2026 al 18/12/2026 · 2 noches",
      "Luis Sosa · Suite 5 · Del 20/12/2026 al 21/12/2026 · 1 noche",
    ]);
    expect(lista?.filas[0]?.enlace?.href).toContain("00000000-0000-4000-8000-000000000001");
    expect(lista?.filas[1]?.enlace).toBeNull();
    expect(armarLosBloqueos({ ...DATOS, paraResolver: [] }, SIN).paraResolver).toBeNull();
  });

  it("«Cambiar habitación» sale solo con la oferta de reprogramar, con las libres que vinieron", () => {
    expect(armarLosBloqueos(DATOS, SIN).paraResolver?.filas[0]?.cambiar).toBeNull();
    const filas = armarLosBloqueos(DATOS, { ...SIN, reprogramarEstadia: true }).paraResolver?.filas;
    expect(filas?.[0]?.cambiar).toMatchObject({
      texto: "Cambiar habitación",
      versionEsperada: 2,
      libres: [{ valor: "h1", etiqueta: "Doble 1" }],
    });
    expect(filas?.[1]?.cambiar).toMatchObject({
      libres: [],
      sinLibres: "No hay habitaciones libres de este tipo. Avisale a un administrador.",
    });
  });
});
