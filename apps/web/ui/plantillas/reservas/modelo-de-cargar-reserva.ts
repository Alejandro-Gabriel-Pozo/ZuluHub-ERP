import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { puede } from "./modelo-de-reservas";
import { RUTA_DE_CALENDARIO } from "./rutas-de-reservas";
import type { HabitacionOfrecida } from "./tarjetas-de-cargar-reserva";

/**
 * El modelo de vista de «Cargar reserva» (maqueta v1, DEC-RES-043): de lo que entrega la composición (`verLaCargaDeReserva`), lo que ofrece el formulario y sus textos, y NADA más. Puro: sin
 * React ni servidor. Los textos salen del catálogo (`reservas.cargar_reserva.*` y los ya aprobados que la maqueta reusa); no se arma ningún texto nuevo. Pruebas: `test/web/modelo-de-cargar-reserva.test.ts`.
 *
 * Reglas:
 *  - **El formulario sale solo con la oferta** (`estadias.crear`; solo una ayuda: decide el guard) y solo si hay una habitación que admite algún armado activo: sin una de las dos, no sale nada. Todo lo
 *    que no sea exactamente `true` cierra.
 *  - **El producto de cada habitación lista solo los armados que ESA habitación admite**: «Habitación {tipo} {armado}» con los nombres reales; la cama, las activas que ofrece el armado.
 *  - **Las fechas se ofrecen desde hoy** (el día de negocio que fija el servidor); es una ayuda del selector: la regla la decide el servidor.
 *  - **El documento es solo del titular** (DEC-RES-042): tipo y número una vez, no por huésped.
 */

type Opcion = Readonly<{ valor: string; etiqueta: string }>;

export type DatosDeCargarReserva = Readonly<{
  hoy: string;
  maximoDeHabitaciones: number;
  /** Hay habitaciones y ninguna tiene un armado activo asignado. */
  faltaAsignarArmado: boolean;
  habitaciones: readonly Readonly<{
    id: string;
    nombre: string;
    tipo: string;
    productos: readonly Readonly<{
      id: string;
      nombre: string;
      plazas: number;
      camas: readonly Readonly<{ id: string; nombre: string; descripcion: string }>[];
    }>[];
  }>[];
}>;

/** Los textos del formulario, ya resueltos una vez. `noche`, `noches` y `ocupantes` traen sus marcadores (`{n}`, `{m}`) para llenarlos en la pantalla. */
export type TextosDeCargarReserva = Readonly<{
  huesped: string;
  titular: string;
  telefono: string;
  email: string;
  tipoDeDocumento: string;
  numeroDeDocumento: string;
  habitaciones: string;
  habitacionN: string;
  habitacion: string;
  entrada: string;
  salida: string;
  noche: string;
  noches: string;
  producto: string;
  cama: string;
  adultos: string;
  menores: string;
  importe: string;
  ocupantes: string;
  agregar: string;
  quitar: string;
  nota: string;
  guardar: string;
  cancelar: string;
  /** El aviso de huésped recurrente (DEC-RES-045). */
  huespedYaSeAlojo: string;
  /** La opción vacía del tipo de documento y de la cama. */
  sinElegir: string;
}>;

export type FormularioDeReservaArmado = Readonly<{
  textos: TextosDeCargarReserva;
  hoy: string;
  maximoDeHabitaciones: number;
  habitaciones: readonly HabitacionOfrecida[];
  tiposDeDocumento: readonly Opcion[];
  /** Adónde vuelve «Cancelar» y adónde va la pantalla al guardar: el Calendario. */
  rutaDelCalendario: string;
}>;

/** Los tipos de documento que ofrece la maqueta (de los que acepta el servidor), con el valor con el que viajan. */
/** Los tipos de documento que ofrecen «Cargar reserva» y «Editar» de la ficha de la reserva (DEC-RES-042), con su texto. */
export const TIPOS_DE_DOCUMENTO = [
  { valor: "DNI", clave: "fiscal.pantalla.documento_dni" },
  { valor: "CUIT", clave: "fiscal.pantalla.documento_cuit" },
  { valor: "PASAPORTE", clave: "fiscal.pantalla.documento_pasaporte" },
] as const;

function textosDeCargarReserva(d: DiccionarioResuelto): TextosDeCargarReserva {
  return {
    huesped: texto(d, "reservas.cargar_reserva.huesped"),
    titular: texto(d, "fiscal.pantalla.config_cert_titular"),
    telefono: texto(d, "sucursal.telefono"),
    email: texto(d, "clientes.formulario.email"),
    tipoDeDocumento: texto(d, "clientes.formulario.tipo_de_documento"),
    numeroDeDocumento: texto(d, "ventas_cargadas.carga.numero_de_documento"),
    habitaciones: texto(d, "reservas.habitaciones.titulo"),
    habitacionN: texto(d, "reservas.cargar_reserva.habitacion_n"),
    habitacion: texto(d, "reservas.bloqueos.habitacion"),
    entrada: texto(d, "stock.accion.entrada"),
    salida: texto(d, "stock.accion.salida"),
    noche: texto(d, "reservas.calendario.noche"),
    noches: texto(d, "reservas.calendario.noches"),
    producto: texto(d, "catalogo.opciones.producto"),
    cama: texto(d, "reservas.camas.ventana.titulo"),
    adultos: texto(d, "reservas.cargar_reserva.adultos"),
    menores: texto(d, "reservas.cargar_reserva.menores"),
    importe: texto(d, "ventas.cobro.importe"),
    ocupantes: texto(d, "reservas.cargar_reserva.ocupantes"),
    agregar: texto(d, "reservas.habitaciones.agregar"),
    quitar: texto(d, "catalogo.accion.quitar"),
    nota: texto(d, "clientes.formulario.nota"),
    guardar: texto(d, "catalogo.accion.guardar"),
    cancelar: texto(d, "catalogo.accion.cancelar"),
    huespedYaSeAlojo: texto(d, "reservas.cargar_reserva.huesped_ya_se_alojo"),
    sinElegir: texto(d, "fiscal.pantalla.listado_sin_documento"),
  };
}

/** El formulario con lo que ofrece; `null` sin la oferta o sin una habitación que admita algún armado activo. */
/** Una habitación con sus productos y camas, con las etiquetas de la maqueta («101 · Estándar», «Habitación Estándar Single», «Single (1 cama de una plaza)»). La usan «Cargar reserva» y «Cambiar producto» de la ficha. */
export function habitacionOfrecida(
  h: DatosDeCargarReserva["habitaciones"][number],
  rotuloDeHabitacion: string,
): HabitacionOfrecida {
  return {
    id: h.id,
    etiqueta: `${h.nombre} · ${h.tipo}`,
    productos: h.productos.map((p) => ({
      id: p.id,
      etiqueta: `${rotuloDeHabitacion} ${h.tipo} ${p.nombre}`,
      plazas: p.plazas,
      camas: p.camas.map((c) => ({ id: c.id, etiqueta: `${c.nombre} (${c.descripcion})` })),
    })),
  };
}

/** Por qué no hay formulario, cuando es algo que la persona puede resolver: ninguna habitación tiene un armado asignado (DEC-RES-074). Sin la oferta de cargar no se dice nada. */
export function avisoDeCargarReserva(
  datos: DatosDeCargarReserva,
  ofertas: Readonly<{ crearReserva?: boolean | undefined }>,
  d: DiccionarioResuelto = {},
): string | null {
  return puede(ofertas.crearReserva) && datos.faltaAsignarArmado
    ? texto(d, "reservas.cargar_reserva.sin_armado")
    : null;
}

export function armarElFormularioDeReserva(
  datos: DatosDeCargarReserva,
  ofertas: Readonly<{ crearReserva?: boolean | undefined }>,
  d: DiccionarioResuelto = {},
): FormularioDeReservaArmado | null {
  if (!puede(ofertas.crearReserva)) return null;
  const rotuloDeHabitacion = texto(d, "reservas.bloqueos.habitacion");
  const habitaciones: HabitacionOfrecida[] = datos.habitaciones
    .filter((h) => h.productos.length > 0)
    .map((h) => habitacionOfrecida(h, rotuloDeHabitacion));
  if (habitaciones.length === 0) return null;
  return {
    textos: textosDeCargarReserva(d),
    hoy: datos.hoy,
    maximoDeHabitaciones: datos.maximoDeHabitaciones,
    habitaciones,
    tiposDeDocumento: TIPOS_DE_DOCUMENTO.map((t) => ({
      valor: t.valor,
      etiqueta: texto(d, t.clave),
    })),
    rutaDelCalendario: RUTA_DE_CALENDARIO,
  };
}
