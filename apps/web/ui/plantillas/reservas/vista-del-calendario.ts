/**
 * Lo que la pantalla «Calendario» de Reservas dibuja (maqueta v8 del dueño; DEC-RES-041), ya con todo resuelto: textos, posiciones y filtros. Lo arma `modelo-del-calendario.ts` (puro, sin React) y lo
 * consume `CalendarioDeHabitaciones.cliente.tsx`, que solo guarda lo del navegador (qué cuadro está encendido, la búsqueda, los tipos elegidos, lo plegado y la ventana abierta). Este archivo no
 * importa el vocabulario: el navegador lo carga entero. Las pruebas están en `test/web/modelo-del-calendario.test.ts`.
 */

export type EnlaceDelCalendario = Readonly<{ href: string; texto: string }>;

export type EstadoDeLaBarra = "confirmada" | "en_casa" | "finalizada";

type VentanaDeUnaBarra = Readonly<{
  titulo: string;
  /** «Confirmada», «En la casa» o «Finalizada». */
  estado: string;
  /** «Grupo» si la reserva tiene varias habitaciones; `null` si no. */
  grupo: string | null;
  /** «Habitación 101». */
  habitacion: string;
  /** «Doble matrimonial · Matrimonial»; `null` si no se eligió ninguno. */
  armadoYCama: string | null;
  /** «12/12/2026 – 15/12/2026 · 3 noches». */
  fechas: string;
  /** «Ver reserva» hacia la pantalla de la reserva; `null` en una estadía suelta (sin reserva). Solo hay barras si la persona puede ver estadías, que es lo que esa pantalla exige. */
  enlace: EnlaceDelCalendario | null;
}>;

export type BarraDelCalendario = Readonly<{
  id: string;
  estado: EstadoDeLaBarra;
  grupo: boolean;
  huesped: string;
  /** «3 noches · Doble matrimonial». */
  segundaLinea: string;
  /** Lo que el lector de pantalla lee además de lo que se ve: estado, habitación, armado, cama y fechas. Se suma al texto visible (así el nombre accesible empieza por lo que se ve). */
  descripcion: string;
  /** Desde dónde empieza, en días desde el comienzo de la vista (la tarde de la entrada: medio día de más), y cuánto dura. */
  inicio: number;
  largo: number;
  cortadaALaIzquierda: boolean;
  cortadaALaDerecha: boolean;
  /** Tan corta que solo cabe el ícono. */
  mini: boolean;
  /** Lo que se busca en ella, en minúsculas y sin tildes: el huésped y la habitación. */
  buscable: string;
  llegaHoy: boolean;
  saleHoy: boolean;
  enLaCasa: boolean;
  ventana: VentanaDeUnaBarra;
}>;

export type BloqueoDelCalendarioArmado = Readonly<{
  id: string;
  /** El nombre de la habitación: se suma al texto visible («Bloqueo», el motivo). */
  descripcion: string;
  inicio: number;
  largo: number;
  cortadaALaIzquierda: boolean;
  cortadaALaDerecha: boolean;
  mini: boolean;
  /** Empieza y termina el mismo día (ninguna noche): ocupa la celda del día y dice sus dos horas. */
  delDia: boolean;
  /** «Bloqueo»; en el del mismo día, «10:00 –». */
  primeraLinea: string;
  /** El motivo, «hasta 16:00», «Sin fecha de fin» o, en el del mismo día, «16:00». */
  segundaLinea: string;
  /** La segunda línea es una hora o «Sin fecha de fin»: no se esconde al ir en franja. */
  conMarca: boolean;
  /** En qué franja va (de arriba abajo, desde 0) cuando la fila tiene franjas. */
  franja: number;
  motivo: string;
  /** Comienzo y fin de uno con hora o sin fin; `null` en uno por noches. */
  cuando: string | null;
  /** «Bloqueo · 101» y el enlace a «Bloqueos»; `null` si la persona no ve esa pantalla. */
  titulo: string;
  enlace: EnlaceDelCalendario | null;
}>;

export type FilaDeHabitacion = Readonly<{
  id: string;
  nombre: string;
  /** Los armados que admite, unidos con « · »; `null` si no se conocen. */
  subtitulo: string | null;
  barras: readonly BarraDelCalendario[];
  bloqueos: readonly BloqueoDelCalendarioArmado[];
  /** Cuántas franjas de bloqueos van debajo de las reservas; 0 si ningún bloqueo se pisa. */
  franjas: number;
}>;

type CupoDelTipo = Readonly<{ libres: number; sinLibres: boolean; etiqueta: string }>;

export type TipoDelCalendarioArmado = Readonly<{
  id: string;
  nombre: string;
  /** «3 habitaciones». */
  subtitulo: string;
  cupos: readonly CupoDelTipo[];
  filas: readonly FilaDeHabitacion[];
}>;

type DiaDelCalendario = Readonly<{
  fecha: string;
  /** «lun». */
  diaDeLaSemana: string;
  numero: number;
  /** Lo que el lector de pantalla lee además de lo que se ve («Resumen del día · 12/12 · 100 %»). */
  descripcion: string;
  /** El porcentaje de ocupación de todo el hotel, 0 a 100. */
  porcentaje: number;
  textoDelPorcentaje: string;
  esHoy: boolean;
  esFinDeSemana: boolean;
}>;

export type TarjetaDeCifras = Readonly<{
  nombre: string;
  porcentaje: string;
  cifras: readonly Readonly<{ rotulo: string; valor: number }>[];
}>;

export type ResumenDelDia = Readonly<{
  titulo: string;
  todo: TarjetaDeCifras;
  tipos: readonly TarjetaDeCifras[];
}>;

export type CuadroDelCalendario = Readonly<{
  clave: "ocupacion" | "llegadas" | "salidas" | "casa";
  texto: string;
  valor: string;
}>;

type TextosDelCalendario = Readonly<{
  titulo: string;
  habitacion: string;
  buscar: string;
  /** Rótulo del campo para saltar a una fecha. */
  fecha: string;
  referencias: string;
  cerrar: string;
  grupo: string;
}>;

export type CalendarioArmado = Readonly<{
  periodo: string;
  vista: "semana" | "mes";
  /** Cuántas noches se ven. */
  noches: number;
  anterior: EnlaceDelCalendario;
  siguiente: EnlaceDelCalendario;
  hoy: EnlaceDelCalendario;
  /** El día elegido en el campo de fecha («2026-12-12») y la dirección a la que se agrega para ver su semana o su mes. */
  irAFecha: Readonly<{ valor: string; base: string }>;
  semana: EnlaceDelCalendario;
  mes: EnlaceDelCalendario;
  /** «Bloquear una habitación» hacia «Bloqueos»; `null` sin permiso de bloquear. */
  bloquear: EnlaceDelCalendario | null;
  /** «Nueva reserva» hacia «Cargar reserva»; `null` sin permiso de cargar reservas. */
  nuevaReserva: EnlaceDelCalendario | null;
  cuadros: readonly CuadroDelCalendario[];
  dias: readonly DiaDelCalendario[];
  /** El resumen de cada día visible (mismo orden que `dias`) y el de hoy. */
  resumenes: readonly ResumenDelDia[];
  resumenDeHoy: ResumenDelDia;
  tipos: readonly TipoDelCalendarioArmado[];
  leyenda: readonly Readonly<{ clave: EstadoDeLaBarra | "grupo" | "bloqueo"; texto: string }>[];
  /** «No hay habitaciones cargadas.»; `null` si hay. */
  vacio: string | null;
  textos: TextosDelCalendario;
}>;

/** Cuál de los cuadros de arriba está encendido: deja resaltadas esas reservas y apaga las demás. */
export type FiltroDeLosCuadros = "llegadas" | "salidas" | "casa" | null;

/** El texto sin tildes ni mayúsculas, para comparar lo que se escribe con lo que se busca. */
export const paraBuscar = (texto: string): string =>
  texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** ¿La barra coincide con lo escrito y con el cuadro encendido? Una que no coincide se apaga (sigue en su lugar). La búsqueda es EN PANTALLA: no viaja al servidor. */
export function coincideLaBarra(
  barra: Pick<BarraDelCalendario, "buscable" | "llegaHoy" | "saleHoy" | "enLaCasa">,
  consulta: string,
  filtro: FiltroDeLosCuadros,
): boolean {
  const buscada = paraBuscar(consulta.trim());
  if (buscada !== "" && !barra.buscable.includes(buscada)) return false;
  if (filtro === "llegadas") return barra.llegaHoy;
  if (filtro === "salidas") return barra.saleHoy;
  if (filtro === "casa") return barra.enLaCasa;
  return true;
}
