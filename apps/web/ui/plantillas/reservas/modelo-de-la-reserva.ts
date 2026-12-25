import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import { fichaDelTitular, tituloDeLaHabitacion } from "./modelo-de-la-ficha-del-titular";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { rutaDeLaParteNuevaPrecargada } from "../clientes/precarga-de-parte";
import { civil } from "./fechas-del-calendario";
import {
  habitacionOfrecida,
  TIPOS_DE_DOCUMENTO as TIPOS_QUE_SE_OFRECEN,
  type DatosDeCargarReserva,
} from "./modelo-de-cargar-reserva";
import { precioDe, type OfertasDelPrecio, type PrecioLeido } from "./modelo-del-precio";
import { puede, type OfertasDeLaPantalla } from "./modelo-de-reservas";
import { rutaParaVolverDeClientes } from "./rutas-de-reservas";
import { diaDespues } from "./tarjetas-de-cargar-reserva";
import type {
  AvisoDelHuesped,
  BotonDeLaHabitacion,
  ConsumosDeLaTarjeta,
  DatoDelHuesped,
  EstadoDeLaTarjeta,
  ModificarLaHabitacion,
  ReservaArmada,
  TarjetaDeLaReserva,
  TextosDeModificar,
} from "./vista-de-la-reserva";

/**
 * El modelo de vista de la pantalla «Reserva» de Reservas (maqueta v1 del dueño; DEC-RES-046): de lo que entrega la composición (`reserva-web.ts`, que la interfaz no importa), lo que se dibuja: el
 * título con el número, los datos del huésped que existen y una tarjeta por habitación con su estado y las acciones que se le ofrecen. Puro: sin React ni servidor. Los textos salen del catálogo
 * (`reservas.reserva.*` y los ya aprobados que la maqueta reusa); no se arma ningún texto nuevo, solo se unen los existentes.
 *
 * Reglas (cada una con su prueba en `test/web/modelo-de-la-reserva.test.ts`):
 *  - **Cada estado ofrece lo suyo y solo con el permiso de ESA acción** (una ayuda: el servidor vuelve a decidir al ejecutar). Confirmada: entrada, no se presentó y cancelar; en la casa: salida;
 *    finalizada, cancelada y no se presentó: solo se mira.
 *  - **Solo lo que el servidor entregó.** El huésped muestra los datos que existen (el documento, solo del titular y solo si está completo); el producto, lo que se pudo leer; el motivo, solo en una cancelada.
 *  - **Del dinero, solo el precio** por noche y el total (DEC-RES-082, `modelo-del-precio.ts`).
 *  - **Modificar una habitación (DEC-RES-049)**: solo una abierta (confirmada o en la casa). «Editar» y «Cambiar producto» con `editarEstadia` (el segundo, además, si la habitación admite algún
 *    producto que se pudo leer); «Reprogramar» con `reprogramarEstadia` (con el huésped en la casa, la entrada fija); «Vincular cliente» con `editarEstadia`, si la habitación no tiene cliente y hay
 *    clientes activos que se pudieron leer. El cliente vinculado se nombra si se pudo leer; el titular de una habitación, solo si no es el de la primera.
 */

/** Lo que entrega la composición (`src/composicion/reserva-web.ts`, que la interfaz no importa). */
export type DatosDeLaReserva = Readonly<{
  id: string;
  hoy: string;
  numero: number;
  huesped: Readonly<{
    titular: string;
    documentoTipo: string | null;
    documentoNumero: string | null;
    telefono: string | null;
    email: string | null;
    nota: string | null;
    yaSeAlojo: boolean;
  }>;
  habitaciones: readonly Readonly<{
    id: string;
    habitacion: string;
    estado: "CONFIRMADA" | "EN_CASA" | "FINALIZADA" | "CANCELADA" | "NO_SHOW";
    tipo: string | null;
    armado: string | null;
    cama: string | null;
    entrada: string;
    salida: string;
    noches: number;
    adultos: number;
    menores: number;
    motivoDeCancelacion: string | null;
    conCliente: boolean;
    /** «Permite cargar consumos a la habitación»; ausente se lee como «no» (no se ofrece prender nada sin dato). */
    permiteConsumos?: boolean | undefined;
    /** Por qué hoy no se le puede cargar, con la regla del servidor; ausente o `null`: no se avisa nada. */
    motivoSinConsumos?: string | null | undefined;
    version: number;
    habitacionId: string;
    titular: string;
    telefono: string | null;
    email: string | null;
    documentoTipo: string | null;
    documentoNumero: string | null;
    armadoId: string | null;
    camaId: string | null;
    parteId: string | null;
    precio: PrecioLeido | null;
  }>[];
}>;

/** Lo que la ficha lee aparte para ofrecer cambios (DEC-RES-049): los productos de cada habitación (los de «Cargar reserva») y los clientes. `null`: no se pudo leer (sin permiso o un fallo) y no se ofrece. */
export type ExtrasDeLaReserva = Readonly<{
  productos: DatosDeCargarReserva["habitaciones"] | null;
  clientes: readonly Readonly<{ id: string; nombre: string; activo: boolean }>[] | null;
  /** La ficha que ya tiene el documento del titular. */
  fichaDelTitular?: Readonly<{ id: string; nombre: string; activo: boolean }> | null;
}>;

const SIN_EXTRAS: ExtrasDeLaReserva = { productos: null, clientes: null };

type Habitacion = DatosDeLaReserva["habitaciones"][number];

const ESTADOS: Readonly<Record<Habitacion["estado"], EstadoDeLaTarjeta>> = {
  CONFIRMADA: "confirmada",
  EN_CASA: "en_casa",
  FINALIZADA: "finalizada",
  CANCELADA: "cancelada",
  NO_SHOW: "no_show",
};

const TEXTO_DEL_ESTADO: Readonly<Record<EstadoDeLaTarjeta, ClaveDeTexto>> = {
  confirmada: "reservas.calendario.estado_a_llegar",
  en_casa: "reservas.calendario.en_la_casa",
  finalizada: "reservas.calendario.finalizada",
  cancelada: "reservas.reserva.cancelada",
  no_show: "reservas.reserva.no_se_presento",
};

/** Los tipos de documento que el servidor guarda, con su texto. Uno que no está sale como se guardó (nunca se completa ni se oculta). */
const TIPOS_DE_DOCUMENTO: Readonly<Record<string, ClaveDeTexto>> = {
  DNI: "fiscal.pantalla.documento_dni",
  CUIT: "fiscal.pantalla.documento_cuit",
  CUIL: "fiscal.pantalla.documento_cuil",
  CDI: "fiscal.pantalla.documento_cdi",
  PASAPORTE: "fiscal.pantalla.documento_pasaporte",
};

const cuantasNoches = (n: number, d: DiccionarioResuelto): string =>
  n === 1
    ? texto(d, "reservas.calendario.noche")
    : texto(d, "reservas.calendario.noches", { n: String(n) });

const conValor = (rotulo: string, valor: string | null): DatoDelHuesped[] =>
  valor === null || valor === "" ? [] : [{ rotulo, valor }];

function documentoDelTitular(
  h: DatosDeLaReserva["huesped"],
  d: DiccionarioResuelto,
): string | null {
  if (h.documentoTipo === null || h.documentoNumero === null) return null;
  const clave = Object.hasOwn(TIPOS_DE_DOCUMENTO, h.documentoTipo)
    ? TIPOS_DE_DOCUMENTO[h.documentoTipo]
    : undefined;
  const tipo = clave === undefined ? h.documentoTipo : texto(d, clave);
  return `${tipo} ${h.documentoNumero}`;
}

function consumosDe(
  e: Habitacion,
  ofertas: Partial<OfertasDeLaPantalla>,
  d: DiccionarioResuelto,
): ConsumosDeLaTarjeta | null {
  const puedeApagar = puede(ofertas.editarEstadia);
  const puedePrender = puede(ofertas.habilitarConsumos);
  if (e.permiteConsumos === undefined || !ABIERTA.has(e.estado)) return null;
  if (!(puedeApagar || puedePrender)) return null;
  const cambio = e.permiteConsumos
    ? puedeApagar
      ? "no_permitir"
      : null
    : puedePrender
      ? "permitir"
      : null;
  // Solo lo que se arregla con la ficha del cliente tiene texto aprobado.
  const falta =
    e.motivoSinConsumos === "SIN_CLIENTE" || e.motivoSinConsumos === "ALTA_RAPIDA"
      ? texto(d, "reservas.consumos.falta_ficha")
      : null;
  return {
    texto: texto(d, "reservas.consumos.permite"),
    permite: e.permiteConsumos,
    cambio,
    falta,
  };
}

function botonesDe(
  e: Habitacion,
  ofertas: Partial<OfertasDeLaPantalla & OfertasDelPrecio>,
  d: DiccionarioResuelto,
): BotonDeLaHabitacion[] {
  if (e.estado === "CONFIRMADA") {
    return [
      ...(puede(ofertas.registrarEntrada)
        ? [{ accion: "entrada", texto: texto(d, "reservas.reserva.registrar_entrada") } as const]
        : []),
      ...(puede(ofertas.noSePresento)
        ? [{ accion: "no_show", texto: texto(d, "reservas.reserva.no_se_presento") } as const]
        : []),
      ...(puede(ofertas.cancelarEstadia)
        ? [{ accion: "cancelar", texto: texto(d, "catalogo.accion.cancelar") } as const]
        : []),
    ];
  }
  if (e.estado === "EN_CASA" && puede(ofertas.registrarSalida)) {
    return [{ accion: "salida", texto: texto(d, "reservas.reserva.registrar_salida") }];
  }
  return [];
}

const ABIERTA: ReadonlySet<Habitacion["estado"]> = new Set(["CONFIRMADA", "EN_CASA"]);

/** Los tipos de documento que se ofrecen; el que ya tiene la estadía, si no es uno de ellos, también (con su valor guardado: nunca se pierde al guardar). */
function tiposDeDocumento(actual: string | null, d: DiccionarioResuelto) {
  const tipos = TIPOS_QUE_SE_OFRECEN.map((t) => ({ valor: t.valor, etiqueta: texto(d, t.clave) }));
  return actual === null || tipos.some((t) => t.valor === actual)
    ? tipos
    : [...tipos, { valor: actual, etiqueta: actual }];
}

function modificarDe(
  e: Habitacion,
  hoy: string,
  ofertas: Partial<OfertasDeLaPantalla & OfertasDelPrecio>,
  extras: ExtrasDeLaReserva,
  d: DiccionarioResuelto,
): ModificarLaHabitacion {
  if (!ABIERTA.has(e.estado))
    return { editar: null, reprogramar: null, producto: null, cliente: null };
  const edita = puede(ofertas.editarEstadia);
  const enCasa = e.estado === "EN_CASA";
  const deLaHabitacion = extras.productos?.find((h) => h.id === e.habitacionId);
  const productos =
    deLaHabitacion === undefined
      ? []
      : habitacionOfrecida(deLaHabitacion, texto(d, "reservas.bloqueos.habitacion")).productos.map(
          (p) => ({ id: p.id, etiqueta: p.etiqueta, camas: p.camas }),
        );
  const clientes = (extras.clientes ?? []).filter((c) => c.activo);
  return {
    editar: edita
      ? {
          titular: e.titular,
          telefono: e.telefono ?? "",
          email: e.email ?? "",
          documentoTipo: e.documentoTipo ?? "",
          documentoNumero: e.documentoNumero ?? "",
          adultos: String(e.adultos),
          menores: String(e.menores),
          tiposDeDocumento: tiposDeDocumento(e.documentoTipo, d),
        }
      : null,
    reprogramar: puede(ofertas.reprogramarEstadia)
      ? {
          entrada: e.entrada,
          salida: e.salida,
          entradaFija: enCasa,
          minimoDeEntrada: e.entrada < hoy ? e.entrada : hoy,
          minimoDeSalida: enCasa ? diaDespues(hoy) : null,
        }
      : null,
    producto:
      edita && productos.length > 0
        ? { armadoId: e.armadoId ?? "", camaId: e.camaId ?? "", productos }
        : null,
    cliente:
      edita && e.parteId === null && clientes.length > 0
        ? { opciones: clientes.map((c) => ({ valor: c.id, etiqueta: c.nombre })) }
        : null,
  };
}

function tarjetaDe(
  e: Habitacion,
  datos: DatosDeLaReserva,
  ofertas: Partial<OfertasDeLaPantalla & OfertasDelPrecio>,
  extras: ExtrasDeLaReserva,
  d: DiccionarioResuelto,
): TarjetaDeLaReserva {
  const cliente = e.parteId === null ? undefined : extras.clientes?.find((c) => c.id === e.parteId);
  const estado = ESTADOS[e.estado];
  const producto = [e.tipo, e.armado, e.cama].filter((x): x is string => x !== null);
  return {
    id: e.id,
    titulo: tituloDeLaHabitacion(e.habitacion, d),
    estado,
    textoDelEstado: texto(d, TEXTO_DEL_ESTADO[estado]),
    producto: producto.length === 0 ? null : producto.join(" · "),
    detalle: [
      `${texto(d, "stock.accion.entrada")} ${fechaParaMostrar(civil(e.entrada))}`,
      `${texto(d, "stock.accion.salida")} ${fechaParaMostrar(civil(e.salida))}`,
      cuantasNoches(e.noches, d),
      `${texto(d, "reservas.cargar_reserva.adultos")} ${String(e.adultos)}`,
      `${texto(d, "reservas.cargar_reserva.menores")} ${String(e.menores)}`,
    ].join(" · "),
    motivo:
      e.estado === "CANCELADA" && e.motivoDeCancelacion !== null
        ? `${texto(d, "stock.accion.motivo")}: ${e.motivoDeCancelacion}`
        : null,
    botones: botonesDe(e, ofertas, d),
    titular:
      e.titular === datos.huesped.titular
        ? null
        : `${texto(d, "fiscal.pantalla.config_cert_titular")}: ${e.titular}`,
    cliente:
      cliente === undefined
        ? null
        : `${texto(d, "fiscal.pantalla.rotulo_cliente")}: ${cliente.nombre}`,
    consumos: consumosDe(e, ofertas, d),
    version: e.version,
    precio: precioDe(
      e.precio,
      {
        ajustar: ABIERTA.has(e.estado) && puede(ofertas.ajustarPrecio),
        copiar: ABIERTA.has(e.estado) && puede(ofertas.copiarPrecio),
        cortesia: ABIERTA.has(e.estado) && puede(ofertas.darCortesia),
        abierta: ABIERTA.has(e.estado),
      },
      d,
    ),
    modificar: modificarDe(e, datos.hoy, ofertas, extras, d),
  };
}

function textosDeModificar(d: DiccionarioResuelto): TextosDeModificar {
  return {
    editar: texto(d, "catalogo.accion.editar"),
    reprogramar: texto(d, "reservas.reserva.reprogramar"),
    cambiarProducto: texto(d, "reservas.reserva.cambiar_producto"),
    vincularCliente: texto(d, "reservas.reserva.vincular_cliente"),
    vincularConfirmar: texto(d, "reservas.reserva.vincular_pregunta"),
    guardar: texto(d, "catalogo.accion.guardar"),
    volver: texto(d, "ventas.ticket.volver"),
    cerrar: texto(d, "salon.texto.escritorio_cerrar"),
    titular: texto(d, "fiscal.pantalla.config_cert_titular"),
    telefono: texto(d, "sucursal.telefono"),
    email: texto(d, "clientes.formulario.email"),
    tipoDeDocumento: texto(d, "clientes.formulario.tipo_de_documento"),
    numeroDeDocumento: texto(d, "ventas_cargadas.carga.numero_de_documento"),
    adultos: texto(d, "reservas.cargar_reserva.adultos"),
    menores: texto(d, "reservas.cargar_reserva.menores"),
    entrada: texto(d, "stock.accion.entrada"),
    salida: texto(d, "stock.accion.salida"),
    noche: texto(d, "reservas.calendario.noche"),
    noches: texto(d, "reservas.calendario.noches"),
    producto: texto(d, "catalogo.opciones.producto"),
    cama: texto(d, "reservas.camas.ventana.titulo"),
    sinElegir: texto(d, "fiscal.pantalla.listado_sin_documento"),
    cliente: texto(d, "fiscal.pantalla.rotulo_cliente"),
  };
}

/**
 * El aviso del huésped que ya se alojó antes (DEC-RES-045) y, dentro, «Crear cliente a partir de este huésped» (DEC-RES-048). El botón se ofrece SOLO si alguna habitación todavía no tiene cliente y
 * la persona puede editar la estadía Y crear un cliente (una ayuda: el servidor decide al ejecutar); sin alguno de los dos, no se dibuja y no se explica por qué. El formulario de Clientes sale
 * precargado con TODO el titular en «Nombre» (sin partir por coma) y el documento, el teléfono y el correo solo si la estadía los tiene.
 */
function avisoDelHuesped(
  datos: DatosDeLaReserva,
  ofertas: Partial<OfertasDeLaPantalla & OfertasDelPrecio>,
  hayFicha: boolean,
  d: DiccionarioResuelto,
): AvisoDelHuesped | null {
  const h = datos.huesped;
  if (!h.yaSeAlojo) return null;
  // Si el documento ya es de una ficha, crear otra no tiene salida: se propone esa.
  const ofrecer =
    !hayFicha &&
    puede(ofertas.editarEstadia) &&
    puede(ofertas.crearCliente) &&
    datos.habitaciones.some((e) => !e.conCliente);
  const conDocumento = h.documentoTipo !== null && h.documentoNumero !== null;
  return {
    texto: texto(d, "reservas.cargar_reserva.huesped_ya_se_alojo"),
    crearCliente: ofrecer
      ? {
          texto: texto(d, "reservas.reserva.crear_cliente"),
          href: rutaDeLaParteNuevaPrecargada(
            {
              nombre: h.titular,
              ...(conDocumento
                ? { documentoTipo: h.documentoTipo ?? "", documentoNumero: h.documentoNumero ?? "" }
                : {}),
              telefono: h.telefono ?? "",
              email: h.email ?? "",
            },
            rutaParaVolverDeClientes(datos.id),
          ),
        }
      : null,
  };
}

export function armarLaReserva(
  datos: DatosDeLaReserva,
  ofertas: Partial<OfertasDeLaPantalla & OfertasDelPrecio>,
  extras: ExtrasDeLaReserva = SIN_EXTRAS,
  d: DiccionarioResuelto = {},
): ReservaArmada {
  const h = datos.huesped;
  return {
    titulo: texto(d, "reservas.reserva.titulo", { numero: String(datos.numero) }),
    huesped: {
      titulo: texto(d, "reservas.cargar_reserva.huesped"),
      datos: [
        ...conValor(texto(d, "fiscal.pantalla.config_cert_titular"), h.titular),
        ...conValor(
          texto(d, "fiscal.pantalla.listado_rotulo_documento"),
          documentoDelTitular(h, d),
        ),
        ...conValor(texto(d, "sucursal.telefono"), h.telefono),
        ...conValor(texto(d, "clientes.formulario.email"), h.email),
        ...conValor(texto(d, "clientes.formulario.nota"), h.nota),
      ],
    },
    aviso: avisoDelHuesped(datos, ofertas, (extras.fichaDelTitular ?? null) !== null, d),
    ficha: fichaDelTitular(
      datos,
      ofertas.editarEstadia === true,
      extras.fichaDelTitular ?? null,
      d,
    ),
    habitaciones: {
      titulo: texto(d, "reservas.habitaciones.titulo"),
      tarjetas: datos.habitaciones.map((e) => tarjetaDe(e, datos, ofertas, extras, d)),
    },
    ventana: {
      cancelar: texto(d, "reservas.reserva.cancelar_habitacion"),
      volver: texto(d, "ventas.ticket.volver"),
      cerrar: texto(d, "salon.texto.escritorio_cerrar"),
      motivo: texto(d, "stock.accion.motivo"),
    },
    modificar: textosDeModificar(d),
  };
}
