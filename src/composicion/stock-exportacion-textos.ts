import { texto } from "../capacidades/vocabulario/vocabulario";
import { CLAVE_DE_TEXTO_DE_UNIDAD } from "../capacidades/vocabulario/unidades-de-medida";

/**
 * Los textos de los archivos de stock (nombres de hoja, encabezados y valores de celda) sacados del catálogo de textos aprobados: ninguno es nuevo, todos ya se ven en otra pantalla o
 * archivo. Una clase o un motivo sin texto aprobado sale como celda vacía (lista de permitidos), nunca con el código interno.
 */
type Clave = Parameters<typeof texto>[1];
const t = (clave: Clave): string => texto({}, clave);

const comunes = () => ({
  sucursal: t("sucursal.etiqueta"),
  deposito: t("compras.compra.deposito"),
  articulo: t("stock.accion.articulo"),
  unidad: t("catalogo.dato.unidad"),
});

export const nombreDeLaHojaDeExistencias = (): string => t("stock.pantalla.existencias");
export const nombreDeLaHojaDeMovimientos = (): string => t("stock.pantalla.movimientos");

export const encabezadosDeExistencias = (): readonly string[] => {
  const c = comunes();
  return [
    c.sucursal,
    c.deposito,
    c.articulo,
    t("stock.pantalla.existencia"),
    c.unidad,
    t("stock.accion.costo_por_unidad"),
    t("stock.carga.valor"),
    t("stock.accion.sin_costo"),
    t("compras.exportacion.cabecera.moneda"),
  ];
};

export const rotuloDelTotal = (): string => t("ventas.venta.total");

export const encabezadosDeMovimientos = (): readonly string[] => {
  const c = comunes();
  return [
    t("compras.exportacion.cabecera.fecha_de_negocio"),
    t("compras.exportacion.cabecera.registrado_el"),
    c.sucursal,
    c.deposito,
    t("compras.factura.tipo"),
    t("stock.accion.motivo"),
    c.articulo,
    t("stock.accion.cantidad"),
    c.unidad,
    t("stock.estado.anulado"),
    t("compras.exportacion.cabecera.registrado_por"),
    t("stock.accion.detalle"),
  ];
};

const CLASES: Readonly<Record<string, Clave>> = {
  ENTRADA: "stock.accion.entrada",
  SALIDA: "stock.accion.salida",
  TRANSFERENCIA: "stock.clase.transferencia",
  AJUSTE: "stock.clase.ajuste",
  AJUSTE_POR_CONTEO: "stock.clase.ajuste",
  ANULACION: "stock.clase.anulacion",
};

const MOTIVOS: Readonly<Record<string, Clave>> = {
  COMPRA: "stock.motivo.compra",
  CARGA_INICIAL: "stock.motivo.carga_inicial",
  DEVOLUCION_DE_CLIENTE: "stock.motivo.devolucion_de_cliente",
  OTRA_ENTRADA: "stock.motivo.otra_entrada",
  VENTA: "ventas.venta.titulo",
  CONSUMO_INTERNO: "stock.motivo.consumo_interno",
  MERMA: "stock.motivo.merma",
  ROTURA: "stock.motivo.rotura",
  VENCIMIENTO: "stock.motivo.vencimiento",
  OTRA_SALIDA: "stock.motivo.otra_salida",
  CORRECCION: "stock.motivo.correccion",
  CONTEO: "stock.pantalla.conteo",
};

const rotulo = (tabla: Readonly<Record<string, Clave>>, codigo: string): string | null =>
  Object.hasOwn(tabla, codigo) ? t(tabla[codigo] as Clave) : null;

export const textoDeLaClase = (clase: string): string | null => rotulo(CLASES, clase);
export const textoDelMotivo = (motivo: string): string | null => rotulo(MOTIVOS, motivo);
export const textoDeSiONo = (valor: boolean): string =>
  t(valor ? "exportacion_de_cuenta_corriente.si" : "exportacion_de_cuenta_corriente.no");
/** El nombre de la unidad; una que no está en la lista sale con su propio valor, como en las pantallas. */
export const unidadParaElArchivo = (unidadId: string): string =>
  rotulo(CLAVE_DE_TEXTO_DE_UNIDAD, unidadId) ?? unidadId;
