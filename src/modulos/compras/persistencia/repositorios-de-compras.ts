import type { Kysely } from "kysely";
import type { ComprasDb } from "./esquema";
import {
  crearRepositorioDeConfirmacionesFiscales,
  type RepositorioDeConfirmacionesFiscales,
} from "./repositorio-de-confirmaciones-fiscales";
import { crearProductosParaCompras, type ProductosParaCompras } from "./productos-para-compras";
import {
  crearRepositorioDeConfiguracionDeCompras,
  type RepositorioDeConfiguracionDeCompras,
} from "./repositorio-de-configuracion";
import { crearRepositorioDeFichas, type RepositorioDeFichas } from "./repositorio-de-fichas";
import {
  crearRepositorioDeLecturasDeCompras,
  type RepositorioDeLecturasDeCompras,
} from "./repositorio-de-lecturas-de-compras";
import {
  crearRepositorioDeConciliaciones,
  type RepositorioDeConciliaciones,
} from "./repositorio-de-conciliaciones";
import {
  crearRepositorioDeDetalleDeComprobantes,
  type RepositorioDeDetalleDeComprobantes,
} from "./repositorio-de-detalle-de-comprobantes";
import {
  crearRepositorioDeComprobantes,
  type RepositorioDeComprobantes,
} from "./repositorio-de-comprobantes";
import { crearRepositorioDePagos, type RepositorioDePagos } from "./repositorio-de-pagos";
import {
  crearRepositorioDePagosACuenta,
  type RepositorioDePagosACuenta,
} from "./repositorio-de-pagos-a-cuenta";
import { crearRepositorioDeAdjuntos, type RepositorioDeAdjuntos } from "./repositorio-de-adjuntos";
import { crearRepositorioDePedidos, type RepositorioDePedidos } from "./repositorio-de-pedidos";
import { crearRepositorioDeRastro, type RepositorioDeRastro } from "./repositorio-de-rastro";
import { crearRepositorioDeCierres, type RepositorioDeCierres } from "./repositorio-de-cierres";
import {
  crearRepositorioDeRespuestas,
  type RepositorioDeRespuestas,
} from "./repositorio-de-respuestas";
import {
  crearRepositorioDeAdjuntosDeRespuesta,
  type RepositorioDeAdjuntosDeRespuesta,
} from "./repositorio-de-adjuntos-de-respuesta";
import {
  crearRepositorioDeCorreosSinPedido,
  type RepositorioDeCorreosSinPedido,
} from "./repositorio-de-correos-sin-pedido";
import {
  crearRepositorioDeReintegros,
  type RepositorioDeReintegros,
} from "./repositorio-de-reintegros";
import {
  crearRepositorioDeRetenciones,
  type RepositorioDeRetenciones,
} from "./repositorio-de-retenciones";
import {
  crearRepositorioDeRecepciones,
  type RepositorioDeRecepciones,
} from "./repositorio-de-recepciones";
import {
  crearRepositorioDeRecepcionesSeparadas,
  type RepositorioDeRecepcionesSeparadas,
} from "./repositorio-de-recepciones-separadas";
import {
  crearRepositorioDeCorrecciones,
  type RepositorioDeCorrecciones,
} from "./repositorio-de-correcciones";
import {
  crearRepositorioDeCorreccionesDeLoRecibido,
  type RepositorioDeCorreccionesDeLoRecibido,
} from "./repositorio-de-correcciones-de-lo-recibido";
import {
  crearRepositorioDeLecturasSeparadas,
  type RepositorioDeLecturasSeparadas,
} from "./repositorio-de-lecturas-separadas";
import {
  crearRepositorioDeExportacionDeCompras,
  type RepositorioDeExportacionDeCompras,
} from "./repositorio-de-exportacion-de-compras";
import {
  crearRepositorioDeGastoPorRubro,
  type RepositorioDeGastoPorRubro,
} from "./repositorio-de-gasto-por-rubro";
import { crearRepositorioDeLibroIva, type RepositorioDeLibroIva } from "./repositorio-de-libro-iva";
import { crearRepositorioDeOfertas, type RepositorioDeOfertas } from "./repositorio-de-ofertas";
import {
  crearRepositorioDeNotasDeCredito,
  type RepositorioDeNotasDeCredito,
} from "./repositorio-de-notas-de-credito";
import {
  crearRepositorioDeDevoluciones,
  type RepositorioDeDevoluciones,
} from "./repositorio-de-devoluciones";
import {
  crearRepositorioDeRubrosDeGasto,
  type RepositorioDeRubrosDeGasto,
} from "./repositorio-de-rubros-de-gasto";
import { crearRepositorioDeGastos, type RepositorioDeGastos } from "./repositorio-de-gastos";
import { crearRepositorioDeVinculos, type RepositorioDeVinculos } from "./repositorio-de-vinculos";
import {
  crearRepositorioDeMarcasDeSalida,
  type RepositorioDeMarcasDeSalida,
} from "./repositorio-de-marcas-de-salida";
import {
  crearLecturaDeDiferenciasDelProveedor,
  type LecturaDeDiferenciasDelProveedor,
} from "./lectura-de-diferencias-del-proveedor";
import {
  crearLecturaDeOrdenesPorEstado,
  type LecturaDeOrdenesPorEstado,
} from "./lectura-de-ordenes-por-estado";
import { crearRepositorioDeOrdenes, type RepositorioDeOrdenes } from "./repositorio-de-ordenes";
import {
  crearRepositorioDeDiferencias,
  type RepositorioDeDiferencias,
} from "./repositorio-de-diferencias";
import {
  crearRepositorioDeTolerancias,
  type RepositorioDeTolerancias,
} from "./repositorio-de-tolerancias";
import {
  crearRepositorioDeCuentasBancarias,
  type RepositorioDeCuentasBancarias,
} from "./repositorio-de-cuentas-bancarias";
import {
  crearRepositorioDeAvisosDeCambio,
  type RepositorioDeAvisosDeCambio,
} from "./repositorio-de-avisos-de-cambio";

/**
 * Los repositorios de compras, armados sobre la MISMA conexión de la transacción. La composición los junta con los de los demás módulos en UNA sola `Tx`:
 * los nombres genéricos llevan `DeCompra` o `DeProveedor` para no pisar a otros. Una prueba de la composición exige que ninguna clave se repita.
 */
export type RepositoriosDeCompras = Readonly<{
  fichasDeCompra: RepositorioDeFichas;
  ofertasDeProveedor: RepositorioDeOfertas;
  configuracionDeCompras: RepositorioDeConfiguracionDeCompras;
  rubrosDeGasto: RepositorioDeRubrosDeGasto;
  gastos: RepositorioDeGastos;
  /** La marca «Esa salida ya tiene factura» (GS-MARCA, 0135). */
  marcasDeSalida: RepositorioDeMarcasDeSalida;
  recepciones: RepositorioDeRecepciones;
  recepcionesSeparadas: RepositorioDeRecepcionesSeparadas;
  lecturasDeCompras: RepositorioDeLecturasDeCompras;
  lecturasSeparadas: RepositorioDeLecturasSeparadas;
  comprobantesDeProveedor: RepositorioDeComprobantes;
  detalleDeComprobantes: RepositorioDeDetalleDeComprobantes;
  conciliacionesDeCompra: RepositorioDeConciliaciones;
  pagosDeProveedor: RepositorioDePagos;
  pagosACuentaDeProveedor: RepositorioDePagosACuenta;
  /** Los archivos de una factura o de un pago (0195): la subida pedida y el adjunto confirmado, de solo inserción. */
  adjuntosDeCompras: RepositorioDeAdjuntos;
  /** Los pedidos de pago a Administración y sus envíos por correo (0196), de solo inserción. */
  pedidosDePago: RepositorioDePedidos;
  cuentasBancarias: RepositorioDeCuentasBancarias;
  avisosDeCambio: RepositorioDeAvisosDeCambio;
  /** Lecturas del rastro de una factura (pedidos con sus correos y actos de conciliación con su persona): solo lectura. */
  rastroDeCompras: RepositorioDeRastro;
  /** Las respuestas por correo a un pedido de pago (0206): de solo inserción, idempotentes por el id del correo. */
  respuestasDePedido: RepositorioDeRespuestas;
  /** Los adjuntos de esas respuestas (0280): guardados o rechazados, de solo inserción. */
  adjuntosDeRespuesta: RepositorioDeAdjuntosDeRespuesta;
  /** El correo que llegó sin pedido (0280): de solo inserción, idempotente por el id del correo. */
  correosSinPedido: RepositorioDeCorreosSinPedido;
  /** El cierre de un pedido de pago (0207): deja de recibir respuestas; de solo inserción. */
  cierresDePedido: RepositorioDeCierres;
  reintegrosDeProveedor: RepositorioDeReintegros;
  retencionesDePago: RepositorioDeRetenciones;
  correccionesDeCompra: RepositorioDeCorrecciones;
  confirmacionesFiscales: RepositorioDeConfirmacionesFiscales;
  correccionesDeLoRecibido: RepositorioDeCorreccionesDeLoRecibido;
  ordenesDeCompra: RepositorioDeOrdenes;
  /** DEC-CLI-001: si el proveedor tiene órdenes pedidas o en borrador (impiden anonimizarlo). */
  ordenesPorEstado: LecturaDeOrdenesPorEstado;
  /** DEC-CLI-001: si el proveedor tiene diferencias de la conciliación sin cerrar (impiden anonimizarlo). */
  diferenciasDelProveedor: LecturaDeDiferenciasDelProveedor;
  diferenciasDeCompra: RepositorioDeDiferencias;
  vinculosDeDiferencia: RepositorioDeVinculos;
  toleranciasDeCompra: RepositorioDeTolerancias;
  devolucionesAProveedor: RepositorioDeDevoluciones;
  notasDeCredito: RepositorioDeNotasDeCredito;
  productosParaCompras: ProductosParaCompras;
  exportacionDeCompras: RepositorioDeExportacionDeCompras;
  libroIvaDeCompras: RepositorioDeLibroIva;
  gastoPorRubroDeCompras: RepositorioDeGastoPorRubro;
}>;

export function crearRepositoriosDeCompras(db: {
  withTables<T extends object>(): Kysely<T & ComprasDb>;
}): RepositoriosDeCompras {
  const conexion = db.withTables<ComprasDb>();
  return {
    fichasDeCompra: crearRepositorioDeFichas(conexion),
    ofertasDeProveedor: crearRepositorioDeOfertas(conexion),
    configuracionDeCompras: crearRepositorioDeConfiguracionDeCompras(conexion),
    rubrosDeGasto: crearRepositorioDeRubrosDeGasto(conexion),
    gastos: crearRepositorioDeGastos(conexion),
    marcasDeSalida: crearRepositorioDeMarcasDeSalida(conexion),
    recepciones: crearRepositorioDeRecepciones(conexion),
    recepcionesSeparadas: crearRepositorioDeRecepcionesSeparadas(conexion),
    lecturasDeCompras: crearRepositorioDeLecturasDeCompras(conexion),
    lecturasSeparadas: crearRepositorioDeLecturasSeparadas(conexion),
    comprobantesDeProveedor: crearRepositorioDeComprobantes(conexion),
    detalleDeComprobantes: crearRepositorioDeDetalleDeComprobantes(conexion),
    conciliacionesDeCompra: crearRepositorioDeConciliaciones(conexion),
    pagosDeProveedor: crearRepositorioDePagos(conexion),
    pagosACuentaDeProveedor: crearRepositorioDePagosACuenta(conexion),
    adjuntosDeCompras: crearRepositorioDeAdjuntos(conexion),
    pedidosDePago: crearRepositorioDePedidos(conexion),
    cuentasBancarias: crearRepositorioDeCuentasBancarias(conexion),
    avisosDeCambio: crearRepositorioDeAvisosDeCambio(conexion),
    rastroDeCompras: crearRepositorioDeRastro(conexion),
    respuestasDePedido: crearRepositorioDeRespuestas(conexion),
    adjuntosDeRespuesta: crearRepositorioDeAdjuntosDeRespuesta(conexion),
    correosSinPedido: crearRepositorioDeCorreosSinPedido(conexion),
    cierresDePedido: crearRepositorioDeCierres(conexion),
    reintegrosDeProveedor: crearRepositorioDeReintegros(conexion),
    retencionesDePago: crearRepositorioDeRetenciones(conexion),
    correccionesDeCompra: crearRepositorioDeCorrecciones(conexion),
    confirmacionesFiscales: crearRepositorioDeConfirmacionesFiscales(conexion),
    correccionesDeLoRecibido: crearRepositorioDeCorreccionesDeLoRecibido(conexion),
    ordenesDeCompra: crearRepositorioDeOrdenes(conexion),
    ordenesPorEstado: crearLecturaDeOrdenesPorEstado(conexion),
    diferenciasDelProveedor: crearLecturaDeDiferenciasDelProveedor(conexion),
    diferenciasDeCompra: crearRepositorioDeDiferencias(conexion),
    vinculosDeDiferencia: crearRepositorioDeVinculos(conexion),
    toleranciasDeCompra: crearRepositorioDeTolerancias(conexion),
    devolucionesAProveedor: crearRepositorioDeDevoluciones(conexion),
    notasDeCredito: crearRepositorioDeNotasDeCredito(conexion),
    productosParaCompras: crearProductosParaCompras(conexion),
    exportacionDeCompras: crearRepositorioDeExportacionDeCompras(conexion),
    libroIvaDeCompras: crearRepositorioDeLibroIva(conexion),
    gastoPorRubroDeCompras: crearRepositorioDeGastoPorRubro(conexion),
  };
}
