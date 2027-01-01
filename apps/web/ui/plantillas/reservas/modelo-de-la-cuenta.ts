import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { importeDesdeTexto } from "../../../../../src/primitivas/dinero/importe";
import { ARS } from "../../../../../src/primitivas/dinero/moneda";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { rotuloDelTicket } from "../cobrar/textos-de-cobrar";
import { rutaDeLaParte } from "../clientes/modelo-de-directorio";
import { civil } from "./fechas-del-calendario";
import { avisoDeNochesSinPrecio } from "./noches-sin-precio";
import { ponerDe, type PrecioLeido } from "./modelo-del-precio";
import { rutaDeFacturarLaEstadia, rutaDeLaReserva } from "./rutas-de-reservas";

/** El modelo de vista de «Cuenta de la estadía»: solo da formato a lo que entrega el servidor; no suma. Qué se puede lo decide el servidor; acá solo se dice por qué hoy no y adónde ir. */
export type CuentaLeida = Readonly<{
  estadiaId?: string;
  habitacion: string;
  titular: string;
  entrada: string;
  salida: string;
  parteId: string | null;
  delCliente: "SIN_CLIENTE" | "SIN_DOCUMENTO" | null;
  abierta: boolean;
  nochesSinPrecio: readonly string[];
  /** La ficha deja poner precio (no está cancelada ni sin presentarse). */
  admitePrecio: boolean;
  opcionesDePrecio: PrecioLeido["opciones"] | null;
  /** `false` mientras no se registró la entrada. */
  entro: boolean;
  saldo: string;
  /** Los cobros de seña, en orden. */
  cobros?:
    | readonly Readonly<{
        id: string;
        fecha: string;
        importe: string;
        anulado?: boolean;
        /** Lo dice el servidor: caja abierta y sin factura. */
        sePuedeAnular?: boolean;
        /** Lo dice el servidor: es una seña, sin factura y con algo sin devolver. */
        sePuedeDevolver?: boolean;
        devuelto?: string;
        resoluciones?: readonly Readonly<{
          id: string;
          tipo: "RETENCION" | "A_FAVOR";
          importe: string;
        }>[];
        porResolver?: Readonly<{
          propuesto: string;
          destino: "RETENCION" | "A_FAVOR";
          libre: string;
          retener: boolean;
          aFavor: boolean;
        }> | null;
      }>[]
    | undefined;
  cargos: readonly Readonly<{
    id: string;
    fecha: string;
    concepto: string | null;
    ticket: number | null;
    ticketId?: string | null | undefined;
    esConsumo: boolean;
    importe: string;
    anulado: boolean;
  }>[];
  noches: readonly Readonly<{
    renglonId: string;
    noche: string;
    concepto: string;
    importe: string;
    desde: string | null;
  }>[];
  paraPasar: readonly string[];
}>;

export type RenglonArmado = Readonly<{
  id: string;
  fecha: string;
  importe: string;
  descripcion: string;
  /** «Se puede pasar desde el…», en su propio renglón; `null` si no corresponde. */
  desde: string | null;
  /** La ficha del ticket de un consumo: la descripción es su enlace. */
  href?: string | undefined;
}>;

export type CuentaArmada = Readonly<{
  titulo: string;
  encabezado: Readonly<{ quien: string; fechas: string }>;
  /** El aviso del cliente y adónde se resuelve; `href` `null` si no se ofrece. */
  aviso: Readonly<{ texto: string; href: string | null }> | null;
  saldo: Readonly<{ rotulo: string; importe: string }>;
  /** Lo que ya está en la cuenta: noches pasadas y consumos. */
  cargos: readonly RenglonArmado[];
  sinCargos: string;
  /** «Cobros»; `null` sin ninguno. */
  cobros: Readonly<{
    titulo: string;
    renglones: readonly RenglonArmado[];
    /** Los que todavía se pueden anular (quien mira decide si se ofrece). */
    anulables: readonly string[];
    /** Los que todavía se pueden devolver (quien mira decide si se ofrece). */
    devolvibles: readonly string[];
    /** Por cobro: lo que se puede resolver de su seña y lo ya resuelto (para anularlo). */
    senas: ReadonlyMap<string, SenaPorResolver>;
  }> | null;
  /** «Emitir factura»; `null` si no hay nada en la cuenta o quien mira no puede emitir. */
  facturar: Readonly<{ texto: string; href: string }> | null;
  /** Las noches sin pasar, partidas en las que hoy se pueden (con el botón pegado) y las que no. */
  noches: Readonly<{
    titulo: string;
    ahora: readonly RenglonArmado[];
    despues: readonly RenglonArmado[];
  }>;
  /** Cuántas noches no están en el saldo y cómo cargarles el precio; `null` si todas lo tienen. */
  sinPrecio: Readonly<{
    texto: string;
    /** «Poner precio»: con `href` lleva a la ficha; sin él va apagado con el `motivo`; `null` si la ficha ya no deja. */
    poner: Readonly<{ texto: string; href: string | null; motivo: string | null }> | null;
  }> | null;
  pasar: string;
  /** Por qué ninguna noche se puede pasar todavía (falta el cliente o la entrada) y adónde se resuelve; `null` si nada lo impide. */
  bloqueo: Readonly<{
    motivo: string;
    acceso: Readonly<{ texto: string; href: string }> | null;
  }> | null;
  volver: string;
}>;

type SenaPorResolver = Readonly<{
  /** El importe propuesto retener (texto decimal) y con formato; `null` sin nada que resolver. */
  porResolver: Readonly<{
    propuesto: string;
    destino: "RETENCION" | "A_FAVOR";
    propuestoConFormato: string;
    libre: string;
    retener: boolean;
    aFavor: boolean;
  }> | null;
  resoluciones: readonly Readonly<{ id: string; detalle: string }>[];
}>;

/** «Retenido $ x» o «Dejado a favor del cliente $ x»: lo ya resuelto (SUPUESTO (DEC-RES-154)). */
function detalleDeResolucion(
  r: Readonly<{ tipo: "RETENCION" | "A_FAVOR"; importe: string }>,
  d: DiccionarioResuelto,
): string {
  const clave = r.tipo === "RETENCION" ? "reservas.sena.retenido" : "reservas.sena.dejado_a_favor";
  return `${texto(d, clave)} ${formatearImporte(r.importe)}`;
}

function senaDe(
  c: NonNullable<CuentaLeida["cobros"]>[number],
  d: DiccionarioResuelto,
): SenaPorResolver {
  const p = c.porResolver ?? null;
  return {
    porResolver: p === null ? null : { ...p, propuestoConFormato: formatearImporte(p.propuesto) },
    resoluciones: (c.resoluciones ?? []).map((r) => ({
      id: r.id,
      detalle: detalleDeResolucion(r, d),
    })),
  };
}

/** Lo que la persona puede hacer para destrabar el pase; `motivo` dice a quién pedírselo. */
type OfertaParaDestrabar = Readonly<{ permitida: boolean; motivo: string | null }>;
export type OfertasDeLaCuenta = Readonly<{
  vincular: OfertaParaDestrabar;
  entrada: OfertaParaDestrabar;
  ajustarPrecio: OfertaParaDestrabar;
  facturar?: OfertaParaDestrabar;
  crearTarifa?: boolean;
}>;
const NADA: OfertaParaDestrabar = { permitida: false, motivo: null };

const fecha = (d: string): string => fechaParaMostrar(civil(d));

export function armarLaCuenta(
  cuenta: CuentaLeida,
  reservaId: string,
  ofertas: OfertasDeLaCuenta = { vincular: NADA, entrada: NADA, ajustarPrecio: NADA },
  d: DiccionarioResuelto = {},
): CuentaArmada {
  const volver = rutaDeLaReserva(reservaId);
  const bloqueo = bloqueoDelPase(cuenta, ofertas, volver, d);
  // Con una traba (sin cliente o sin entrada) ninguna se pasa ahora.
  const sePasaAhora = (n: CuentaLeida["noches"][number]) => bloqueo === null && n.desde === null;
  const noche = (n: CuentaLeida["noches"][number], desde: string | null): RenglonArmado => ({
    id: n.renglonId,
    fecha: fecha(n.noche),
    importe: formatearImporte(n.importe),
    descripcion: n.concepto,
    desde,
  });
  const sinPrecio = texto(d, "catalogo.precio.sin_precio");
  // Ninguna noche con precio y nada cargado: un «$ 0,00» se leería como que no debe.
  const todoSinPrecio =
    cuenta.nochesSinPrecio.length > 0 && cuenta.cargos.length === 0 && cuenta.noches.length === 0;
  const despues = [
    ...cuenta.noches
      .filter((n) => !sePasaAhora(n))
      .map((n) => ({
        cuando: n.noche,
        fila: noche(
          n,
          n.desde === null || !cuenta.entro
            ? null
            : texto(d, "reservas.cuenta.se_puede_desde", { fecha: fecha(n.desde) }),
        ),
      })),
    ...cuenta.nochesSinPrecio.map((n) => ({
      cuando: n,
      fila: { id: n, fecha: fecha(n), importe: sinPrecio, descripcion: "", desde: null },
    })),
  ].sort((a, b) => a.cuando.localeCompare(b.cuando));
  const hayQueFacturar =
    ofertas.facturar?.permitida === true &&
    cuenta.estadiaId !== undefined &&
    cuenta.cargos.some((c) => !c.anulado);
  return {
    titulo: texto(d, "reservas.cuenta.titulo"),
    encabezado: {
      quien: `${texto(d, "reservas.bloqueos.habitacion")} ${cuenta.habitacion} · ${cuenta.titular}`,
      fechas: [
        `${texto(d, "stock.accion.entrada")} ${fecha(cuenta.entrada)}`,
        `${texto(d, "stock.accion.salida")} ${fecha(cuenta.salida)}`,
      ].join(" · "),
    },
    aviso: avisoDelCliente(cuenta, ofertas, volver, d),
    saldo: {
      rotulo: texto(d, "cuenta_corriente.lista.saldo"),
      importe: todoSinPrecio ? sinPrecio : formatearImporte(cuenta.saldo),
    },
    cargos: cuenta.cargos.map((c) => {
      const concepto = c.esConsumo
        ? c.ticket === null
          ? texto(d, "ventas.anulaciones.ticket")
          : rotuloDelTicket(c.ticket)
        : (c.concepto ?? "");
      return {
        id: c.id,
        fecha: fecha(c.fecha),
        importe: formatearImporte(c.importe),
        descripcion: c.anulado ? `${concepto} · ${texto(d, "ventas.ticket.anulado")}` : concepto,
        desde: null,
        ...(c.ticketId == null ? {} : { href: `/ventas/tickets-del-dia/${c.ticketId}` }),
      };
    }),
    facturar: hayQueFacturar
      ? {
          texto: texto(d, "fiscal.pantalla.emitir_titulo"),
          href: rutaDeFacturarLaEstadia(cuenta.estadiaId ?? "", reservaId),
        }
      : null,
    sinCargos: texto(d, "reservas.cuenta.sin_cargos"),
    cobros:
      (cuenta.cobros ?? []).length === 0
        ? null
        : {
            titulo: texto(d, "ventas.ticket.cobros"),
            renglones: (cuenta.cobros ?? []).map((c) => ({
              id: c.id,
              fecha: fecha(c.fecha),
              importe: formatearImporte(c.importe),
              descripcion: notaDelCobro(c, d),
              desde: null,
            })),
            anulables: (cuenta.cobros ?? [])
              .filter((c) => c.sePuedeAnular === true)
              .map((c) => c.id),
            devolvibles: (cuenta.cobros ?? [])
              .filter((c) => c.sePuedeDevolver === true)
              .map((c) => c.id),
            senas: new Map((cuenta.cobros ?? []).map((c) => [c.id, senaDe(c, d)])),
          },
    noches: {
      titulo: texto(d, "reservas.cuenta.noches_sin_pasar"),
      ahora: cuenta.noches.filter(sePasaAhora).map((n) => noche(n, null)),
      despues: despues.map((x) => x.fila),
    },
    sinPrecio: avisoSinPrecio(cuenta, ofertas, volver, d),
    pasar: texto(d, "reservas.cuenta.pasar"),
    bloqueo,
    volver,
  };
}

/** «Anulado», o cuánto se devolvió, se retuvo o se dejó a favor; vacío si el cobro está entero. */
function notaDelCobro(
  c: NonNullable<CuentaLeida["cobros"]>[number],
  d: DiccionarioResuelto,
): string {
  if (c.anulado === true) return texto(d, "ventas.ticket.anulado");
  const devuelto = c.devuelto ?? "0.00";
  return [
    ...(importeDesdeTexto(ARS, devuelto).unidades > 0n
      ? [`${texto(d, "reservas.cuenta.devuelto")} ${formatearImporte(devuelto)}`]
      : []),
    ...(c.resoluciones ?? []).map((r) => detalleDeResolucion(r, d)),
  ].join(" · ");
}

const sinClienteNiCuenta = (cuenta: CuentaLeida): boolean =>
  cuenta.delCliente === "SIN_CLIENTE" && !cuenta.abierta;

/** Una sola traba por vez: primero el cliente (la cuenta tiene que ser de alguien), después la entrada. Sin permiso para resolverla, dice a quién pedirlo (DEC-RES-116 y 117). */
function bloqueoDelPase(
  cuenta: CuentaLeida,
  ofertas: OfertasDeLaCuenta,
  reserva: string,
  d: DiccionarioResuelto,
): CuentaArmada["bloqueo"] {
  if (cuenta.noches.length === 0) return null;
  const falta = sinClienteNiCuenta(cuenta) ? "cliente" : cuenta.entro ? null : "entrada";
  if (falta === null) return null;
  const oferta = falta === "cliente" ? ofertas.vincular : ofertas.entrada;
  if (!oferta.permitida) {
    return { motivo: oferta.motivo ?? texto(d, "motivo.sin_permiso"), acceso: null };
  }
  return falta === "cliente"
    ? {
        motivo: texto(d, "reservas.cuenta.primero_cliente"),
        acceso: { texto: texto(d, "reservas.reserva.vincular_cliente"), href: reserva },
      }
    : {
        motivo: texto(d, "reservas.cuenta.primero_entrada"),
        acceso: { texto: texto(d, "reservas.reserva.ver_reserva"), href: reserva },
      };
}

/** DEC-RES-122: el singular y el plural se resuelven acá, con los textos ya aprobados del Calendario. «Poner precio» sigue la regla de la ficha y solo si la habitación está abierta. */
function avisoSinPrecio(
  cuenta: CuentaLeida,
  ofertas: OfertasDeLaCuenta,
  reserva: string,
  d: DiccionarioResuelto,
): CuentaArmada["sinPrecio"] {
  const cuantas = cuenta.nochesSinPrecio.length;
  const aviso = avisoDeNochesSinPrecio(cuantas, d);
  if (aviso === null) return null;
  if (!cuenta.admitePrecio || cuenta.opcionesDePrecio?.sinProductoPropio === true) {
    return { texto: aviso, poner: null };
  }
  const opciones = cuenta.opcionesDePrecio ?? null;
  const poner =
    opciones === null
      ? null
      : ponerDe(
          { opciones, noches: [], total: null },
          cuantas,
          ofertas.ajustarPrecio.permitida,
          false,
          d,
          ofertas.crearTarifa === true,
        );
  const abrir = texto(d, "reservas.reserva.poner_precio");
  if (poner?.tipo === "VENTANA") {
    return { texto: aviso, poner: { texto: abrir, href: reserva, motivo: null } };
  }
  if (poner?.tipo === "AVISO" && poner.enlace !== undefined) {
    return {
      texto: aviso,
      poner: { texto: poner.enlace.texto, href: poner.enlace.href, motivo: poner.aviso },
    };
  }
  const motivo = poner?.aviso ?? ofertas.ajustarPrecio.motivo;
  return { texto: aviso, poner: { texto: abrir, href: null, motivo } };
}

/** Sin documento se avisa y se sigue. Sin cliente y sin noches que pasar, el acceso a vincularlo (con noches, lo dice la traba del pase). */
function avisoDelCliente(
  cuenta: CuentaLeida,
  ofertas: OfertasDeLaCuenta,
  reserva: string,
  d: DiccionarioResuelto,
): CuentaArmada["aviso"] {
  if (sinClienteNiCuenta(cuenta)) {
    return cuenta.noches.length === 0 && ofertas.vincular.permitida
      ? { texto: texto(d, "reservas.reserva.vincular_cliente"), href: reserva }
      : null;
  }
  if (cuenta.delCliente !== "SIN_DOCUMENTO") return null;
  return {
    texto: texto(d, "reservas.cuenta.falta_documento"),
    href: cuenta.parteId === null ? null : rutaDeLaParte(cuenta.parteId),
  };
}
