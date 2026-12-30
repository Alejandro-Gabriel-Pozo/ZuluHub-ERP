import {
  EN_DOLARES_VACIO,
  enDolaresParaElServidor,
  faltaUnoDeLosDos,
  type EnDolaresEscrito,
} from "../modelo-en-dolares";
import {
  alicuotasConIva,
  IVA_IMPRESO_VACIO,
  ivaImpresoParaElServidor,
  type IvaImpresoEscrito,
} from "../modelo-de-iva-impreso";
import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";
import type { ClaveDeTexto } from "../../../../../../src/capacidades/vocabulario/catalogo";
import { periodoParaElServidor } from "../modelo-de-periodo";
import {
  MOTIVO_VACIO,
  huellaDelContenido,
  motivoQueSale,
  type MotivoEscrito,
} from "../modelo-del-motivo-de-la-diferencia";
import {
  PERCEPCIONES_VACIAS,
  faltaLaDescripcion,
  percepcionesParaElServidor,
  type PercepcionesEscritas,
} from "../modelo-de-percepciones";
import {
  presentacionElegida,
  type RenglonEscrito,
  type RenglonCotizado,
} from "./modelo-de-nueva-compra";

/**
 * El modelo de la factura que se carga con «Nueva compra» cuando la empresa compra «Con factura» (maqueta `compra.html`, estados `factura` y `factura-total`; Compras PR 7). Puro: sin React ni servidor. NO calcula ningún
 * importe (neto, IVA, total calculado, si coincide: todo lo hace el servidor con la función del alta, `cotizarFactura`); solo arma el pedido y decide qué se precarga. Cada línea de la factura corresponde a un renglón de la
 * compra (el mismo orden) y va en la UNIDAD BASE del producto (la unidad en que se guarda lo recibido). Se precarga desde el renglón y la persona lo ajusta: la cantidad es la del renglón si se compró en la unidad base (si no, la
 * que dice el servidor que entra al stock) y el precio neto es el del renglón si se paga por la unidad base (si no, queda vacío: la conversión es del servidor, no de la pantalla).
 */

/** Los tipos que se ofrecen: facturas (la nota de crédito y la de débito no se cargan acá). La lista del dominio es la de `TIPOS_DE_COMPROBANTE_DE_PROVEEDOR`; la prueba `modelo-de-factura.test.ts` falla si difieren. */
export const TIPOS_DE_FACTURA = ["FACTURA_A", "FACTURA_B", "FACTURA_C"] as const;
export type TipoDeFactura = (typeof TIPOS_DE_FACTURA)[number];

/** Las alícuotas que se ofrecen (las más usadas primero, como al emitir): TODAS las del dominio, `ALICUOTAS_DE_COMPRA`; la prueba falla si falta una o sobra una. */
export const ALICUOTAS_PARA_ELEGIR = [
  "21",
  "10.5",
  "27",
  "5",
  "2.5",
  "0",
  "EXENTO",
  "NO_GRAVADO",
] as const;
const ALICUOTA_INICIAL = "21";

export const CLAVE_DE_TEXTO_DEL_TIPO: Readonly<Record<TipoDeFactura, ClaveDeTexto>> = {
  FACTURA_A: "compras.factura.tipo_factura_a",
  FACTURA_B: "compras.factura.tipo_factura_b",
  FACTURA_C: "compras.factura.tipo_factura_c",
};

export const CLAVE_DE_TEXTO_DE_LA_ALICUOTA: Readonly<
  Record<(typeof ALICUOTAS_PARA_ELEGIR)[number], ClaveDeTexto>
> = {
  "21": "catalogo.alicuota.21",
  "10.5": "catalogo.alicuota.10_5",
  "27": "catalogo.alicuota.27",
  "5": "catalogo.alicuota.5",
  "2.5": "catalogo.alicuota.2_5",
  "0": "catalogo.alicuota.0",
  EXENTO: "fiscal.pantalla.anular_alicuota_exento",
  NO_GRAVADO: "fiscal.pantalla.anular_alicuota_no_gravado",
};

/** Lo que la persona cambió de una línea de la factura; lo que no tocó se precarga del renglón. */
export type LineaDeFacturaEscrita = Readonly<{
  cantidad?: string;
  precio?: string;
  alicuota?: string;
}>;

export type FacturaEscrita = Readonly<{
  tipo: string;
  puntoDeVenta: string;
  numero: string;
  fecha: string;
  vencimientoDePago: string;
  /** El mes de IVA (una fecha `AAAA-MM-01`, o vacío = el mes de la fecha) y si la persona lo tocó a mano (`PeriodoEscrito`). */
  periodo: string;
  periodoTocado: boolean;
  percepciones: PercepcionesEscritas;
  totalSegunFactura: string;
  /** Solo para la primera factura de un proveedor sin CUIT. */
  cuit: string;
  /** El motivo de la diferencia con el total del papel (COM-02b): solo se ve y sale cuando el servidor lo pide. */
  motivo: MotivoEscrito;
  /** El IVA tal como está impreso, si la persona lo escribe (A-68). */
  ivaImpreso: IvaImpresoEscrito;
  /** La anotación de una factura en dólares (DEC-COM-274). */
  enDolares: EnDolaresEscrito;
  /** Por el id del renglón de la compra. */
  lineas: Readonly<Record<number, LineaDeFacturaEscrita>>;
}>;

export const FACTURA_VACIA: FacturaEscrita = {
  tipo: "",
  puntoDeVenta: "",
  numero: "",
  fecha: "",
  vencimientoDePago: "",
  periodo: "",
  periodoTocado: false,
  percepciones: PERCEPCIONES_VACIAS,
  totalSegunFactura: "",
  cuit: "",
  motivo: MOTIVO_VACIO,
  ivaImpreso: IVA_IMPRESO_VACIO,
  enDolares: EN_DOLARES_VACIO,
  lineas: {},
};

/** Lo escrito en la factura, para saber si hay algo sin guardar: ni que el período se haya tocado a mano ni las marcas internas del motivo son datos (solo su texto). */
export const loEscritoEnLaFactura = (factura: FacturaEscrita) => ({
  ...factura,
  periodoTocado: false,
  motivo: factura.motivo.texto,
});

const esTipoDeFactura = (valor: string): valor is TipoDeFactura =>
  (TIPOS_DE_FACTURA as readonly string[]).includes(valor);

/** Una factura A discrimina el IVA (cada línea lleva su alícuota); una B o C no. Es solo qué se dibuja: la cuenta y la validación son del servidor (`discriminaIva` del dominio; la prueba compara). */
export const discriminaIva = (tipo: string): boolean => tipo === "FACTURA_A";

export const conLinea = (
  factura: FacturaEscrita,
  renglonId: number,
  cambios: LineaDeFacturaEscrita,
): FacturaEscrita => ({
  ...factura,
  lineas: { ...factura.lineas, [renglonId]: { ...factura.lineas[renglonId], ...cambios } },
});

/** La cantidad de la línea: la que escribió la persona o, si no tocó nada, la precargada del renglón. */
export function cantidadDeLaLinea(
  factura: FacturaEscrita,
  renglon: RenglonEscrito,
  cotizado: RenglonCotizado | undefined,
): string {
  const escrita = factura.lineas[renglon.id]?.cantidad;
  if (escrita !== undefined) return escrita;
  // Con una presentación la cantidad del renglón son presentaciones («3 cajas»): la factura va en la unidad base, así que se precarga lo que entra al stock.
  if (renglon.unidadDeCompra === renglon.unidadBase && presentacionElegida(renglon) === null) {
    return renglon.cantidad;
  }
  return cotizado === undefined ? "" : sinCerosDeRelleno(cotizado.cantidadEnStock);
}

/** El precio neto de la línea: el que escribió la persona o el del renglón si se paga por la unidad base; si no, vacío. */
export function precioDeLaLinea(factura: FacturaEscrita, renglon: RenglonEscrito): string {
  const escrito = factura.lineas[renglon.id]?.precio;
  if (escrito !== undefined) return escrito;
  return renglon.unidadDePrecio === renglon.unidadBase ? renglon.precio : "";
}

/** Lo escrito de un renglón que se quitó: se borra, porque el id (`idSiguiente`) puede volver a usarse y el producto nuevo heredaría su cantidad, su precio y su IVA. */
export function sinLinea(factura: FacturaEscrita, renglonId: number): FacturaEscrita {
  const lineas = { ...factura.lineas };
  delete lineas[renglonId];
  return { ...factura, lineas };
}

const esAlicuotaParaElegir = (valor: string): boolean =>
  (ALICUOTAS_PARA_ELEGIR as readonly string[]).includes(valor);

/**
 * El IVA de la línea: el que eligió la persona (manda el comprobante del proveedor; no cambia la ficha del producto) o, si no tocó nada, el de la ficha; sin ficha, o con uno que no se ofrece, `ALICUOTA_INICIAL`.
 */
export function alicuotaDeLaLinea(factura: FacturaEscrita, renglon: RenglonEscrito): string {
  const escrita = factura.lineas[renglon.id]?.alicuota;
  if (escrita !== undefined) return escrita;
  const deLaFicha = renglon.alicuotaDeLaFicha ?? "";
  return esAlicuotaParaElegir(deLaFicha) ? deLaFicha : ALICUOTA_INICIAL;
}

/** «2000.0000» pasa a «2000»; «1.5000», a «1.5»: el mismo valor canónico, sin ceros de relleno. */
export function sinCerosDeRelleno(decimal: string): string {
  if (!decimal.includes(".")) return decimal;
  return decimal.replace(/0+$/, "").replace(/\.$/, "");
}

type LineaParaElServidor = Readonly<{
  renglon: number;
  cantidadFacturada: string;
  precioNeto: string;
  alicuota: string | null;
}>;

function lineasParaElServidor(
  factura: FacturaEscrita,
  renglones: readonly RenglonEscrito[],
  cotizados: ReadonlyMap<string, RenglonCotizado>,
): readonly LineaParaElServidor[] {
  return renglones.map((r, i) => ({
    renglon: i + 1,
    cantidadFacturada: cantidadDeLaLinea(factura, r, cotizados.get(r.productoId)),
    precioNeto: precioDeLaLinea(factura, r),
    alicuota: discriminaIva(factura.tipo) ? alicuotaDeLaLinea(factura, r) : null,
  }));
}

/** Las líneas que ya tienen cantidad y precio, para pedir los avisos (no hace falta el total ni el resto de la factura). */
export function lineasParaAvisar(
  factura: FacturaEscrita,
  renglones: readonly RenglonEscrito[],
  cotizados: ReadonlyMap<string, RenglonCotizado>,
) {
  if (!esTipoDeFactura(factura.tipo)) return [];
  return lineasParaElServidor(factura, renglones, cotizados).filter(
    (l) => l.cantidadFacturada !== "" && l.precioNeto !== "",
  );
}

/** El IVA impreso que sale: de las alícuotas que las líneas tienen (solo una A las tiene). */
const ivaImpresoDeLaFactura = (factura: FacturaEscrita, lineas: readonly LineaParaElServidor[]) =>
  ivaImpresoParaElServidor(factura.ivaImpreso, alicuotasConIva(lineas.map((l) => l.alicuota)));

/** La factura está completa para cotizar: tipo, total según la factura y cantidad y precio de cada línea. */
function lista(factura: FacturaEscrita, lineas: readonly LineaParaElServidor[]): boolean {
  return (
    esTipoDeFactura(factura.tipo) &&
    factura.totalSegunFactura !== "" &&
    lineas.length > 0 &&
    lineas.every((l) => l.cantidadFacturada !== "" && l.precioNeto !== "")
  );
}

/** Lo que se manda a `cotizarFactura`; `null` mientras falta algo (nada que mostrar todavía). Las percepciones sin importe no salen. */
export function facturaParaCotizar(
  factura: FacturaEscrita,
  renglones: readonly RenglonEscrito[],
  cotizados: ReadonlyMap<string, RenglonCotizado>,
) {
  const lineas = lineasParaElServidor(factura, renglones, cotizados);
  if (!lista(factura, lineas)) return null;
  return {
    tipo: factura.tipo,
    lineas: lineas.map(({ cantidadFacturada, precioNeto, alicuota }) => ({
      cantidadFacturada,
      precioNeto,
      alicuota,
    })),
    percepciones: percepcionesParaElServidor(factura.percepciones),
    totalSegunFactura: factura.totalSegunFactura,
    ...ivaImpresoDeLaFactura(factura, lineas),
  };
}

/** La huella de lo que entra en la cuenta de la factura (lo mismo que se cotiza): con otro contenido el motivo de la diferencia ya no vale. */
export const huellaDeLaFactura = (
  factura: FacturaEscrita,
  renglones: readonly RenglonEscrito[],
  cotizados: ReadonlyMap<string, RenglonCotizado>,
): string => huellaDelContenido(facturaParaCotizar(factura, renglones, cotizados));

/** Lo que sale con «Comprar y recibir»: la factura completa; `null` si falta algo (el botón queda apagado). Un opcional en blanco es «no hay»; el servidor valida todo. */
export function facturaParaElServidor(
  factura: FacturaEscrita,
  renglones: readonly RenglonEscrito[],
  cotizados: ReadonlyMap<string, RenglonCotizado>,
  pideCuit: boolean,
  /** Lo que cotizó el servidor (`null` si no se cotizó): su estado de la diferencia decide si el motivo sale. */
  cuentas: Pick<FacturaCotizada, "diferenciaDelTotal"> | null | undefined = null,
) {
  const lineas = lineasParaElServidor(factura, renglones, cotizados);
  if (
    !lista(factura, lineas) ||
    factura.puntoDeVenta === "" ||
    factura.numero === "" ||
    factura.fecha === "" ||
    (pideCuit && factura.cuit === "") ||
    faltaLaDescripcion(factura.percepciones) ||
    faltaUnoDeLosDos(factura.enDolares)
  ) {
    return null;
  }
  const motivo = motivoQueSale(
    factura.motivo,
    huellaDeLaFactura(factura, renglones, cotizados),
    cuentas?.diferenciaDelTotal.estado ?? null,
  );
  return {
    tipo: factura.tipo,
    puntoDeVenta: factura.puntoDeVenta,
    numero: factura.numero,
    fecha: factura.fecha,
    vencimientoDePago: factura.vencimientoDePago === "" ? null : factura.vencimientoDePago,
    periodo: periodoParaElServidor(factura.periodo),
    lineas,
    percepciones: percepcionesParaElServidor(factura.percepciones),
    totalSegunFactura: factura.totalSegunFactura,
    cuitDelProveedor: pideCuit ? factura.cuit : null,
    ...ivaImpresoDeLaFactura(factura, lineas),
    ...enDolaresParaElServidor(factura.enDolares),
    ...(motivo === null ? {} : { motivoDeLaDiferencia: motivo }),
  };
}

/** Lo que devuelve `cotizarFactura` (la misma forma que `FacturaCotizadaParaLaPantalla` de la composición: la UI no importa la composición). */
export type FacturaCotizada = Readonly<{
  lineas: readonly Readonly<{ netoDeLinea: string; ivaDeLinea: string }>[];
  totalCalculado: string;
  totalSegunFactura: string;
  totalCoincide: boolean;
  /** El estado de la diferencia con el total del papel, calculado por el servidor (COM-02b): la pantalla pide el motivo solo con `FUERA_DEL_TOPE`. */
  diferenciaDelTotal: Readonly<{
    estado: "IGUAL" | "REDONDEO" | "FUERA_DEL_TOPE";
    diferencia: string;
    tope: string;
  }>;
  /** Solo un gasto repartido: el rechazo que daría el alta; ahí el motivo no sirve y se muestra esto en su lugar. */
  rechazo?: ErrorPublico | null;
}>;
