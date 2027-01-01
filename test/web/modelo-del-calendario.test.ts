import { describe, expect, it } from "vitest";
import {
  esFinDeSemana,
  esMini,
  mesYAnio,
  nombreDelDia,
  posicionDeLaBarra,
} from "../../apps/web/ui/plantillas/reservas/fechas-del-calendario";
import {
  armarElCalendario,
  type CupoDeLaNocheDelCalendario,
  type DatosDelCalendario,
} from "../../apps/web/ui/plantillas/reservas/modelo-del-calendario";
import {
  coincideLaBarra,
  paraBuscar,
  type BarraDelCalendario,
} from "../../apps/web/ui/plantillas/reservas/vista-del-calendario";

/**
 * El modelo de vista del «Calendario» (DEC-RES-041): dónde cae cada barra en la semana y en el mes (de la tarde de la entrada a la mañana de la salida, recortada si se sale), la ocupación de
 * cada día, los cuadros de hoy, las marcas de grupo, los filtros y lo que NO se dibuja cuando una parte no se pudo leer. Todo con textos del catálogo y sin ninguno inventado.
 * Previene: una estadía dibujada en una noche que no ocupa, un cuadro con un número que el servidor no dio y una acción en la ventana de una reserva.
 */
const cupo = (c: Partial<CupoDeLaNocheDelCalendario>): CupoDeLaNocheDelCalendario => ({
  habitaciones: 4,
  bloqueadas: 0,
  habilitadas: 4,
  ocupadas: 0,
  libres: 4,
  ocupacionPorcentaje: 0,
  ...c,
});
// El 12/12/2026 es sábado: la semana va del lunes 07/12 al domingo 13/12.
const NOCHES = [
  "2026-12-07",
  "2026-12-08",
  "2026-12-09",
  "2026-12-10",
  "2026-12-11",
  "2026-12-12",
  "2026-12-13",
];
const ESTANDAR = [
  cupo({ habitaciones: 3, habilitadas: 3, libres: 3 }),
  cupo({ habitaciones: 3, bloqueadas: 1, habilitadas: 2, libres: 2 }),
  cupo({ habitaciones: 3, bloqueadas: 1, habilitadas: 2, libres: 2 }),
  cupo({ habitaciones: 3, habilitadas: 3, ocupadas: 1, libres: 2, ocupacionPorcentaje: 33 }),
  cupo({ habitaciones: 3, habilitadas: 3, ocupadas: 2, libres: 1, ocupacionPorcentaje: 67 }),
  cupo({ habitaciones: 3, habilitadas: 3, ocupadas: 3, libres: 0, ocupacionPorcentaje: 100 }),
  cupo({ habitaciones: 3, habilitadas: 3, ocupadas: 1, libres: 2, ocupacionPorcentaje: 33 }),
];
const ADAPTADA = NOCHES.map(() => cupo({ habitaciones: 1, habilitadas: 1, libres: 1 }));
const TOTALES = NOCHES.map((_, i) =>
  cupo({
    habitaciones: 4,
    ocupadas: ESTANDAR[i]?.ocupadas ?? 0,
    libres: (ESTANDAR[i]?.libres ?? 0) + 1,
    ocupacionPorcentaje: ESTANDAR[i]?.ocupacionPorcentaje ?? 0,
  }),
);
const estadia = (e: Partial<NonNullable<DatosDelCalendario["estadias"]>[number]>) => ({
  id: "e",
  reservaId: null,
  habitacionId: "h101",
  huesped: "García, Marta",
  estado: "EN_CASA" as const,
  entrada: "2026-12-10",
  salida: "2026-12-13",
  noches: 3,
  armado: "Doble matrimonial",
  cama: "Matrimonial",
  ...e,
});
const DATOS: DatosDelCalendario = {
  hoy: "2026-12-12",
  vista: "semana",
  desde: "2026-12-07",
  hasta: "2026-12-14",
  anterior: "2026-11-30",
  siguiente: "2026-12-14",
  noches: NOCHES,
  totales: TOTALES,
  tipos: [
    {
      id: "t-estandar",
      nombre: "Estándar",
      cupos: ESTANDAR,
      habitaciones: [
        { id: "h101", nombre: "101", armados: ["Single", "Doble matrimonial"] },
        { id: "h102", nombre: "102", armados: [] },
        { id: "h103", nombre: "103", armados: null },
      ],
    },
    {
      id: "t-adaptada",
      nombre: "Adaptada",
      cupos: ADAPTADA,
      habitaciones: [{ id: "h201", nombre: "201", armados: ["Single"] }],
    },
  ],
  deHoy: {
    totales: cupo({ ocupadas: 3, libres: 1, ocupacionPorcentaje: 75 }),
    tipos: [
      { id: "t-estandar", nombre: "Estándar", cupo: ESTANDAR[5] ?? cupo({}) },
      { id: "t-adaptada", nombre: "Adaptada", cupo: ADAPTADA[5] ?? cupo({}) },
    ],
    llegadas: 2,
    salidas: 1,
    enLaCasa: 1,
  },
  estadias: [
    estadia({ id: "e1" }),
    estadia({
      id: "g1",
      reservaId: "R1",
      habitacionId: "h102",
      huesped: "Coro Patagonia",
      estado: "CONFIRMADA",
      entrada: "2026-12-12",
      salida: "2026-12-15",
    }),
    estadia({
      id: "g2",
      reservaId: "R1",
      habitacionId: "h103",
      huesped: "Coro Patagonia",
      estado: "CONFIRMADA",
      entrada: "2026-12-12",
      salida: "2026-12-15",
      armado: null,
      cama: null,
    }),
    estadia({
      id: "sale",
      habitacionId: "h201",
      entrada: "2026-12-05",
      salida: "2026-12-07",
      noches: 2,
      estado: "FINALIZADA",
    }),
    estadia({
      id: "fuera",
      habitacionId: "h201",
      entrada: "2026-12-14",
      salida: "2026-12-16",
      noches: 2,
    }),
    estadia({
      id: "sin-fila",
      habitacionId: "hx",
      entrada: "2026-12-08",
      salida: "2026-12-09",
      noches: 1,
    }),
  ],
  bloqueos: [
    {
      id: "b1",
      habitacionId: "h101",
      desde: "2026-12-08",
      hasta: "2026-12-10",
      horaDesde: null,
      horaHasta: null,
      sinFin: false,
      motivo: "Pintura",
    },
  ],
};
const OFERTAS = { crearBloqueo: true, crearReserva: true };
const armar = (
  datos: Partial<DatosDelCalendario> = {},
  ofertas: Parameters<typeof armarElCalendario>[1] = OFERTAS,
) => armarElCalendario({ ...DATOS, ...datos }, ofertas);
const filaDe = (c: ReturnType<typeof armar>, id: string) =>
  c.tipos.flatMap((t) => t.filas).find((f) => f.id === id);

describe("posición de la barra", () => {
  const semana = (e: string, s: string) => posicionDeLaBarra("2026-12-07", e, s, 7);
  it("empieza a la tarde de la entrada y termina a la mañana de la salida", () => {
    expect(semana("2026-12-10", "2026-12-13")).toEqual({
      inicio: 3.5,
      largo: 3,
      cortadaALaIzquierda: false,
      cortadaALaDerecha: false,
    });
    // Una noche: de la tarde de un día a la mañana del siguiente.
    expect(semana("2026-12-07", "2026-12-08")).toMatchObject({ inicio: 0.5, largo: 1 });
  });
  it("se recorta en los bordes y lo marca", () => {
    expect(semana("2026-12-03", "2026-12-09")).toEqual({
      inicio: 0,
      largo: 2.5,
      cortadaALaIzquierda: true,
      cortadaALaDerecha: false,
    });
    expect(semana("2026-12-12", "2026-12-20")).toEqual({
      inicio: 5.5,
      largo: 1.5,
      cortadaALaIzquierda: false,
      cortadaALaDerecha: true,
    });
  });
  it("la que se va por la mañana del primer día se dibuja medio día; la que llega a la tarde del día siguiente a la vista, no", () => {
    expect(semana("2026-12-05", "2026-12-07")).toMatchObject({ inicio: 0, largo: 0.5 });
    expect(semana("2026-12-04", "2026-12-06")).toBeNull();
    expect(semana("2026-12-13", "2026-12-14")).toMatchObject({ inicio: 6.5, largo: 0.5 });
    expect(semana("2026-12-14", "2026-12-16")).toBeNull();
  });
  it("en el mes cuenta desde el primero y recorta en el último", () => {
    expect(posicionDeLaBarra("2026-12-01", "2026-12-30", "2027-01-03", 31)).toEqual({
      inicio: 29.5,
      largo: 1.5,
      cortadaALaIzquierda: false,
      cortadaALaDerecha: true,
    });
    expect(posicionDeLaBarra("2026-12-01", "2026-11-28", "2026-12-02", 31)).toMatchObject({
      inicio: 0,
      largo: 1.5,
      cortadaALaIzquierda: true,
    });
  });
  it("una fecha que no es civil lanza: nunca se dibuja a medias", () => {
    expect(() => posicionDeLaBarra("2026-12-07", "2026-02-30", "2026-12-09", 7)).toThrow();
  });
  it("solo la barra de menos de un día y un quinto es mini", () => {
    expect(esMini(0.5)).toBe(true);
    expect(esMini(1)).toBe(true);
    expect(esMini(1.5)).toBe(false);
  });
});

describe("nombres de fechas", () => {
  it("el día de la semana, el fin de semana y el mes salen en es-AR sin depender de la zona", () => {
    expect(nombreDelDia("2026-12-07")).toBe("lun");
    expect(nombreDelDia("2026-12-12")).toBe("sáb");
    expect(esFinDeSemana("2026-12-11")).toBe(false);
    expect(esFinDeSemana("2026-12-12")).toBe(true);
    expect(esFinDeSemana("2026-12-13")).toBe(true);
    expect(mesYAnio("2026-12-12")).toBe("diciembre 2026");
  });
});

describe("el calendario armado", () => {
  it("la semana: título, navegación solo con la vista y el día, y «Hoy» sin día", () => {
    const c = armar();
    expect(c.periodo).toBe("7 dic – 13 dic 2026");
    expect(c.noches).toBe(7);
    expect(c.anterior).toEqual({
      texto: "Semana anterior",
      href: "/reservas/calendario?vista=semana&desde=2026-11-30",
    });
    expect(c.siguiente).toEqual({
      texto: "Semana siguiente",
      href: "/reservas/calendario?vista=semana&desde=2026-12-14",
    });
    expect(c.hoy).toEqual({ texto: "Hoy", href: "/reservas/calendario?vista=semana" });
    // El campo de fecha arranca en hoy y salta a la vista y al día elegidos; el servidor valida el día.
    expect(c.irAFecha).toEqual({
      valor: "2026-12-12",
      base: "/reservas/calendario?vista=semana&desde=",
    });
    expect(c.textos.fecha).toBe("Fecha");
    // Con hoy a la vista, cambiar de vista vuelve a hoy.
    expect(c.semana.href).toBe("/reservas/calendario?vista=semana");
    expect(c.mes.href).toBe("/reservas/calendario?vista=mes");
    expect([c.semana.texto, c.mes.texto]).toEqual(["Semana", "Mes"]);
  });

  it("el mes: título, textos de mes y, sin hoy a la vista, cambiar de vista conserva el día", () => {
    const c = armar({
      vista: "mes",
      desde: "2027-01-01",
      hasta: "2027-02-01",
      anterior: "2026-12-01",
      siguiente: "2027-02-01",
      noches: Array.from({ length: 31 }, (_, i) => `2027-01-${String(i + 1).padStart(2, "0")}`),
      totales: [],
      tipos: [],
    });
    expect(c.periodo).toBe("enero 2027");
    expect(c.anterior.texto).toBe("Mes anterior");
    expect(c.siguiente.texto).toBe("Mes siguiente");
    expect(c.semana.href).toBe("/reservas/calendario?vista=semana&desde=2027-01-01");
    expect(c.mes.href).toBe("/reservas/calendario?vista=mes&desde=2027-01-01");
    expect(c.noches).toBe(31);
    expect(c.vacio).toBe("No hay habitaciones cargadas.");
  });

  it("cada día lleva su ocupación, el día de hoy y el fin de semana", () => {
    const c = armar();
    expect(c.dias.map((d) => [d.diaDeLaSemana, d.numero, d.porcentaje])).toEqual([
      ["lun", 7, 0],
      ["mar", 8, 0],
      ["mié", 9, 0],
      ["jue", 10, 33],
      ["vie", 11, 67],
      ["sáb", 12, 100],
      ["dom", 13, 33],
    ]);
    expect(c.dias.filter((d) => d.esHoy).map((d) => d.fecha)).toEqual(["2026-12-12"]);
    expect(c.dias.filter((d) => d.esFinDeSemana).map((d) => d.fecha)).toEqual([
      "2026-12-12",
      "2026-12-13",
    ]);
    expect(c.dias[5]?.descripcion).toBe("Resumen del día · 12/12 · 100 %");
    expect(c.dias[5]?.textoDelPorcentaje).toBe("100 %");
  });

  it("el resumen del día: todo el hotel y cada tipo con habitaciones, no habilitadas, reservadas, libres y ocupación", () => {
    const c = armar();
    const martes = c.resumenes[1];
    expect(martes?.titulo).toBe("Resumen del día · mar 08/12");
    expect(martes?.todo.nombre).toBe("Todo el hotel");
    expect(martes?.tipos.map((t) => t.nombre)).toEqual(["Estándar", "Adaptada"]);
    expect(martes?.tipos[0]).toEqual({
      nombre: "Estándar",
      porcentaje: "0 %",
      cifras: [
        { rotulo: "Habitaciones", valor: 3 },
        { rotulo: "No habilitadas", valor: 1 },
        { rotulo: "Reservadas", valor: 0 },
        { rotulo: "Libres", valor: 2 },
      ],
    });
    expect(c.resumenDeHoy.titulo).toBe("Resumen del día · sáb 12/12");
    expect(c.resumenDeHoy.todo.porcentaje).toBe("75 %");
  });

  it("los cuadros de hoy salen del servidor; sin estadías no hay llegadas, salidas ni en la casa", () => {
    expect(armar().cuadros).toEqual([
      { clave: "ocupacion", texto: "Ocupación de hoy", valor: "75 %" },
      { clave: "llegadas", texto: "Llegadas hoy", valor: "2" },
      { clave: "salidas", texto: "Salidas hoy", valor: "1" },
      { clave: "casa", texto: "En la casa", valor: "1" },
    ]);
    const sin = armar({
      estadias: null,
      deHoy: { ...DATOS.deHoy, llegadas: null, salidas: null, enLaCasa: null },
    });
    expect(sin.cuadros.map((q) => q.clave)).toEqual(["ocupacion"]);
  });

  it("cada tipo con su subtítulo y los libres de cada día; cada habitación con los armados que admite", () => {
    const c = armar();
    const estandar = c.tipos[0];
    expect(estandar?.subtitulo).toBe("3 habitaciones");
    expect(c.tipos[1]?.subtitulo).toBe("1 habitación");
    expect(estandar?.cupos.map((q) => q.libres)).toEqual([3, 2, 2, 2, 1, 0, 2]);
    expect(estandar?.cupos.map((q) => q.sinLibres)).toEqual([
      false,
      false,
      false,
      false,
      false,
      true,
      false,
    ]);
    expect(estandar?.cupos[5]?.etiqueta).toBe("Estándar, 12/12, 0 libres");
    expect(filaDe(c, "h101")?.subtitulo).toBe("Single · Doble matrimonial");
    expect(filaDe(c, "h102")?.subtitulo).toBeNull();
    expect(filaDe(c, "h103")?.subtitulo).toBeNull();
  });

  it("una barra por estadía en la habitación de hoy, con sus dos renglones; la que no cae adentro o no tiene fila no se dibuja", () => {
    const c = armar();
    const h101 = filaDe(c, "h101");
    expect(h101?.barras).toHaveLength(1);
    expect(h101?.barras[0]).toMatchObject({
      id: "e1",
      estado: "en_casa",
      grupo: false,
      huesped: "García, Marta",
      segundaLinea: "3 noches · Doble matrimonial",
      inicio: 3.5,
      largo: 3,
      mini: false,
      saleHoy: false,
      llegaHoy: false,
      enLaCasa: true,
    });
    expect(h101?.barras[0]?.descripcion).toBe(
      "En la casa, 101, Doble matrimonial, Matrimonial, 10/12/2026 – 13/12/2026",
    );
    // La que se fue el lunes por la mañana: medio día, mini y cortada a la izquierda.
    expect(
      filaDe(c, "h201")?.barras.map((b) => [b.id, b.estado, b.mini, b.cortadaALaIzquierda]),
    ).toEqual([["sale", "finalizada", true, true]]);
    const todas = c.tipos.flatMap((t) => t.filas.flatMap((f) => f.barras.map((b) => b.id)));
    expect(todas).not.toContain("fuera");
    expect(todas).not.toContain("sin-fila");
  });

  it("sin armado la segunda línea lleva solo las noches; una noche va en singular", () => {
    const c = armar();
    const sinArmado = filaDe(c, "h103")?.barras[0];
    expect(sinArmado?.segundaLinea).toBe("3 noches");
    expect(sinArmado?.ventana.armadoYCama).toBeNull();
    const una = armar({
      estadias: [estadia({ id: "u", entrada: "2026-12-08", salida: "2026-12-09", noches: 1 })],
    });
    expect(filaDe(una, "h101")?.barras[0]?.segundaLinea).toBe("1 noche · Doble matrimonial");
  });

  it("una reserva con varias habitaciones se marca como grupo en cada una", () => {
    const c = armar();
    expect(filaDe(c, "h102")?.barras[0]?.grupo).toBe(true);
    expect(filaDe(c, "h103")?.barras[0]?.grupo).toBe(true);
    expect(filaDe(c, "h101")?.barras[0]?.grupo).toBe(false);
    expect(filaDe(c, "h102")?.barras[0]?.ventana.grupo).toBe("Grupo");
    expect(filaDe(c, "h102")?.barras[0]).toMatchObject({ llegaHoy: true, cortadaALaDerecha: true });
  });

  it("la ventana de una reserva solo muestra datos: ni acciones ni números de más", () => {
    const v = filaDe(armar(), "h101")?.barras[0]?.ventana;
    expect(v).toEqual({
      titulo: "García, Marta",
      estado: "En la casa",
      grupo: null,
      habitacion: "Habitación 101",
      armadoYCama: "Doble matrimonial · Matrimonial",
      fechas: "10/12/2026 – 13/12/2026 · 3 noches",
      enlace: null,
    });
  });

  it("«Ver reserva» lleva a la reserva con su id, solo en una estadía que es de una reserva (DEC-RES-046)", () => {
    const c = armar();
    expect(filaDe(c, "h102")?.barras[0]?.ventana.enlace).toEqual({
      href: "/reservas/reserva?id=R1",
      texto: "Ver reserva",
    });
    expect(filaDe(c, "h101")?.barras[0]?.ventana.enlace).toBeNull();
    // Sin estadías leídas (sin `estadias.ver`) no hay barras: tampoco enlaces.
    const sin = armar({ estadias: null });
    expect(sin.tipos.flatMap((t) => t.filas.flatMap((f) => f.barras))).toEqual([]);
  });

  it("un bloqueo se dibuja en su habitación con su motivo y el enlace a «Bloqueos»; sin bloqueos leídos, ninguno", () => {
    const b = filaDe(armar(), "h101")?.bloqueos[0];
    expect(b).toMatchObject({
      id: "b1",
      motivo: "Pintura",
      titulo: "Bloqueo · 101",
      inicio: 1.5,
      largo: 2,
      enlace: { href: "/reservas/bloqueos", texto: "Bloqueos" },
    });
    expect(filaDe(armar({ bloqueos: null }), "h101")?.bloqueos).toEqual([]);
  });

  it("sin estadías leídas no hay barras; sus habitaciones siguen con sus cupos", () => {
    const c = armar({ estadias: null });
    expect(c.tipos.flatMap((t) => t.filas.flatMap((f) => f.barras))).toEqual([]);
    expect(c.tipos[0]?.cupos).toHaveLength(7);
  });

  it("«Bloquear una habitación» es un enlace a «Bloqueos» y sale solo con la oferta de bloquear", () => {
    expect(armar().bloquear).toEqual({
      texto: "Bloquear una habitación",
      href: "/reservas/bloqueos",
    });
    expect(armar({}, { crearBloqueo: false }).bloquear).toBeNull();
    expect(armar({}, {}).bloquear).toBeNull();
  });

  it("«Nueva reserva» es un enlace a «Cargar reserva» y sale solo con la oferta de cargar reservas", () => {
    expect(armar().nuevaReserva).toEqual({
      texto: "Nueva reserva",
      href: "/reservas/cargar-reserva",
    });
    expect(armar({}, { crearReserva: false }).nuevaReserva).toBeNull();
    expect(armar({}, {}).nuevaReserva).toBeNull();
  });

  it("la leyenda trae los estados que se dibujan, el grupo y el bloqueo", () => {
    expect(armar().leyenda.map((l) => l.texto)).toEqual([
      "Confirmada",
      "En la casa",
      "Finalizada",
      "Grupo",
      "Bloqueo",
    ]);
  });

  it("los nombres de tipo y de armado son datos del hotel, no textos fijos", () => {
    const c = armar({
      tipos: [
        {
          id: "t",
          nombre: "Suite con vista",
          cupos: ESTANDAR,
          habitaciones: [{ id: "h", nombre: "9", armados: ["Cuna"] }],
        },
      ],
    });
    expect(c.tipos[0]?.nombre).toBe("Suite con vista");
    expect(c.tipos[0]?.filas[0]?.subtitulo).toBe("Cuna");
  });
});

describe("bloqueos con hora o sin fin", () => {
  type B = NonNullable<DatosDelCalendario["bloqueos"]>[number];
  const bloqueo = (b: Partial<B> = {}): B => ({
    id: "b",
    habitacionId: "h102",
    desde: "2026-12-09",
    hasta: "2026-12-09",
    horaDesde: "10:00",
    horaHasta: "16:00",
    sinFin: false,
    motivo: "Limpieza",
    ...b,
  });
  const noches = { horaDesde: null, horaHasta: null };
  const fila = (bloqueos: B[], habitacion = "h102", vista: Partial<DatosDelCalendario> = {}) => {
    const f = filaDe(armar({ estadias: [], bloqueos, ...vista }), habitacion);
    if (f === undefined) throw new Error("sin fila");
    return f;
  };

  it("el del mismo día ocupa la celda de ese día y dice sus dos horas", () => {
    expect(fila([bloqueo()]).bloqueos[0]).toMatchObject({
      inicio: 2,
      largo: 1,
      delDia: true,
      mini: false,
      primeraLinea: "10:00 –",
      segundaLinea: "16:00",
      cuando: "09/12/2026 10:00 – 09/12/2026 16:00",
      descripcion: "Bloqueo, 102, 09/12/2026 10:00 – 09/12/2026 16:00",
      motivo: "Limpieza",
    });
  });

  it("en el primer y el último día visible se dibuja; fuera de la vista, no", () => {
    const en = (dia: string) => fila([bloqueo({ desde: dia, hasta: dia })]).bloqueos;
    expect(en("2026-12-07")[0]).toMatchObject({ inicio: 0, largo: 1 });
    expect(en("2026-12-13")[0]).toMatchObject({ inicio: 6, largo: 1 });
    expect(en("2026-12-06")).toEqual([]);
    expect(en("2026-12-14")).toEqual([]);
  });

  it("con noches dice «hasta {hora}» solo si el final se ve", () => {
    const uno = (desde: string, hasta: string) => fila([bloqueo({ desde, hasta })]).bloqueos[0];
    expect(uno("2026-12-08", "2026-12-10")).toMatchObject({
      primeraLinea: "Bloqueo",
      segundaLinea: "hasta 16:00",
      conMarca: true,
      delDia: false,
      cuando: "08/12/2026 10:00 – 10/12/2026 16:00",
      descripcion: "102, 08/12/2026 10:00 – 10/12/2026 16:00",
    });
    // Cortado a la izquierda: el final se ve. Cortado a la derecha: no se anuncia una hora en el borde.
    expect(uno("2026-12-05", "2026-12-09")?.segundaLinea).toBe("hasta 16:00");
    expect(uno("2026-12-12", "2026-12-16")).toMatchObject({
      segundaLinea: "Limpieza",
      conMarca: false,
    });
    expect(uno("2026-12-13", "2026-12-14")).toMatchObject({ segundaLinea: "Limpieza" });
    // De una noche queda el ícono; la hora se lee igual.
    expect(uno("2026-12-08", "2026-12-09")).toMatchObject({
      mini: true,
      segundaLinea: "hasta 16:00",
    });
  });

  it("sin fin llega al borde y dice «Sin fecha de fin», sin noches; también si empezó antes de la vista", () => {
    const sinFin = { hasta: "9999-12-31", sinFin: true, horaHasta: null };
    expect(fila([bloqueo(sinFin)]).bloqueos[0]).toMatchObject({
      inicio: 2.5,
      cortadaALaDerecha: true,
      segundaLinea: "Sin fecha de fin",
      cuando: "09/12/2026 10:00 · Sin fecha de fin",
    });
    expect(
      fila([bloqueo({ ...sinFin, desde: "2026-11-01", horaDesde: null })]).bloqueos[0],
    ).toMatchObject({
      inicio: 0,
      largo: 7,
      cortadaALaIzquierda: true,
      cuando: "01/11/2026 · Sin fecha de fin",
    });
  });

  it("uno por noches sigue igual: motivo, sin línea de horas y sin franjas", () => {
    const f = fila([bloqueo({ ...noches, hasta: "2026-12-11" })]);
    expect(f.bloqueos[0]).toMatchObject({
      primeraLinea: "Bloqueo",
      segundaLinea: "Limpieza",
      cuando: null,
      conMarca: false,
      descripcion: "102",
    });
    expect(f.franjas).toBe(0);
  });

  it("dos el mismo día van en dos franjas, por hora de comienzo, sin ocultar ninguno", () => {
    const f = fila([
      bloqueo({ id: "tarde", horaDesde: "14:00", horaHasta: "16:00" }),
      bloqueo({ id: "manana", horaDesde: "08:00", horaHasta: "10:00" }),
    ]);
    expect(f.bloqueos.map((b) => [b.id, b.franja])).toEqual([
      ["manana", 0],
      ["tarde", 1],
    ]);
    expect(f.franjas).toBe(2);
  });

  it("el día en que termina uno por noches, o llega o sale una reserva, van aparte", () => {
    const conNoches = fila([
      bloqueo({ id: "noches", ...noches, desde: "2026-12-07", hasta: "2026-12-09" }),
      bloqueo({ id: "hora" }),
    ]);
    expect(conNoches.bloqueos.map((b) => b.franja)).toEqual([0, 1]);
    expect(conNoches.franjas).toBe(2);
    // La «e1» está en la 101 del 10 al 13.
    for (const dia of ["2026-12-10", "2026-12-13"]) {
      const f = filaDe(
        armar({ bloqueos: [bloqueo({ habitacionId: "h101", desde: dia, hasta: dia })] }),
        "h101",
      );
      expect(f?.franjas).toBe(1);
    }
    // Sin superposición, la fila no cambia.
    expect(fila([bloqueo()]).franjas).toBe(0);
  });

  it("dos que no se pisan comparten la franja cuando hay una reserva debajo", () => {
    const f = filaDe(
      armar({
        bloqueos: [
          bloqueo({ id: "a", habitacionId: "h101", desde: "2026-12-08", hasta: "2026-12-08" }),
          bloqueo({ id: "b", habitacionId: "h101", desde: "2026-12-11", hasta: "2026-12-11" }),
        ],
      }),
      "h101",
    );
    expect(f?.bloqueos.map((b) => b.franja)).toEqual([0, 0]);
    expect(f?.franjas).toBe(1);
  });
});

describe("filtros en pantalla", () => {
  const barra = (parcial: Partial<BarraDelCalendario> = {}) => ({
    buscable: paraBuscar("Núñez, Rolando 201"),
    llegaHoy: false,
    saleHoy: false,
    enLaCasa: false,
    ...parcial,
  });
  it("la búsqueda ignora mayúsculas y tildes y mira el huésped y la habitación", () => {
    expect(coincideLaBarra(barra(), "nunez", null)).toBe(true);
    expect(coincideLaBarra(barra(), "  ROLANDO ", null)).toBe(true);
    expect(coincideLaBarra(barra(), "201", null)).toBe(true);
    expect(coincideLaBarra(barra(), "202", null)).toBe(false);
    expect(coincideLaBarra(barra(), "", null)).toBe(true);
  });
  it("cada cuadro deja resaltadas sus reservas y apaga las demás", () => {
    expect(coincideLaBarra(barra({ llegaHoy: true }), "", "llegadas")).toBe(true);
    expect(coincideLaBarra(barra(), "", "llegadas")).toBe(false);
    expect(coincideLaBarra(barra({ saleHoy: true }), "", "salidas")).toBe(true);
    expect(coincideLaBarra(barra({ llegaHoy: true }), "", "salidas")).toBe(false);
    expect(coincideLaBarra(barra({ enLaCasa: true }), "", "casa")).toBe(true);
    expect(coincideLaBarra(barra(), "", "casa")).toBe(false);
  });
  it("la búsqueda y el cuadro se suman", () => {
    expect(coincideLaBarra(barra({ llegaHoy: true }), "nunez", "llegadas")).toBe(true);
    expect(coincideLaBarra(barra({ llegaHoy: true }), "otro", "llegadas")).toBe(false);
  });
});
