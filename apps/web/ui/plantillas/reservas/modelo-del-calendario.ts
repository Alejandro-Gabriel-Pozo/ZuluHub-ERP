import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import {
  anioDe,
  civil,
  diaAnterior,
  diaYMesCortos,
  diaYMesNumericos,
  esFinDeSemana,
  esMini,
  mesYAnio,
  nombreDelDia,
  numeroDelDia,
  posicionDeLaBarra,
} from "./fechas-del-calendario";
import { puede, type OfertasDeLaPantalla } from "./modelo-de-reservas";
import {
  RUTA_DE_BLOQUEOS,
  RUTA_DE_CALENDARIO,
  RUTA_DE_CARGAR_RESERVA,
  rutaDeLaReserva,
} from "./rutas-de-reservas";
import {
  paraBuscar,
  type BarraDelCalendario,
  type BloqueoDelCalendarioArmado,
  type CalendarioArmado,
  type CuadroDelCalendario,
  type EnlaceDelCalendario,
  type EstadoDeLaBarra,
  type FilaDeHabitacion,
  type ResumenDelDia,
  type TarjetaDeCifras,
  type TipoDelCalendarioArmado,
} from "./vista-del-calendario";

/**
 * El modelo de vista del «Calendario» de Reservas (maqueta v8 del dueño, 12/12/2026; DEC-RES-041): de lo que entrega la composición (`calendario-web.ts`, que la interfaz no importa), lo que se
 * dibuja: la semana o el mes, un cuadro por cosa de hoy, la ocupación de cada día, cada tipo con sus libres, cada habitación con sus barras de estadía y sus bloqueos, y el resumen del día. Puro: sin
 * React ni servidor. Los textos salen del catálogo (`reservas.calendario.*` y los ya aprobados que la maqueta reusa); no se arma ningún texto nuevo, solo se unen los existentes con « · ».
 *
 * Reglas (cada una con su prueba en `test/web/modelo-del-calendario.test.ts`):
 *  - **Solo lo que el servidor entregó.** Sin estadías (la persona no las puede ver) no hay barras ni los tres cuadros de hoy que salen de ellas; sin bloqueos, ni barras de bloqueo; sin armados, la
 *    fila de la habitación no los nombra. Nunca se completa nada.
 *  - **Una barra por estadía, en la habitación de hoy**, de la tarde de la entrada a la mañana de la salida (`posicionDeLaBarra`). Una estadía que no cae adentro de la vista, o de una habitación
 *    que no figura, no se dibuja. Una reserva con más de una estadía en la vista se marca como grupo.
 *  - **«Ver reserva» en la ventana de una reserva** (DEC-RES-046): solo si la estadía es de una reserva; las barras solo existen si la persona puede ver estadías, que es el permiso de esa pantalla.
 *  - **«Bloquear una habitación» solo con la oferta de bloquear** (una ayuda: la pantalla de bloqueos vuelve a exigir el permiso). El enlace de un bloqueo a «Bloqueos» solo si se pudieron leer.
 *  - **La dirección lleva solo la vista y el día**; el rango lo fija el servidor. «Hoy» no lleva día.
 */

/** Lo que entrega la composición (`src/composicion/calendario-web.ts`, que la interfaz no importa). */
export type CupoDeLaNocheDelCalendario = Readonly<{
  habitaciones: number;
  bloqueadas: number;
  habilitadas: number;
  ocupadas: number;
  libres: number;
  ocupacionPorcentaje: number;
}>;

export type DatosDelCalendario = Readonly<{
  hoy: string;
  vista: "semana" | "mes";
  desde: string;
  hasta: string;
  anterior: string;
  siguiente: string;
  noches: readonly string[];
  totales: readonly CupoDeLaNocheDelCalendario[];
  tipos: readonly Readonly<{
    id: string;
    nombre: string;
    cupos: readonly CupoDeLaNocheDelCalendario[];
    habitaciones: readonly Readonly<{
      id: string;
      nombre: string;
      armados: readonly string[] | null;
    }>[];
  }>[];
  deHoy: Readonly<{
    totales: CupoDeLaNocheDelCalendario;
    tipos: readonly Readonly<{ id: string; nombre: string; cupo: CupoDeLaNocheDelCalendario }>[];
    llegadas: number | null;
    salidas: number | null;
    enLaCasa: number | null;
  }>;
  estadias:
    | readonly Readonly<{
        id: string;
        reservaId: string | null;
        habitacionId: string;
        huesped: string;
        estado: "CONFIRMADA" | "EN_CASA" | "FINALIZADA";
        entrada: string;
        salida: string;
        noches: number;
        armado: string | null;
        cama: string | null;
      }>[]
    | null;
  bloqueos:
    | readonly Readonly<{
        id: string;
        habitacionId: string;
        desde: string;
        hasta: string;
        motivo: string;
      }>[]
    | null;
}>;

type Estadia = NonNullable<DatosDelCalendario["estadias"]>[number];
type Bloqueo = NonNullable<DatosDelCalendario["bloqueos"]>[number];

const ESTADOS: Readonly<Record<Estadia["estado"], EstadoDeLaBarra>> = {
  CONFIRMADA: "confirmada",
  EN_CASA: "en_casa",
  FINALIZADA: "finalizada",
};

const direccion = (vista: string, desde: string | null): string =>
  `${RUTA_DE_CALENDARIO}?vista=${vista}${desde === null ? "" : `&desde=${desde}`}`;

const porcentaje = (n: number): string => `${String(n)} %`;

function periodoDe(datos: DatosDelCalendario): string {
  if (datos.vista === "mes") return mesYAnio(datos.desde);
  const ultimo = diaAnterior(datos.hasta);
  return `${diaYMesCortos(datos.desde)} – ${diaYMesCortos(ultimo)} ${anioDe(ultimo)}`;
}

function tarjeta(
  nombre: string,
  c: CupoDeLaNocheDelCalendario,
  d: DiccionarioResuelto,
): TarjetaDeCifras {
  return {
    nombre,
    porcentaje: porcentaje(c.ocupacionPorcentaje),
    cifras: [
      { rotulo: texto(d, "reservas.habitaciones.titulo"), valor: c.habitaciones },
      { rotulo: texto(d, "reservas.calendario.no_habilitadas"), valor: c.bloqueadas },
      { rotulo: texto(d, "reservas.calendario.reservadas"), valor: c.ocupadas },
      { rotulo: texto(d, "salon.texto.estado_libres"), valor: c.libres },
    ],
  };
}

function resumenDelDia(
  fecha: string,
  todo: CupoDeLaNocheDelCalendario,
  tipos: readonly Readonly<{ nombre: string; cupo: CupoDeLaNocheDelCalendario }>[],
  d: DiccionarioResuelto,
): ResumenDelDia {
  return {
    titulo: tituloDelResumen(fecha, d),
    todo: tarjeta(texto(d, "reservas.calendario.todo_el_hotel"), todo, d),
    tipos: tipos.map((t) => tarjeta(t.nombre, t.cupo, d)),
  };
}

const tituloDelResumen = (fecha: string, d: DiccionarioResuelto): string =>
  `${texto(d, "reservas.calendario.resumen_del_dia")} · ${nombreDelDia(fecha)} ${diaYMesNumericos(fecha)}`;

const cuantasNoches = (n: number, d: DiccionarioResuelto): string =>
  n === 1
    ? texto(d, "reservas.calendario.noche")
    : texto(d, "reservas.calendario.noches", { n: String(n) });

function barraDeEstadia(
  e: Estadia,
  nombreDeLaHabitacion: string,
  esGrupo: boolean,
  datos: DatosDelCalendario,
  d: DiccionarioResuelto,
): BarraDelCalendario | null {
  const posicion = posicionDeLaBarra(datos.desde, e.entrada, e.salida, datos.noches.length);
  if (posicion === null) return null;
  const estado = ESTADOS[e.estado];
  const textoDelEstado = texto(
    d,
    estado === "confirmada"
      ? "reservas.calendario.estado_a_llegar"
      : estado === "en_casa"
        ? "reservas.calendario.en_la_casa"
        : "reservas.calendario.finalizada",
  );
  const noches = cuantasNoches(e.noches, d);
  const armadoYCama = [e.armado, e.cama].filter((x): x is string => x !== null);
  const fechas = `${fechaParaMostrar(civil(e.entrada))} – ${fechaParaMostrar(civil(e.salida))}`;
  return {
    id: e.id,
    estado,
    grupo: esGrupo,
    huesped: e.huesped,
    segundaLinea: [noches, ...(e.armado === null ? [] : [e.armado])].join(" · "),
    descripcion: [textoDelEstado, nombreDeLaHabitacion, ...armadoYCama, fechas].join(", "),
    ...posicion,
    mini: esMini(posicion.largo),
    buscable: paraBuscar(`${e.huesped} ${nombreDeLaHabitacion}`),
    llegaHoy: e.entrada === datos.hoy,
    saleHoy: e.salida === datos.hoy,
    enLaCasa: e.estado === "EN_CASA",
    ventana: {
      titulo: e.huesped,
      estado: textoDelEstado,
      grupo: esGrupo ? texto(d, "reservas.calendario.grupo") : null,
      habitacion: `${texto(d, "reservas.calendario.habitacion")} ${nombreDeLaHabitacion}`,
      armadoYCama: armadoYCama.length === 0 ? null : armadoYCama.join(" · "),
      fechas: `${fechas} · ${noches}`,
      enlace:
        e.reservaId === null
          ? null
          : { href: rutaDeLaReserva(e.reservaId), texto: texto(d, "reservas.reserva.ver_reserva") },
    },
  };
}

function barraDeBloqueo(
  b: Bloqueo,
  nombreDeLaHabitacion: string,
  datos: DatosDelCalendario,
  d: DiccionarioResuelto,
): BloqueoDelCalendarioArmado | null {
  const posicion = posicionDeLaBarra(datos.desde, b.desde, b.hasta, datos.noches.length);
  if (posicion === null) return null;
  const nombre = texto(d, "reservas.calendario.bloqueo");
  return {
    id: b.id,
    descripcion: nombreDeLaHabitacion,
    ...posicion,
    mini: esMini(posicion.largo),
    motivo: b.motivo,
    titulo: `${nombre} · ${nombreDeLaHabitacion}`,
    enlace: { href: RUTA_DE_BLOQUEOS, texto: texto(d, "reservas.bloqueos.titulo") },
  };
}

function tiposArmados(
  datos: DatosDelCalendario,
  d: DiccionarioResuelto,
): TipoDelCalendarioArmado[] {
  const reservas = new Map<string, number>();
  for (const e of datos.estadias ?? []) {
    if (e.reservaId !== null) reservas.set(e.reservaId, (reservas.get(e.reservaId) ?? 0) + 1);
  }
  const libres = texto(d, "salon.texto.estado_libres").toLowerCase();
  return datos.tipos.map((t) => ({
    id: t.id,
    nombre: t.nombre,
    subtitulo:
      t.habitaciones.length === 1
        ? texto(d, "reservas.tipos.habitacion")
        : texto(d, "reservas.tipos.habitaciones", { n: String(t.habitaciones.length) }),
    cupos: t.cupos.map((c, i) => ({
      libres: c.libres,
      sinLibres: c.libres === 0,
      etiqueta: `${t.nombre}, ${diaYMesNumericos(datos.noches[i] ?? datos.desde)}, ${String(c.libres)} ${libres}`,
    })),
    filas: t.habitaciones.map((h): FilaDeHabitacion => ({
      id: h.id,
      nombre: h.nombre,
      subtitulo: h.armados === null || h.armados.length === 0 ? null : h.armados.join(" · "),
      barras: (datos.estadias ?? [])
        .filter((e) => e.habitacionId === h.id)
        .flatMap((e) => {
          const barra = barraDeEstadia(
            e,
            h.nombre,
            e.reservaId !== null && (reservas.get(e.reservaId) ?? 0) > 1,
            datos,
            d,
          );
          return barra === null ? [] : [barra];
        }),
      bloqueos: (datos.bloqueos ?? [])
        .filter((b) => b.habitacionId === h.id)
        .flatMap((b) => {
          const barra = barraDeBloqueo(b, h.nombre, datos, d);
          return barra === null ? [] : [barra];
        }),
    })),
  }));
}

function cuadrosDeHoy(datos: DatosDelCalendario, d: DiccionarioResuelto): CuadroDelCalendario[] {
  const { deHoy } = datos;
  const cuadros: CuadroDelCalendario[] = [
    {
      clave: "ocupacion",
      texto: texto(d, "reservas.calendario.ocupacion_de_hoy"),
      valor: porcentaje(deHoy.totales.ocupacionPorcentaje),
    },
  ];
  if (deHoy.llegadas !== null && deHoy.salidas !== null && deHoy.enLaCasa !== null) {
    cuadros.push(
      {
        clave: "llegadas",
        texto: texto(d, "reservas.calendario.llegadas_hoy"),
        valor: String(deHoy.llegadas),
      },
      {
        clave: "salidas",
        texto: texto(d, "reservas.calendario.salidas_hoy"),
        valor: String(deHoy.salidas),
      },
      {
        clave: "casa",
        texto: texto(d, "reservas.calendario.en_la_casa"),
        valor: String(deHoy.enLaCasa),
      },
    );
  }
  return cuadros;
}

export function armarElCalendario(
  datos: DatosDelCalendario,
  ofertas: Partial<OfertasDeLaPantalla>,
  d: DiccionarioResuelto = {},
): CalendarioArmado {
  const hoyVisible = datos.noches.includes(datos.hoy);
  const ancla = hoyVisible ? null : datos.desde;
  const enlace = (clave: Parameters<typeof texto>[1], href: string): EnlaceDelCalendario => ({
    href,
    texto: texto(d, clave),
  });
  const semana = datos.vista === "semana";
  const resumenes = datos.noches.map((fecha, i) =>
    resumenDelDia(
      fecha,
      datos.totales[i] ?? datos.deHoy.totales,
      datos.tipos.flatMap((t) =>
        t.cupos[i] === undefined ? [] : [{ nombre: t.nombre, cupo: t.cupos[i] }],
      ),
      d,
    ),
  );
  return {
    periodo: periodoDe(datos),
    vista: datos.vista,
    noches: datos.noches.length,
    anterior: enlace(
      semana ? "reservas.calendario.semana_anterior" : "reservas.calendario.mes_anterior",
      direccion(datos.vista, datos.anterior),
    ),
    siguiente: enlace(
      semana ? "reservas.calendario.semana_siguiente" : "reservas.calendario.mes_siguiente",
      direccion(datos.vista, datos.siguiente),
    ),
    hoy: enlace("fiscal.pantalla.listado_periodo_hoy", direccion(datos.vista, null)),
    irAFecha: {
      valor: hoyVisible ? datos.hoy : datos.desde,
      base: `${RUTA_DE_CALENDARIO}?vista=${datos.vista}&desde=`,
    },
    semana: enlace("reservas.calendario.semana", direccion("semana", ancla)),
    mes: enlace("reservas.calendario.mes", direccion("mes", ancla)),
    bloquear: puede(ofertas.crearBloqueo)
      ? enlace("reservas.calendario.bloquear", RUTA_DE_BLOQUEOS)
      : null,
    nuevaReserva: puede(ofertas.crearReserva)
      ? enlace("reservas.calendario.nueva_reserva", RUTA_DE_CARGAR_RESERVA)
      : null,
    cuadros: cuadrosDeHoy(datos, d),
    dias: datos.noches.map((fecha, i) => {
      const pct = datos.totales[i]?.ocupacionPorcentaje ?? 0;
      return {
        fecha,
        diaDeLaSemana: nombreDelDia(fecha),
        numero: numeroDelDia(fecha),
        porcentaje: pct,
        textoDelPorcentaje: porcentaje(pct),
        esHoy: fecha === datos.hoy,
        esFinDeSemana: esFinDeSemana(fecha),
        descripcion: `${texto(d, "reservas.calendario.resumen_del_dia")} · ${diaYMesNumericos(fecha)} · ${porcentaje(pct)}`,
      };
    }),
    resumenes,
    resumenDeHoy: resumenDelDia(
      datos.hoy,
      datos.deHoy.totales,
      datos.deHoy.tipos.map((t) => ({ nombre: t.nombre, cupo: t.cupo })),
      d,
    ),
    tipos: tiposArmados(datos, d),
    leyenda: [
      { clave: "confirmada", texto: texto(d, "reservas.calendario.estado_a_llegar") },
      { clave: "en_casa", texto: texto(d, "reservas.calendario.en_la_casa") },
      { clave: "finalizada", texto: texto(d, "reservas.calendario.finalizada") },
      { clave: "grupo", texto: texto(d, "reservas.calendario.grupo") },
      { clave: "bloqueo", texto: texto(d, "reservas.calendario.bloqueo") },
    ],
    vacio: datos.tipos.length === 0 ? texto(d, "reservas.calendario.vacio") : null,
    textos: {
      titulo: texto(d, "reservas.calendario.titulo"),
      habitacion: texto(d, "reservas.calendario.habitacion"),
      buscar: texto(d, "reservas.calendario.buscar"),
      fecha: texto(d, "fiscal.pantalla.rotulo_fecha"),
      referencias: texto(d, "reservas.calendario.referencias"),
      cerrar: texto(d, "salon.texto.escritorio_cerrar"),
      bloqueo: texto(d, "reservas.calendario.bloqueo"),
      grupo: texto(d, "reservas.calendario.grupo"),
    },
  };
}
