import { textosDelConsejo } from "./modelo-de-cargar-reserva";
import { cargarElRecargo } from "./cargar-el-recargo";
import { conElHorario, type HorarioDeLaEstadia } from "./horario-de-la-tarjeta";
import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import { avisoDelHuesped } from "./modelo-del-aviso-del-huesped";
import { fichaDelTitular, tituloDeLaHabitacion } from "./modelo-de-la-ficha-del-titular";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { botonesDe, type BloqueoAlEntrarDeLaFicha } from "./botones-de-la-habitacion";
import { civil } from "./fechas-del-calendario";
import {
  habitacionOfrecida,
  TIPOS_DE_DOCUMENTO as TIPOS_QUE_SE_OFRECEN,
  type DatosDeCargarReserva,
} from "./modelo-de-cargar-reserva";
import {
  loQueSePuedeConElPrecio,
  precioDe,
  type OfertasDelPrecio,
  type PrecioLeido,
} from "./modelo-del-precio";
import { lineasDeLaFicha } from "./modelo-del-folio";
import type { FolioDeLaEstadia } from "../../../../../src/capacidades/experiencia/vista-del-folio";
import { puede, type OfertasDeLaPantalla } from "./modelo-de-reservas";
import { cobroDeLaTarjeta, enlaceALaCuenta, type OfertaDeCobro } from "./enlace-a-la-cuenta";
import { consumosDe } from "./consumos-de-la-habitacion";
import { avisoAlRegistrarLaSalida, cuantasNoches } from "./noches-sin-precio";
import { conElSaldoAlSalir, conLoACuentaAlSalir } from "./saldo-al-salir";
import { diaDespues } from "./tarjetas-de-cargar-reserva";
import type {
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
 *  - **Cada estado ofrece lo suyo, con el permiso de ESA acción** (el servidor vuelve a decidir). Confirmada: entrada, no se presentó y cancelar; en la casa: salida; finalizada o cancelada: se mira.
 *  - **Solo lo que el servidor entregó.** El huésped muestra los datos que existen (el documento, solo del titular y solo si está completo); el producto, lo que se pudo leer; el motivo, solo en una cancelada.
 *  - **Del dinero, solo el precio** por noche y el total (DEC-RES-082, `modelo-del-precio.ts`).
 *  - **Modificar una habitación (DEC-RES-049)**: solo una abierta (confirmada o en la casa). «Editar» y «Cambiar producto» con `editarEstadia` (el segundo, además, si la habitación admite algún
 *    producto que se pudo leer); «Reprogramar» con `reprogramarEstadia` (con el huésped en la casa, la entrada fija); «Vincular cliente» con `editarEstadia`, si la habitación no tiene cliente y hay
 *    clientes activos que se pudieron leer. El cliente vinculado se nombra si se pudo leer; el titular de una habitación, solo si no es el de la primera.
 */

export type DatosDeLaReserva = Readonly<{
  id: string;
  hoy: string;
  jornada: string;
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
    horario?: HorarioDeLaEstadia | null | undefined;
    noches: number;
    adultos: number;
    menores: number;
    motivoDeCancelacion: string | null;
    conCliente: boolean;
    /** «Permite cargar consumos a la habitación»; ausente se lee como «no» (no se ofrece prender nada sin dato). */
    permiteConsumos?: boolean | undefined;
    /** Por qué hoy no se le puede cargar, con la regla del servidor; ausente o `null`: no se avisa nada. */
    motivoSinConsumos?: string | null | undefined;
    avisarDocumento?: boolean | undefined;
    porCobrar?: boolean | undefined;
    senaPendiente?: boolean | undefined;
    senaResuelta?: boolean | undefined;
    /** Ausente: no se avisa nada al registrar la entrada. */
    bloqueosAlEntrar?: readonly BloqueoAlEntrarDeLaFicha[];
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
    salidaSiSaleHoy?: string | null | undefined; // La calcula el servidor.
  }>[];
}>;

/** Lo que la ficha lee aparte para ofrecer cambios (DEC-RES-049): los productos de cada habitación (los de «Cargar reserva») y los clientes. `null`: no se pudo leer (sin permiso o un fallo) y no se ofrece. */
export type ExtrasDeLaReserva = Readonly<{
  productos: DatosDeCargarReserva["habitaciones"] | null;
  clientes: readonly Readonly<{ id: string; nombre: string; activo: boolean }>[] | null;
  /** Si puede cargar un consumo a la habitación; ausente: no se ofrece. */
  cargoALaHabitacion?: OfertaDeCobro | null;
  /** A quién pedir «Reprogramar», para quien no puede; `null` si puede. */
  motivoDeReprogramar?: string | null;
  /** Si puede registrar cobros; ausente: no se ofrece. */
  cobro?: OfertaDeCobro | null;
  /** El saldo sin cobrar de las habitaciones en la casa (por id de estadía); ausente: no se avisa. */
  saldosAlSalir?: Readonly<Record<string, Readonly<{ saldo: string | null }>>>;
  /** Lo facturado a cuenta y sin cobrar de las habitaciones en la casa (por id de estadía). */
  aCuentaAlSalir?: Readonly<Record<string, Readonly<{ importe: string | null }>>>;
  /** ¿El plan permite cobrar desde acá? */
  cobroEnElPlan?: boolean;
  /** El folio de las habitaciones finalizadas, canceladas o no presentadas (por id de estadía); ausente: no se muestra. */
  folios?: Readonly<Record<string, FolioDeLaEstadia>>;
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

const ABIERTA: ReadonlySet<Habitacion["estado"]> = new Set(["CONFIRMADA", "EN_CASA"]);

/** Los tipos de documento que se ofrecen; el que ya tiene la estadía, si no es uno de ellos, también (con su valor guardado: nunca se pierde al guardar). */
function tiposDeDocumento(actual: string | null, d: DiccionarioResuelto) {
  const tipos = TIPOS_QUE_SE_OFRECEN.map((t) => ({ valor: t.valor, etiqueta: texto(d, t.clave) }));
  return actual === null || tipos.some((t) => t.valor === actual)
    ? tipos
    : [...tipos, { valor: actual, etiqueta: actual }];
}

/** Con precio pactado, cambiar las personas no lo cambia: se avisa y se dice quién lo puede corregir. */
function avisoDePrecioAlEditar(
  e: Habitacion,
  ofertas: Partial<OfertasDeLaPantalla & OfertasDelPrecio>,
  d: DiccionarioResuelto,
): string | null {
  if (!(e.precio?.noches.some((n) => n.total !== null) ?? false)) return null;
  return puede(ofertas.ajustarPrecio)
    ? texto(d, "reservas.consejo.precio_no_cambia")
    : texto(d, "reservas.consejo.precio_no_cambia_sin_permiso", {
        permiso: texto(d, "roles.accion.estadias.ajustar_precio"),
      });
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
          habitacionId: e.habitacionId,
          entrada: e.entrada,
          salida: e.salida,
          avisoDePrecio: avisoDePrecioAlEditar(e, ofertas, d),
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
  const botones = conLoACuentaAlSalir(
    conElSaldoAlSalir(
      botonesDe({ ...e, hoy: datos.jornada }, ofertas, d, datos.id),
      e,
      datos.id,
      extras.saldosAlSalir?.[e.id],
      extras.cobro,
      extras.cobroEnElPlan === true,
      d,
    ),
    extras.aCuentaAlSalir?.[e.id],
    d,
  );
  // Antes de su fecha la entrada se rechaza: se dice al abrir la ventana, no recién al confirmar.
  const antesDeFecha = e.estado === "CONFIRMADA" && e.entrada > datos.hoy;
  const conHorario = conElHorario(
    botones,
    e.horario,
    antesDeFecha ? { motivo: extras.motivoDeReprogramar ?? null } : null,
    d,
  );
  const recargo = (tipo: string) =>
    e.horario?.tipo === tipo
      ? cargarElRecargo(e, datos.id, extras.cargoALaHabitacion, ofertas.verCuenta, d)
      : null;
  const tarde = recargo("SALIDA_TARDE");
  const conRecargo =
    tarde === null
      ? conHorario
      : conHorario.map((b) => (b.accion === "salida" ? { ...b, cargar: tarde } : b));
  const folio = extras.folios?.[e.id];
  const cuentaDelFolio = folio === undefined ? [] : lineasDeLaFicha(folio, d);
  return {
    id: e.id,
    folio: cuentaDelFolio.length === 0 ? null : cuentaDelFolio,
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
    botones: conRecargo,
    cargar: recargo("ENTRO_ANTES"),
    avisoDeSalida: avisoAlRegistrarLaSalida(e, botones, d),
    titular:
      e.titular === datos.huesped.titular
        ? null
        : `${texto(d, "fiscal.pantalla.config_cert_titular")}: ${e.titular}`,
    cliente:
      cliente === undefined
        ? null
        : `${texto(d, "fiscal.pantalla.rotulo_cliente")}: ${cliente.nombre}`,
    consumos: ABIERTA.has(e.estado) ? consumosDe(e, ofertas, d) : null,
    cuenta: enlaceALaCuenta(e, datos.id, ofertas.verCuenta, d),
    cobro: cobroDeLaTarjeta(e, datos.id, extras.cobro, d),
    version: e.version,
    precio: precioDe(e.precio, loQueSePuedeConElPrecio(e.estado, ofertas), d),
    modificar: modificarDe(e, datos.hoy, ofertas, extras, d),
  };
}

function textosDeModificar(d: DiccionarioResuelto): TextosDeModificar {
  return {
    consejo: textosDelConsejo(d),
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
