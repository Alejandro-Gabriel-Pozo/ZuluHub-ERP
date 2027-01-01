import { describe, expect, it } from "vitest";
import {
  armarLosBloqueos,
  estadoDelPedido,
  lineaDeLasNoches,
  reservasDelPedido,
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
  ayer: "2026-12-10",
  ahora: "2026-12-11T16:20",
  reservas: [
    {
      id: "e1",
      habitacionId: "h2",
      titular: "Ana Paz",
      desde: "2026-12-16",
      hasta: "2026-12-18",
      presente: { desde: "2026-12-16T14:00", hasta: "2026-12-18T10:00" },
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
      horaDesde: null,
      horaHasta: null,
      sinFin: false,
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
      horaDesde: null,
      horaHasta: null,
      sinFin: false,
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
      horaDesde: null,
      horaHasta: null,
      sinFin: false,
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
      ayer: "2026-12-10",
      manana: "2026-12-12",
      reservas: [
        {
          id: "e1",
          habitacionId: "h2",
          desde: "2026-12-16",
          hasta: "2026-12-18",
          presente: { desde: "2026-12-16T14:00", hasta: "2026-12-18T10:00" },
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

const PEDIDO = { desde: "", hasta: "", horaDesde: "", horaHasta: "", sinFin: false };

describe("«Bloqueos»: por horas y sin fecha de fin", () => {
  const b = (horario: Partial<DatosDeLaListaDeBloqueos["bloqueos"][number]>) => ({
    id: "bh",
    habitacion: "Doble 3",
    desde: "2026-12-11",
    hasta: "2026-12-11",
    horaDesde: "16:00",
    horaHasta: "22:00",
    sinFin: false,
    noches: 0,
    motivo: "Limpieza",
    estado: "VIGENTE" as const,
    levantadoDesde: null,
    ...horario,
  });
  const filas = (...bloqueos: DatosDeLaListaDeBloqueos["bloqueos"][number][]) =>
    armarLosBloqueos({ ...DATOS, bloqueos }, BLOQUEAR_Y_LEVANTAR).filas;

  it("la lista dice las horas, nunca «0 noches» ni el tope del sin fin", () => {
    expect(
      filas(
        b({}),
        b({ sinFin: true, hasta: "2200-12-31", horaHasta: null, noches: 63_000 }),
        b({ sinFin: true, hasta: "2200-12-31", horaDesde: null, horaHasta: null }),
      ).map((f) => f.detalle),
    ).toEqual([
      "11/12/2026 16:00 – 11/12/2026 22:00",
      "11/12/2026 16:00 · Sin fecha de fin",
      "11/12/2026 · Sin fecha de fin",
    ]);
  });

  it("«en curso» según la hora de Argentina que manda el servidor (son las 16:20), no según el día", () => {
    const enCurso = filas(b({}), b({ horaDesde: "16:30" })).map((f) => f.levantar?.enCurso);
    expect(enCurso).toEqual(["El bloqueo está en curso: se levanta desde hoy.", null]);
  });

  it.each([
    ["incompleto", {}],
    ["incompleto", { desde: "2026-12-11", hasta: "2026-12-11" }],
    ["listo", { desde: "2026-12-11", hasta: "2026-12-12" }],
    ["FALTAN_HORAS", { desde: "2026-12-11", hasta: "2026-12-12", horaDesde: "10:00" }],
    ["FALTAN_HORAS", { horaHasta: "10:00" }],
    ["listo", { desde: "2026-12-11", hasta: "2026-12-11", horaDesde: "16:00", horaHasta: "22:00" }],
    ["listo", { desde: "2026-12-10", hasta: "2026-12-11", horaDesde: "23:00", horaHasta: "04:00" }],
    [
      "FIN_ANTES",
      { desde: "2026-12-11", hasta: "2026-12-11", horaDesde: "16:00", horaHasta: "16:00" },
    ],
    ["listo", { desde: "2026-12-11", sinFin: true }],
    ["listo", { desde: "2026-12-11", sinFin: true, horaDesde: "09:00" }],
    // Sin fin, lo que haya quedado cargado en «Hasta» no cuenta.
    ["listo", { desde: "2026-12-11", sinFin: true, hasta: "2026-12-01", horaHasta: "01:00" }],
    ["incompleto", { sinFin: true }],
  ] as const)("estado %s del pedido %o", (estado, pedido) => {
    expect(estadoDelPedido({ ...PEDIDO, ...pedido })).toBe(estado);
  });

  const reserva = (id: string, desde: string, hasta: string, presente: string | null) => ({
    id,
    habitacionId: "h2",
    desde,
    hasta,
    linea: id,
    presente: { desde: presente, hasta: `${hasta}T10:00` },
  });
  /** `sale`: ya está y se va hoy a las 10. `llega`: entra hoy a las 14 y se queda. */
  const RESERVAS = [
    reserva("sale", "2026-12-09", "2026-12-11", null),
    reserva("llega", "2026-12-11", "2026-12-13", "2026-12-11T14:00"),
  ];
  const quienes = (pedido: Partial<typeof PEDIDO>) => {
    const r = reservasDelPedido(RESERVAS, "h2", { ...PEDIDO, ...pedido });
    return [r.conNoches.map((x) => x.id), r.soloEnHoras.map((x) => x.id)];
  };

  it("por horas entra quien está o llega en esas horas, aunque no tenga una noche adentro", () => {
    const hoy = { desde: "2026-12-11", hasta: "2026-12-11" };
    expect(quienes({ ...hoy, horaDesde: "08:00", horaHasta: "09:00" })).toEqual([[], ["sale"]]);
    expect(quienes({ ...hoy, horaDesde: "10:00", horaHasta: "14:00" })).toEqual([[], []]);
    expect(quienes({ ...hoy, horaDesde: "13:00", horaHasta: "15:00" })).toEqual([[], ["llega"]]);
  });

  it("separa las que tienen noches adentro («Para resolver») de las que solo están esas horas", () => {
    expect(
      quienes({
        desde: "2026-12-11",
        hasta: "2026-12-12",
        horaDesde: "08:00",
        horaHasta: "09:00",
      }),
    ).toEqual([["llega"], ["sale"]]);
    expect(quienes({ desde: "2026-12-11", sinFin: true, horaDesde: "08:00" })).toEqual([
      ["llega"],
      ["sale"],
    ]);
  });

  it("por noches, como siempre; con el pedido incompleto, ninguna", () => {
    expect(quienes({ desde: "2026-12-11", hasta: "2026-12-12" })).toEqual([["llega"], []]);
    expect(quienes({ desde: "2026-12-11", hasta: "2026-12-12", horaDesde: "08:00" })).toEqual([
      [],
      [],
    ]);
    expect(
      reservasDelPedido(RESERVAS, "h1", { ...PEDIDO, desde: "2026-12-11", sinFin: true }),
    ).toEqual({ conNoches: [], soloEnHoras: [] });
  });
});

describe("«Bloqueos»: los que terminaron solos", () => {
  const fila = (id: string, estado: "VIGENTE" | "LEVANTADO" | "TERMINADO", horaHasta: string) => ({
    id,
    habitacion: "Doble 3",
    desde: "2026-12-10",
    hasta: "2026-12-11",
    horaDesde: "22:00",
    horaHasta,
    sinFin: false,
    noches: 1,
    motivo: id,
    estado,
    levantadoDesde: estado === "LEVANTADO" ? "2026-12-11" : null,
  });
  const armar = (...bloqueos: ReturnType<typeof fila>[]) =>
    armarLosBloqueos({ ...DATOS, bloqueos }, BLOQUEAR_Y_LEVANTAR);

  it("van al final, dicen cuándo terminaron (cruzando la medianoche también) y no ofrecen «Levantar»", () => {
    const { filas, vacio } = armar(
      fila("terminado", "TERMINADO", "04:00"),
      fila("en curso", "VIGENTE", "23:00"),
      fila("levantado", "LEVANTADO", "23:00"),
      fila("otro terminado", "TERMINADO", "06:00"),
    );
    expect(filas.map((f) => f.motivo)).toEqual([
      "en curso",
      "levantado",
      "terminado",
      "otro terminado",
    ]);
    expect(filas.map((f) => f.terminado)).toEqual([
      null,
      null,
      "El bloqueo terminó el 11/12/2026 a las 04:00.",
      "El bloqueo terminó el 11/12/2026 a las 06:00.",
    ]);
    expect(filas.map((f) => f.levantar === null)).toEqual([false, true, true, true]);
    expect(filas[2]?.detalle).toBe("10/12/2026 22:00 – 11/12/2026 04:00");
    expect(vacio).toBeNull();
  });

  it("con solo terminados dice «No hay bloqueos vigentes.» y los muestra igual", () => {
    const lista = armar(fila("terminado", "TERMINADO", "04:00"));
    expect(lista.vacio).toBe("No hay bloqueos vigentes.");
    expect(lista.filas).toHaveLength(1);
  });
});
