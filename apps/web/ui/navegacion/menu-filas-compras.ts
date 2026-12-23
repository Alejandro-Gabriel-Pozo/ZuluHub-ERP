import { RUTA_DE_CLIENTES } from "../plantillas/clientes/modelo-de-directorio";
import {
  RUTA_DE_COMPRAS,
  RUTA_DE_DEVOLUCIONES,
  RUTA_DEL_DESTINATARIO_DE_PEDIDOS,
  RUTA_DE_DIFERENCIAS,
  RUTA_DE_PEDIDOS_DE_PAGO,
  RUTA_DE_RESPUESTAS_DE_PEDIDOS,
  RUTA_DE_FACTURAS,
  RUTA_DE_NOTAS,
  RUTA_DE_ORDENES,
  RUTA_DE_RECEPCIONES,
  RUTA_DE_GASTOS,
  RUTA_DE_PROVEEDORES_CON_SALDO,
  RUTA_DEL_GASTO_POR_RUBRO,
  RUTA_DEL_LIBRO_IVA,
  RUTA_DE_RETENCIONES_INCOMPLETAS,
  RUTA_DE_RUBROS_DE_GASTO,
  RUTA_DEL_NIVEL_DE_COMPRAS,
} from "../plantillas/compras/rutas-de-compras";

/**
 * Las filas del área Compras del menú (compras y proveedores, lo cotidiano primero: Compras, Proveedores, Recepciones, Órdenes, Facturas, Devoluciones, Notas de crédito, Gastos, Proveedores con saldo, Retenciones; al final lo de configuración y reportes: Rubros de gasto, Nivel de compras, Libro IVA, Gasto por rubro; el orden lo pidió el informe de Usuario 0, hallazgo H7). Es SOLO una parte de la tabla del menú (`menu.ts`, que las compone en el orden de las áreas y es la única fuente que lee el resto): sumar una pantalla de este
 * área es sumar UNA fila acá. Los tipos y las reglas viven en `menu.ts`, que comprueba cada fila contra ellos al componerlas. Previene: que la tabla pase el tope de largo de archivo
 * (deuda `archivo-grande`).
 */
export const FILAS_DE_COMPRAS = [
  // «Compras» (Compras PR 3): la lista de compras de la sucursal, solo lectura. Módulo `compras` y la acción de su consulta (`recepciones.ver`, los tres roles); nace cerrada: sin la acción no se ofrece.
  {
    tipo: "pantalla",
    clave: "compras",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "recepciones.ver",
    perilla: null,
    href: RUTA_DE_COMPRAS,
    etiqueta: "compras.compra.compras",
    departamento: null,
  },
  {
    tipo: "pantalla",
    clave: "proveedores",
    area: "compras",
    grupo: "compras",
    modulo: "clientes",
    accion: "partes.ver",
    perilla: null,
    href: `${RUTA_DE_CLIENTES}?rol=proveedor`,
    etiqueta: "clientes.lista.proveedores",
    departamento: null,
  },
  // «Recepciones» (Compras 4, recepción separada): la lista de recepciones de la sucursal. Módulo `compras` y la acción de su lectura (`recepciones.ver`, los tres roles); la perilla `recepcion_separada` es del plan de la
  // empresa (DEC-0902): sin ella la entrada no se ofrece. Nace cerrada: sin la acción o sin la perilla no se ofrece.
  {
    tipo: "pantalla",
    clave: "recepciones",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "recepciones.ver",
    perilla: "recepcion_separada",
    href: RUTA_DE_RECEPCIONES,
    etiqueta: "compras.recepcion.titulo_lista",
    departamento: null,
  },
  // «Órdenes de compra» (N4): la lista de órdenes dentro del alcance de la persona. Módulo `compras` y la acción de su lectura (`ordenes_de_compra.ver`, los tres roles); la perilla `conciliacion_de_tres_vias` es del plan
  // de la empresa (la misma que exige crear una orden): sin ella la entrada no se ofrece. Nace cerrada: sin la acción o sin la perilla no se ofrece.
  {
    tipo: "pantalla",
    clave: "ordenes-de-compra",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "ordenes_de_compra.ver",
    perilla: "conciliacion_de_tres_vias",
    href: RUTA_DE_ORDENES,
    etiqueta: "compras.orden.ordenes_de_compra",
    departamento: null,
  },
  // «Diferencias de compra»: lo que la conciliación de tres vías dejó distinto, para resolver. La acción de su lectura (`diferencias_de_compra.ver`, gerente y administrador) y la perilla de tres vías, como las órdenes: sin ella la entrada no se ofrece.
  {
    tipo: "pantalla",
    clave: "diferencias-de-compra",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "diferencias_de_compra.ver",
    perilla: "conciliacion_de_tres_vias",
    href: RUTA_DE_DIFERENCIAS,
    etiqueta: "roles.accion.diferencias_de_compra.ver",
    departamento: null,
  },
  // «Facturas» (Compras 4, la factura de la empresa y su conciliación): la lista de facturas de la empresa. Módulo `compras` y la acción de su lectura (`comprobantes_de_proveedor.ver`, los tres roles); la perilla
  // `recepcion_separada` es del plan de la empresa (DEC-0902): sin ella la entrada no se ofrece. Nace cerrada: sin la acción o sin la perilla no se ofrece.
  {
    tipo: "pantalla",
    clave: "facturas",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "comprobantes_de_proveedor.ver",
    perilla: "recepcion_separada",
    href: RUTA_DE_FACTURAS,
    etiqueta: "compras.factura.titulo_lista",
    departamento: null,
  },
  // «Devoluciones al proveedor»: la lista de devoluciones de la sucursal. Módulo `compras` y la acción de su lectura (`devoluciones_a_proveedor.ver`, los tres roles); SIN perilla: se devuelve también sin
  // recepción separada (DEC-COM-211). Nace cerrada: sin la acción no se ofrece.
  {
    tipo: "pantalla",
    clave: "devoluciones-al-proveedor",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "devoluciones_a_proveedor.ver",
    perilla: null,
    href: RUTA_DE_DEVOLUCIONES,
    etiqueta: "compras.devolucion_proveedor.titulo_lista",
    departamento: null,
  },
  // «Notas de crédito» (Compras 4, notas del proveedor): la lista de notas de crédito de la empresa. Módulo `compras` y la acción de su lectura (`notas_de_credito_de_proveedor.ver`, los tres roles); SIN
  // perilla: es la misma condición con la que se ofrece hoy el enlace «Notas de crédito» de la ficha de la compra y del detalle de la factura (solo el permiso de ver; el plan decide lo que se puede cargar, no lo que se ve). Nace cerrada: sin la acción no se ofrece.
  {
    tipo: "pantalla",
    clave: "notas-de-credito",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "notas_de_credito_de_proveedor.ver",
    perilla: null,
    href: RUTA_DE_NOTAS,
    etiqueta: "compras.factura.notas_de_credito",
    departamento: null,
  },
  // «Gastos» (Compras GS-2): la lista de gastos y «Nuevo gasto». Módulo `compras` y la acción de su lectura (`gastos.ver`, gerente y administrador; el operador no la ve); nace cerrada: sin la acción no se ofrece.
  {
    tipo: "pantalla",
    clave: "gastos",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "gastos.ver",
    perilla: null,
    href: RUTA_DE_GASTOS,
    etiqueta: "compras.gasto.titulo_lista",
    departamento: null,
  },
  // «Proveedores con saldo» (Compras CP-5b): lo que se le debe a cada proveedor, con sus facturas vencidas; de ahí se entra a la cuenta del proveedor. Módulo `compras` y la acción de su lectura
  // (`comprobantes_de_proveedor.pagar`, gerente y administrador; el operador no la ve); la lectura exige además alcance sobre todas las sucursales. Nace cerrada: sin la acción no se ofrece.
  {
    tipo: "pantalla",
    clave: "proveedores-con-saldo",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "comprobantes_de_proveedor.pagar",
    perilla: null,
    href: RUTA_DE_PROVEEDORES_CON_SALDO,
    etiqueta: "compras.cuenta.proveedores_con_saldo",
    departamento: null,
  },
  // «Retenciones con datos incompletos» (Compras CP-2c-2): las retenciones del período a las que les falta algún dato del certificado, con «Completar datos». Módulo `compras` y la acción de su lectura
  // (`comprobantes_de_proveedor.pagar`, gerente y administrador; el operador no la ve); la lectura exige además alcance sobre todas las sucursales. Nace cerrada: sin la acción no se ofrece.
  {
    tipo: "pantalla",
    clave: "retenciones-incompletas",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "comprobantes_de_proveedor.pagar",
    perilla: null,
    href: RUTA_DE_RETENCIONES_INCOMPLETAS,
    etiqueta: "compras.cuenta.retenciones_incompletas",
    departamento: null,
  },
  // «Rubros de gasto» (Compras GS-1): crear y desactivar los rubros con los que se imputan los gastos. Módulo `compras` y la acción de su lectura (`rubros_de_gasto.administrar`, gerente y administrador); nace
  // cerrada: sin la acción no se ofrece. Sin perilla: la perilla «Gastos» del plan es de GS-2.
  {
    tipo: "pantalla",
    clave: "rubros-de-gasto",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "rubros_de_gasto.administrar",
    perilla: null,
    href: RUTA_DE_RUBROS_DE_GASTO,
    etiqueta: "compras.rubro.titulo",
    departamento: null,
  },
  // «Nivel de compras» (Compras PR 11): el gerente elige «Sin factura» o «Con factura». Módulo `compras` y la acción de su lectura (`compras.configurar`, solo gerente); nace cerrada: sin la acción no se ofrece.
  {
    tipo: "pantalla",
    clave: "nivel-de-compras",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "compras.configurar",
    perilla: null,
    href: RUTA_DEL_NIVEL_DE_COMPRAS,
    etiqueta: "compras.nivel.titulo",
    departamento: null,
  },
  // «Elegir a quién se piden los pagos» (pedido de pago a Administración): la dirección de Administración. Módulo `compras` y la acción `pedidos_de_pago.configurar` (gerente y administrador, DEC-COM-198); la lectura
  // «Pedidos de pago»: la lista con su detalle. La acción de verlos (`pedidos_de_pago.ver`, gerente y administrador); la lectura exige además alcance sobre todas las sucursales. Sin perilla.
  {
    tipo: "pantalla",
    clave: "pedidos-de-pago",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "pedidos_de_pago.ver",
    perilla: null,
    href: RUTA_DE_PEDIDOS_DE_PAGO,
    etiqueta: "roles.accion.pedidos_de_pago.ver",
    departamento: null,
  },
  // «Respuestas a los pedidos de pago» (tramo 4): lo que contestan por correo. Acción de su lectura (`pedidos_de_pago.ver`, gerente y administrador); la lectura exige además alcance sobre todas las sucursales. Sin perilla.
  {
    tipo: "pantalla",
    clave: "respuestas-de-pedidos",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "pedidos_de_pago.ver",
    perilla: null,
    href: RUTA_DE_RESPUESTAS_DE_PEDIDOS,
    etiqueta: "compras.pedidos_de_pago.respuestas_titulo",
    departamento: null,
  },
  // exige además alcance sobre todas las sucursales. Nace cerrada: sin la acción no se ofrece. Sin perilla.
  {
    tipo: "pantalla",
    clave: "destinatario-de-pedidos",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "pedidos_de_pago.configurar",
    perilla: null,
    href: RUTA_DEL_DESTINATARIO_DE_PEDIDOS,
    etiqueta: "roles.accion.pedidos_de_pago.configurar",
    departamento: null,
  },
  // «Libro IVA Compras» (Compras PR-LIVA-1): el libro de los meses elegidos y su Excel. Módulo `compras` y la acción `compras.exportar` (gerente y administrador; el operador no la ve), y la pantalla pide además `costos.ver`; nace cerrada: sin la acción no se ofrece.
  {
    tipo: "pantalla",
    clave: "libro-iva-compras",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "compras.exportar",
    perilla: null,
    href: RUTA_DEL_LIBRO_IVA,
    etiqueta: "compras.libro_iva.titulo",
    departamento: null,
  },
  // «Gasto por rubro y sucursal» (Compras GS-4): el gasto de Compras y las salidas de Caja por rubro, sucursal y mes, y su Excel. Módulo `compras` y la acción `gastos.ver` (gerente y administrador; el operador no la ve), y la pantalla pide además `costos.ver`; nace cerrada: sin la acción no se ofrece.
  {
    tipo: "pantalla",
    clave: "gasto-por-rubro",
    area: "compras",
    grupo: "compras",
    modulo: "compras",
    accion: "gastos.ver",
    perilla: null,
    href: RUTA_DEL_GASTO_POR_RUBRO,
    etiqueta: "compras.gasto_por_rubro.titulo",
    departamento: null,
  },
] as const;
