import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { civil } from "./fechas-del-calendario";
import { RUTA_DE_TARIFAS } from "./rutas-de-reservas";
import type { PonerPrecioDeLaTarjeta, PrecioDeLaTarjeta } from "./vista-de-la-reserva";

/** Qué del precio se le ofrece a la persona en «Reserva»: «Editar» y «Quitar» una noche, «Copiar» a las que no tienen y regalar una noche. */
export type OfertasDelPrecio = Readonly<{
  ajustarPrecio: boolean;
  copiarPrecio: boolean;
  darCortesia: boolean;
}>;

/** El precio que entrega la composición: cada noche con sus conceptos, y el total. */
export type PrecioLeido = Readonly<{
  noches: readonly Readonly<{
    noche: string;
    total: string | null;
    regalable: boolean;
    conceptos: readonly Readonly<{ id: string; producto: string | null; importe: string }>[];
  }>[];
  total: string | null;
  opciones?: Readonly<{
    faltaParaLasTarifas: "estadias.pactar_precio" | "tarifas.ver" | null;
    tarifas: readonly Readonly<{
      tarifaId: string;
      nombre: string;
      noches: readonly Readonly<{ noche: string; total: string }>[];
      total: string;
    }>[];
    hayConcepto: boolean;
    sinProductoPropio?: boolean | undefined;
    sinPrecioParaAdultos?: number | undefined;
  }> | null;
}>;

/**
 * Qué se ofrece para las noches sin precio. Sin opciones leídas, nada. Si no hay con qué (ni una tarifa ni precio a mano), se dice quién lo resuelve (DEC-PAN-138) nombrando un permiso que ALCANCE:
 * «Ajustar el precio pactado» basta solo para escribirlo a mano; el de tarifa no (pide además verlas). Sin concepto de dónde tomarlo, o viendo las tarifas y que ninguna sirva, hace falta una tarifa.
 */
/** Con precio pactado, cambiar las personas no lo cambia: se avisa y se dice quién lo puede corregir. */
export function avisoDePrecioAlEditar(
  precio: PrecioLeido | null,
  ajustar: boolean | undefined,
  d: DiccionarioResuelto,
): string | null {
  if (!(precio?.noches.some((n) => n.total !== null) ?? false)) return null;
  return ajustar === true
    ? texto(d, "reservas.consejo.precio_no_cambia")
    : texto(d, "reservas.consejo.precio_no_cambia_sin_permiso", {
        permiso: texto(d, "roles.accion.estadias.ajustar_precio"),
      });
}

/** Si «Poner precio» se ofrece (ventana) o qué falta para poder (aviso). La usa también «Cuenta de la estadía». */
export function ponerDe(
  precio: PrecioLeido,
  sinPrecio: number,
  ajustar: boolean,
  ajustarCortesia: boolean,
  d: DiccionarioResuelto,
  /** Quien puede crear la tarifa va a «Tarifas» en vez de pedírselo a otro. */
  crearTarifa = false,
): PonerPrecioDeLaTarjeta | null {
  const opciones = precio.opciones ?? null;
  if (opciones === null || opciones.sinProductoPropio === true) return null;
  const conPermiso = (permiso: ClaveDeTexto) =>
    texto(d, "error.sin_permiso_con_nombre", { permiso: texto(d, permiso) });
  const { tarifas, faltaParaLasTarifas: falta } = opciones;
  const aMano = ajustar && opciones.hayConcepto;
  // Más adultos que los del tipo: no hay precio de tarifa para esa cantidad (cargar otra tarifa no lo resuelve): se escribe a mano.
  const paraAdultos = opciones.sinPrecioParaAdultos;
  const sinPrecioPorAdultos =
    paraAdultos === undefined
      ? null
      : texto(d, "reservas.consejo.sin_precio_para_adultos", { n: String(paraAdultos) });
  const faltaTarifa =
    sinPrecioPorAdultos ??
    (crearTarifa
      ? texto(d, "reservas.reserva.sin_tarifa")
      : texto(d, "reservas.reserva.falta_tarifa", {
          permiso: texto(d, "roles.accion.tarifas.crear"),
        }));
  if (tarifas.length === 0 && !aMano) {
    if (sinPrecioPorAdultos !== null && opciones.hayConcepto) {
      return {
        tipo: "AVISO",
        aviso: `${sinPrecioPorAdultos} ${conPermiso("roles.accion.estadias.ajustar_precio")}`,
      };
    }
    if (falta !== null && opciones.hayConcepto) {
      return { tipo: "AVISO", aviso: conPermiso("roles.accion.estadias.ajustar_precio") };
    }
    return {
      tipo: "AVISO",
      aviso: faltaTarifa,
      ...(crearTarifa && sinPrecioPorAdultos === null
        ? { enlace: { texto: texto(d, "reservas.tarifas.titulo"), href: RUTA_DE_TARIFAS } }
        : {}),
    };
  }
  // Con ventana solo se anota algo si no hay tarifa que sirva y se puede escribir: a quien usa tarifas sin poder escribirlo no se le dice «no tenés permiso» al lado de un «Guardar» que sí anda.
  const nota =
    aMano && tarifas.length === 0 && falta === null
      ? `${faltaTarifa} ${texto(d, "reservas.reserva.tambien_a_mano")}`
      : null;
  return {
    tipo: "VENTANA",
    abrir: texto(d, "reservas.reserva.poner_precio"),
    rotuloDeTarifas: texto(d, "reservas.tarifas.titulo"),
    opciones: [
      ...tarifas.map((t) => ({ valor: t.tarifaId, etiqueta: t.nombre })),
      ...(aMano ? [{ valor: "", etiqueta: texto(d, "reservas.reserva.precio_a_mano") }] : []),
    ],
    tarifas: tarifas.map((t) => ({
      tarifaId: t.tarifaId,
      visto: t.noches.map(({ noche, total }) => ({ noche, total })),
      noches: t.noches.map((n) => ({
        fecha: fechaParaMostrar(civil(n.noche)),
        importe: formatearImporte(n.total),
      })),
      totalParaMostrar: formatearImporte(t.total),
    })),
    aMano,
    etiquetaDelTotal: texto(d, "reservas.reserva.total_sin_precio"),
    noches:
      sinPrecio === 1
        ? texto(d, "reservas.calendario.noche")
        : texto(d, "reservas.calendario.noches", { n: String(sinPrecio) }),
    cero: ajustarCortesia
      ? texto(d, "reservas.reserva.cero_es_cortesia")
      : conPermiso("roles.accion.estadias.dar_cortesia"),
    nota,
  };
}

/** «Poner precio» de la tarjeta: abierta, como siempre; finalizada, pidiendo el motivo. */
function ponerEnLaTarjeta(
  precio: PrecioLeido,
  sinPrecio: number,
  puede: Readonly<{
    ajustar: boolean;
    cortesia: boolean;
    abierta: boolean;
    finalizada?: boolean;
    crearTarifa?: boolean;
  }>,
  d: DiccionarioResuelto,
): PonerPrecioDeLaTarjeta | null {
  const tarde = puede.finalizada === true;
  if (sinPrecio === 0 || !(puede.abierta || tarde)) return null;
  const poner = ponerDe(precio, sinPrecio, puede.ajustar, puede.cortesia, d, puede.crearTarifa);
  return tarde && poner?.tipo === "VENTANA" ? { ...poner, pideMotivo: true } : poner;
}

/** Qué se ofrece sobre el precio según el estado de la habitación y los permisos (finalizada: DEC-RES-123 y 124, sin copiar). El servidor vuelve a decidir. */
export function loQueSePuedeConElPrecio(
  estado: string,
  ofertas: Partial<OfertasDelPrecio & { crearTarifa: boolean }>,
) {
  const abierta = estado === "CONFIRMADA" || estado === "EN_CASA";
  const finalizada = estado === "FINALIZADA";
  const conPrecio = abierta || finalizada;
  return {
    ajustar: conPrecio && ofertas.ajustarPrecio === true,
    copiar: abierta && ofertas.copiarPrecio === true,
    cortesia: conPrecio && ofertas.darCortesia === true,
    abierta,
    finalizada,
    crearTarifa: ofertas.crearTarifa === true,
  };
}

/**
 * El precio de una habitación en la ficha (DEC-RES-082): cada noche con su importe o «Sin precio», y el total. Solo da formato; no suma ni calcula. Con un importe suelto no hay noches, solo el total.
 * «Editar» y «Quitar» van en una noche con precio de una habitación abierta, con `ajustar` (finalizada, DEC-RES-123 y 124: «Editar», cortesía de una noche con precio y «Poner precio» con motivo; no «Quitar» ni «Copiar»); «Copiar», además, solo si hay noches sin precio, con `copiar`; «Dar una noche de cortesía», en una noche sin
 * precio o que cobra algo, con `cortesia`. El servidor vuelve a decidir.
 */
export function precioDe(
  precio: PrecioLeido | null,
  puede: Readonly<{
    ajustar: boolean;
    /** `estadias.pactar_precio`: copiar un precio. */
    copiar: boolean;
    cortesia: boolean;
    /** La habitación está confirmada o en la casa. */
    abierta: boolean;
    /** Ya se registró la salida. */
    finalizada?: boolean;
    crearTarifa?: boolean;
  }>,
  d: DiccionarioResuelto,
): PrecioDeLaTarjeta | null {
  if (precio === null) return null;
  const mostrar = (importe: string | null) =>
    importe === null ? texto(d, "catalogo.precio.sin_precio") : formatearImporte(importe);
  const sinPrecio = precio.noches.filter((n) => n.total === null).length;
  const faltan = sinPrecio > 0;
  return {
    titulo: texto(d, "fiscal.pantalla.emitir_precio"),
    noches: precio.noches.map((n) => {
      const conPrecio = n.conceptos.length > 0;
      return {
        noche: n.noche,
        fecha: fechaParaMostrar(civil(n.noche)),
        // En $ 0 con concepto es una cortesía (la base no deja otra cosa): se dice.
        importe:
          conPrecio && !n.regalable
            ? `${mostrar(n.total)} · ${texto(d, "ventas.ticket.estado.cortesia")}`
            : mostrar(n.total),
        conceptos: n.conceptos.map((c) => ({
          id: c.id,
          nombre: c.producto ?? texto(d, "catalogo.carta.no_disponible"),
          importe: c.importe,
        })),
        editar: conPrecio && puede.ajustar,
        quitar: conPrecio && puede.ajustar && puede.finalizada !== true,
        copiar: conPrecio && faltan && puede.copiar,
        // Una noche que ya está en cero no se vuelve a regalar; lo decide el servidor.
        cortesia: puede.cortesia && n.regalable && (conPrecio || puede.finalizada !== true),
      };
    }),
    total: {
      // Con noches sin precio, la suma es solo de lo cargado.
      rotulo: texto(
        d,
        faltan && precio.total !== null ? "reservas.reserva.total_parcial" : "ventas.venta.total",
      ),
      importe: mostrar(precio.total),
    },
    poner: ponerEnLaTarjeta(precio, sinPrecio, puede, d),
    textos: {
      editar: texto(d, "catalogo.accion.editar"),
      quitar: texto(d, "catalogo.accion.quitar"),
      copiar: texto(d, "catalogo.accion.copiar"),
      cortesia: texto(d, "roles.accion.estadias.dar_cortesia"),
      importe: texto(d, "ventas.cobro.importe"),
      total: texto(d, "ventas.venta.total"),
      motivo: texto(d, "stock.accion.motivo"),
      guardar: texto(d, "catalogo.accion.guardar"),
      volver: texto(d, "ventas.ticket.volver"),
      cerrar: texto(d, "salon.texto.escritorio_cerrar"),
    },
  };
}
