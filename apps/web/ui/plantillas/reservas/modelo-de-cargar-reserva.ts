import type { TextosDelConsejo } from "./modelo-del-consejo";
import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { puede } from "./modelo-de-reservas";
import { RUTA_DE_ARMADOS, RUTA_DE_CALENDARIO, RUTA_DE_HABITACIONES } from "./rutas-de-reservas";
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
  /** Los nombres de las habitaciones cuyo armado asignado no tiene camas. */
  sinCamas: readonly string[];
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
  consejo: TextosDelConsejo;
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
    ocupantes: texto(d, "reservas.cargar_reserva.ocupantes"),
    agregar: texto(d, "reservas.habitaciones.agregar"),
    quitar: texto(d, "catalogo.accion.quitar"),
    nota: texto(d, "clientes.formulario.nota"),
    guardar: texto(d, "catalogo.accion.guardar"),
    cancelar: texto(d, "catalogo.accion.cancelar"),
    huespedYaSeAlojo: texto(d, "reservas.cargar_reserva.huesped_ya_se_alojo"),
    sinElegir: texto(d, "fiscal.pantalla.listado_sin_documento"),
    consejo: textosDelConsejo(d),
  };
}

/** Los textos del aviso por capacidad, ya resueltos; los usan «Cargar reserva» y «Editar». */
export function textosDelConsejo(d: DiccionarioResuelto = {}): TextosDelConsejo {
  return {
    admite: texto(d, "reservas.consejo.admite"),
    salidaAlCargar: texto(d, "reservas.consejo.salida_al_cargar"),
    salidaAlEditar: texto(d, "reservas.consejo.salida_al_editar"),
    varias: texto(d, "reservas.consejo.varias"),
    noAlcanzan: texto(d, "reservas.consejo.no_alcanzan"),
    repartir: texto(d, "reservas.consejo.repartir"),
    recomendado: texto(d, "reservas.consejo.recomendado"),
    otros: texto(d, "reservas.consejo.otros"),
    elegir: texto(d, "reservas.consejo.elegir"),
    adulto: texto(d, "reservas.capacidad.resumen.adulto"),
    adultos: texto(d, "reservas.capacidad.resumen.adultos"),
    menor: texto(d, "reservas.capacidad.resumen.menor"),
    menores: texto(d, "reservas.capacidad.resumen.menores"),
    plaza: texto(d, "reservas.capacidad.resumen.plaza"),
    plazas: texto(d, "reservas.capacidad.resumen.plazas"),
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

/** Un aviso de lo que falta para cargar, con su salida: el enlace para quien puede resolverlo, o a quién pedírselo (DEC-PAN-138). */
export type AvisoDeCargarReserva = Readonly<{
  texto: string;
  enlace: Readonly<{ texto: string; href: string }> | null;
  pedir: string | null;
}>;

/**
 * Lo que la persona puede resolver para que se ofrezcan habitaciones: ninguna tiene un armado asignado (DEC-RES-074), o hay habitaciones cuyo armado no tiene camas (DEC-RES-171). Sin la oferta de
 * cargar no se dice nada. El armado se asigna desde «Habitaciones» y sus camas, desde «Armados».
 */
export function avisosDeCargarReserva(
  datos: DatosDeCargarReserva,
  ofertas: Readonly<{
    crearReserva?: boolean | undefined;
    editarHabitacion?: boolean | undefined;
    editarArmado?: boolean | undefined;
  }>,
  d: DiccionarioResuelto = {},
): readonly AvisoDeCargarReserva[] {
  if (!puede(ofertas.crearReserva)) return [];
  const salida = (
    puedeResolver: boolean | undefined,
    enlace: Readonly<{ texto: string; href: string }>,
    permiso: ClaveDeTexto,
  ) =>
    puede(puedeResolver)
      ? { enlace, pedir: null }
      : {
          enlace: null,
          pedir: texto(d, "reservas.cargar_reserva.pedirlo", { permiso: texto(d, permiso) }),
        };
  const avisos: AvisoDeCargarReserva[] = [];
  if (datos.faltaAsignarArmado) {
    avisos.push({
      texto: texto(d, "reservas.cargar_reserva.sin_armado"),
      ...salida(
        ofertas.editarHabitacion,
        { texto: texto(d, "reservas.habitaciones.titulo"), href: RUTA_DE_HABITACIONES },
        "roles.accion.habitaciones.editar",
      ),
    });
  }
  if (datos.sinCamas.length > 0) {
    avisos.push({
      texto: texto(d, "reservas.cargar_reserva.sin_camas", {
        habitaciones: datos.sinCamas.join(", "),
      }),
      ...salida(
        ofertas.editarArmado,
        { texto: texto(d, "reservas.armados.titulo"), href: RUTA_DE_ARMADOS },
        "roles.accion.armados.editar",
      ),
    });
  }
  return avisos;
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
