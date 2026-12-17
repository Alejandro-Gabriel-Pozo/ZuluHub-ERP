import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";
import { TEXTOS_DE_ACCIONES_DE_ARMADOS } from "./textos-de-acciones-de-armados";
import { TEXTOS_DE_ACCIONES_DE_ESTADIAS } from "./textos-de-acciones-de-estadias";
import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";
/**
 * Los nombres que ve el gerente para cada acción del catálogo de módulos, en las casillas de la pantalla «Roles» (prefijo `roles.accion.<id de la acción>`). Una acción, un nombre: el id es el de
 * `src/capacidades/modulos/catalogo.ts` y `textos-de-acciones-de-roles.test.ts` falla si el catálogo y este archivo no coinciden (acción sin nombre o nombre sin acción).
 * Fuente: el dueño aprobó la tabla completa el 26/11/2026 (Excel de roles propios, hoja Acciones: «esta aprobado todo el excel y las decisiones»), con la corrección de que las cinco de
 * `transformaciones.*` dicen «orden de producción» y `composiciones.editar` dice «Editar las recetas»; DEC-IDE-002 lo asienta.
 * La clave de las tres acciones «confirmar» dice «validar» porque el catálogo rechaza todo nombre que contenga «firma» (`NOMBRE_DE_SECRETO`, como `compras.*` y `ventas.*`):
 * `claveDelNombreDeLaAccion` (`nombre-de-la-accion.ts`) es el único lugar que lo sabe.
 */
const FUENTE: FuenteDeTexto = { decision: "DEC-IDE-002" };
const FUENTE_DE_GASTOS: FuenteDeTexto = { decision: "DEC-COM-026" };
/** Los nombres de los diez permisos de «Comprobantes de venta cargados» (CVC-2a): DEC-CVC-017 (aceptados por el orquestador, delegación fila 173, con las palabras de la maqueta v14). */
const FUENTE_DE_VENTAS_CARGADAS: FuenteDeTexto = { decision: "DEC-CVC-017" };
const FUENTE_DE_RUBROS_PARA_CAJA: FuenteDeTexto = { decision: "DEC-COM-054" };
/** Los nombres de los diez permisos de Reservas (PR-1: tipos de habitación y habitaciones), con el patrón de mesas e impresoras: DEC-RES-016, aceptada por el orquestador (fila 173). */
const FUENTE_DE_RESERVAS: FuenteDeTexto = { decision: "DEC-RES-016" };
/** Los nombres de los tres permisos de bloqueos de habitación (Reservas): DEC-RES-033, por aceptar por el orquestador (delegación fila 173); las reglas de quién los tiene, DEC-RES-032. */
const FUENTE_DE_BLOQUEOS: FuenteDeTexto = { decision: "DEC-RES-033" };
const FUENTE_DE_TARIFAS: FuenteDeTexto = { decision: "DEC-RES-055" }; // Los cinco permisos de las tarifas (Reservas, T2): DEC-RES-055, PENDIENTE del dueño; las reglas de quién los tiene, en la misma decisión.
/** El permiso de ajustar la imputación de un gasto y su etiqueta: los aprobó el dueño el 04/12/2026 (DEC-COM-035). */
const FUENTE_DE_AJUSTE_DE_GASTOS: FuenteDeTexto = { decision: "DEC-COM-035" };
/** El permiso de ajustar el saldo de un proveedor y su etiqueta (el texto «Ajustar saldo» ya lo aprobó el dueño el 04/12/2026): DEC-COM-075. */
const FUENTE_DE_AJUSTE_DE_SALDO: FuenteDeTexto = { decision: "DEC-COM-075" };
/** Los nombres de las cuatro acciones del pedido de pago a Administración: provisionales, aceptados por el orquestador (fila 173) sobre el inventario de la sesión; DEC-COM-196 pendiente de OK del dueño. */
const FUENTE_DEL_PEDIDO_DE_PAGO: FuenteDeTexto = { decision: "DEC-COM-196" };
/** Un nombre de acción con su uso y su fuente (los mismos para las 188; los de gastos traen la suya). */
const nombre = (porDefecto: string, largoMaximo?: number, fuente: FuenteDeTexto = FUENTE) =>
  nombreDeAccionDeRol(porDefecto, largoMaximo, fuente);

export const TEXTOS_DE_ACCIONES_DE_ROLES = {
  ...TEXTOS_DE_ACCIONES_DE_ESTADIAS,
  ...TEXTOS_DE_ACCIONES_DE_ARMADOS,
  "roles.accion.usuarios.invitar": nombre("Invitar usuarios"),
  "roles.accion.usuarios.reenviar_invitacion": nombre("Reenviar una invitación"),
  "roles.accion.usuarios.apagar": nombre("Dar de baja a un usuario"),
  "roles.accion.usuarios.ver": nombre("Ver los usuarios"),
  "roles.accion.usuarios.asignar_sucursales": nombre("Asignar sucursales a un usuario"),
  "roles.accion.usuarios.revocar_invitacion": nombre("Revocar una invitación"),
  "roles.accion.roles.ver": nombre("Ver los roles"),
  "roles.accion.roles.crear": nombre("Crear roles"),
  "roles.accion.roles.editar": nombre("Editar roles"),
  "roles.accion.roles.archivar": nombre("Archivar roles"),
  "roles.accion.usuarios.asignar_rol": nombre("Asignar un rol a un usuario"),
  "roles.accion.sucursales.ver": nombre("Ver las sucursales"),
  "roles.accion.sucursales.crear": nombre("Crear sucursales"),
  "roles.accion.sucursales.editar": nombre("Editar sucursales"),
  "roles.accion.sucursales.desactivar": nombre("Desactivar sucursales"),
  "roles.accion.sucursales.reactivar": nombre("Reactivar sucursales"),
  "roles.accion.gerencia.proponer_traspaso": nombre("Proponer el traspaso de la gerencia"),
  "roles.accion.gerencia.cancelar_traspaso": nombre("Cancelar el traspaso de la gerencia"),
  "roles.accion.gerencia.ver_traspaso": nombre("Ver el traspaso de la gerencia"),
  "roles.accion.gerencia.aceptar_traspaso": nombre("Aceptar el traspaso de la gerencia"),
  "roles.accion.gerencia.rechazar_traspaso": nombre("Rechazar el traspaso de la gerencia"),
  "roles.accion.modulos.ver": nombre("Ver los módulos de la empresa"),
  "roles.accion.permisos.ver_propios": nombre("Ver los propios permisos"),
  "roles.accion.datos_fiscales.editar": nombre("Editar los datos fiscales"),
  "roles.accion.datos_fiscales.validar": nombre("Confirmar los datos fiscales"),
  "roles.accion.puntos_de_venta.crear": nombre("Crear puntos de venta"),
  "roles.accion.puntos_de_venta.editar": nombre("Editar puntos de venta"),
  "roles.accion.puntos_de_venta.activar": nombre("Activar puntos de venta"),
  "roles.accion.puntos_de_venta.desactivar": nombre("Desactivar puntos de venta"),
  "roles.accion.emisores.validar_regla": nombre("Confirmar la regla del emisor fiscal"),
  "roles.accion.comprobantes.emitir": nombre("Emitir comprobantes"),
  "roles.accion.comprobantes.ver": nombre("Ver los comprobantes"),
  "roles.accion.comprobantes.emitir_manual": nombre("Emitir un comprobante a mano"),
  "roles.accion.notas_de_credito.emitir": nombre("Emitir notas de crédito"),
  "roles.accion.comprobantes.descartar": nombre("Descartar un comprobante pendiente"),
  "roles.accion.comprobantes.reintentar": nombre("Reintentar un comprobante"),
  "roles.accion.series.resincronizar": nombre("Resincronizar la numeración de una serie"),
  "roles.accion.puntos_de_venta.cambiar_ambiente": nombre(
    "Cambiar el ambiente de un punto de venta",
  ),
  "roles.accion.certificados.gestionar": nombre("Gestionar los certificados fiscales"),
  "roles.accion.productos.ver": nombre("Ver los productos"),
  "roles.accion.productos.crear": nombre("Crear productos"),
  "roles.accion.productos.editar": nombre("Editar productos"),
  "roles.accion.productos.reactivar": nombre("Reactivar productos"),
  "roles.accion.productos.cambiar_precio": nombre("Cambiar el precio de un producto"),
  "roles.accion.productos.desactivar": nombre("Desactivar productos"),
  "roles.accion.opciones.editar": nombre("Editar las opciones de un producto"),
  "roles.accion.variantes.editar": nombre("Editar las variantes de un producto"),
  "roles.accion.vidrieras.ver": nombre("Ver las cartas"),
  "roles.accion.vidrieras.marcar_disponibilidad": nombre("Marcar qué hay disponible en la carta"),
  "roles.accion.vidrieras.ocultar_en_empresa": nombre("Ocultar un producto en toda la empresa"),
  "roles.accion.vidrieras.crear": nombre("Crear cartas"),
  "roles.accion.vidrieras.editar": nombre("Editar cartas"),
  "roles.accion.vidrieras.publicar": nombre("Publicar una carta"),
  "roles.accion.vidrieras.retirar": nombre("Retirar una carta"),
  "roles.accion.vidrieras.publicar_en_linea": nombre("Publicar una carta en línea"),
  "roles.accion.vidrieras.renovar_enlace": nombre("Renovar el enlace de la carta en línea"),
  "roles.accion.vidrieras.retirar_de_linea": nombre("Retirar una carta de línea"),
  "roles.accion.vidrieras.administrar_portal": nombre("Administrar el portal de la empresa"),
  "roles.accion.vidrieras.administrar_cuentas_de_imagen": nombre(
    "Administrar las cuentas de imagen",
  ),
  "roles.accion.stock.ver": nombre("Ver el stock"),
  "roles.accion.stock.verificar_saldos": nombre("Verificar los saldos de stock"),
  "roles.accion.costos.ver": nombre("Ver los costos"),
  "roles.accion.stock.registrar_entrada": nombre("Registrar una entrada de stock"),
  "roles.accion.stock.registrar_salida": nombre("Registrar una salida de stock"),
  "roles.accion.stock.transferir": nombre("Transferir stock entre depósitos"),
  "roles.accion.stock.ajustar": nombre("Ajustar el stock"),
  "roles.accion.stock.anular": nombre("Anular un movimiento de stock"),
  "roles.accion.depositos.crear": nombre("Crear depósitos"),
  "roles.accion.depositos.editar": nombre("Editar depósitos"),
  "roles.accion.depositos.reactivar": nombre("Reactivar depósitos"),
  "roles.accion.depositos.desactivar": nombre("Desactivar depósitos"),
  "roles.accion.articulos.controlar": nombre("Controlar el stock de un artículo"),
  "roles.accion.articulos.dejar_de_controlar": nombre("Dejar de controlar el stock de un artículo"),
  "roles.accion.composiciones.editar": nombre("Editar las recetas"),
  "roles.accion.conteos.abrir": nombre("Abrir un conteo de stock"),
  "roles.accion.conteos.registrar": nombre("Registrar lo contado"),
  "roles.accion.conteos.aplicar": nombre("Aplicar un conteo al stock"),
  "roles.accion.conteos.cancelar": nombre("Cancelar un conteo"),
  "roles.accion.lotes.ver": nombre("Ver los lotes"),
  "roles.accion.lotes.controlar": nombre("Controlar lotes de un artículo"),
  "roles.accion.lotes.dejar_de_controlar": nombre("Dejar de controlar lotes de un artículo"),
  "roles.accion.lotes.cambiar_calidad": nombre("Cambiar la calidad de un lote"),
  "roles.accion.lotes.corregir": nombre("Corregir un lote"),
  "roles.accion.lotes.reasignar": nombre("Reasignar un lote"),
  "roles.accion.cajas.ver": nombre("Ver las cajas"),
  "roles.accion.cajas.crear": nombre("Crear cajas"),
  "roles.accion.cajas.editar": nombre("Editar cajas"),
  "roles.accion.cajas.reactivar": nombre("Reactivar cajas"),
  "roles.accion.cajas.desactivar": nombre("Desactivar cajas"),
  "roles.accion.medios_de_pago.crear": nombre("Crear medios de pago"),
  "roles.accion.medios_de_pago.editar": nombre("Editar medios de pago"),
  "roles.accion.medios_de_pago.reactivar": nombre("Reactivar medios de pago"),
  "roles.accion.medios_de_pago.desactivar": nombre("Desactivar medios de pago"),
  "roles.accion.cuentas_de_cobro.crear": nombre("Crear cuentas de cobro"),
  "roles.accion.cuentas_de_cobro.editar": nombre("Editar cuentas de cobro"),
  "roles.accion.cuentas_de_cobro.reactivar": nombre("Reactivar cuentas de cobro"),
  "roles.accion.cuentas_de_cobro.desactivar": nombre("Desactivar cuentas de cobro"),
  "roles.accion.sesiones_caja.abrir": nombre("Abrir la caja"),
  "roles.accion.sesiones_caja.iniciar_cierre": nombre("Iniciar el cierre de la caja"),
  "roles.accion.sesiones_caja.cancelar_cierre": nombre("Cancelar el cierre de la caja"),
  "roles.accion.sesiones_caja.cerrar": nombre("Cerrar la caja"),
  "roles.accion.movimientos_caja.registrar_manual": nombre(
    "Registrar un movimiento de caja a mano",
  ),
  "roles.accion.movimientos_caja.ajustar": nombre("Ajustar un movimiento de caja"),
  "roles.accion.movimientos_caja.anular": nombre("Anular un movimiento de caja propio"),
  "roles.accion.movimientos_caja.anular_de_otros": nombre(
    "Anular un movimiento de caja de otra persona",
  ),
  "roles.accion.cobros.corregir_medio": nombre("Corregir el medio de pago de un cobro"),
  "roles.accion.declaraciones_de_total.registrar": nombre("Declarar el total contado en la caja"),
  // SUPUESTO (propuesto por el orquestador el 26/11/2026; el dueño lo aprueba en una ronda corta junto con `devoluciones.registrar`): hasta entonces es la redacción propuesta, no una aprobada (DEC-IDE-004).
  "roles.accion.salidas_de_dinero.registrar": nombre(
    "Registrar salidas de dinero por otros medios (transferencia, tarjeta, QR u otro)",
    120,
  ),
  // «Devolver dinero de un cobro»: nombre aprobado con la maqueta de la devolución con medio (DT-26, dueño 26/11/2026; DEC-VEN-004); «Devolver sin nota de crédito»: C2, DEC-VEN-112 (17/12/2026).
  "roles.accion.devoluciones.registrar": nombre("Devolver dinero de un cobro"),
  "roles.accion.devoluciones.registrar_sin_nota_de_credito": nombre("Devolver sin nota de crédito"),
  // Nombre aprobado por el dueño el 08/12/2026 (DEC-CAJ-118).
  "roles.accion.ingresos_de_dinero.registrar": nombre("Registrar ingresos de dinero a la caja"),
  "roles.accion.jornadas.ver": nombre("Ver las jornadas"),
  "roles.accion.jornadas.iniciar_auditoria": nombre("Iniciar la auditoría del día"),
  "roles.accion.jornadas.cancelar_auditoria": nombre("Cancelar la auditoría del día"),
  "roles.accion.jornadas.cerrar": nombre("Cerrar el día"),
  "roles.accion.ventas.ver": nombre("Ver las ventas"),
  // El servicio de la sucursal (dueño 30/11/2026; DEC-VEN-009): textos propuestos, hasta que el dueño los apruebe.
  "roles.accion.servicio.ver": nombre("Ver los servicios"),
  "roles.accion.servicio.abrir": nombre("Abrir el servicio"),
  "roles.accion.servicio.cerrar": nombre("Cerrar el servicio"),
  "roles.accion.cuentas.abrir": nombre("Abrir una cuenta"),
  "roles.accion.cuentas.agregar_linea": nombre("Agregar renglones a una cuenta"),
  "roles.accion.cuentas.cerrar": nombre("Cerrar una cuenta"),
  "roles.accion.cuentas.anular_linea": nombre("Anular un renglón de una cuenta"),
  "roles.accion.cuentas.anular": nombre("Anular una cuenta"),
  "roles.accion.tickets.cobrar": nombre("Cobrar un ticket"),
  "roles.accion.tickets.corregir": nombre("Corregir un ticket"),
  "roles.accion.comandas.ver": nombre("Ver las comandas"),
  "roles.accion.comandas.enviar": nombre("Enviar una comanda a cocina"),
  "roles.accion.impresiones.imprimir": nombre("Imprimir comandas y tickets"),
  "roles.accion.impresiones.reimprimir": nombre("Reimprimir comandas y tickets"),
  "roles.accion.impresoras.ver": nombre("Ver las impresoras"),
  "roles.accion.impresoras.crear": nombre("Crear impresoras"),
  "roles.accion.impresoras.editar": nombre("Editar impresoras"),
  "roles.accion.impresoras.desactivar": nombre("Desactivar impresoras"),
  "roles.accion.mesas.ver": nombre("Ver las mesas"),
  "roles.accion.mesas.crear": nombre("Crear mesas"),
  "roles.accion.mesas.editar": nombre("Editar mesas"),
  "roles.accion.mesas.reactivar": nombre("Reactivar mesas"),
  "roles.accion.mesas.desactivar": nombre("Desactivar mesas"),
  "roles.accion.salon.cambiar_mesa": nombre("Cambiar una cuenta de mesa"),
  "roles.accion.salon.unir": nombre("Unir mesas"),
  "roles.accion.salon.dividir": nombre("Dividir una cuenta"),
  "roles.accion.partes.ver": nombre("Ver clientes y proveedores"),
  "roles.accion.partes.crear": nombre("Crear clientes y proveedores"),
  "roles.accion.partes.editar": nombre("Editar clientes y proveedores"),
  "roles.accion.partes.cambiar_roles": nombre("Cambiar si es cliente, proveedor o ambos"),
  "roles.accion.partes.vincular_contacto": nombre("Vincular un contacto"),
  "roles.accion.partes.desvincular_contacto": nombre("Desvincular un contacto"),
  "roles.accion.partes.desactivar": nombre("Desactivar clientes y proveedores"),
  "roles.accion.partes.anonimizar": nombre("Anonimizar los datos de un cliente o proveedor"),
  "roles.accion.partes.reactivar": nombre("Reactivar clientes y proveedores"),
  "roles.accion.proveedores.editar_ficha": nombre("Editar la ficha de compras de un proveedor"),
  "roles.accion.proveedores.pedir_ficha": nombre("Pedir la ficha de compras a un proveedor"),
  "roles.accion.recepciones.ver": nombre("Ver las recepciones de mercadería"),
  "roles.accion.recepciones.registrar": nombre("Registrar una recepción de mercadería"),
  "roles.accion.recepciones.anular": nombre("Anular una recepción"),
  "roles.accion.recepciones.validar": nombre("Confirmar una recepción"),
  "roles.accion.conciliaciones.ver": nombre("Ver las conciliaciones de compras"),
  "roles.accion.conciliaciones.conciliar": nombre("Conciliar una compra"),
  "roles.accion.conciliaciones.anular": nombre("Anular una conciliación"),
  "roles.accion.comprobantes_de_proveedor.ver": nombre("Ver las facturas de proveedores"),
  "roles.accion.comprobantes_de_proveedor.registrar": nombre("Registrar una factura de proveedor"),
  "roles.accion.comprobantes_de_proveedor.pagar": nombre("Pagar una factura de proveedor"),
  "roles.accion.comprobantes_de_proveedor.anular": nombre("Anular una factura de proveedor"),
  "roles.accion.comprobantes_de_proveedor.anular_pago": nombre(
    "Anular el pago de una factura de proveedor",
  ),
  "roles.accion.comprobantes_de_proveedor.reemplazar": nombre(
    "Reemplazar una factura de proveedor",
  ),
  "roles.accion.ordenes_de_compra.ver": nombre("Ver las órdenes de compra"),
  "roles.accion.ordenes_de_compra.crear": nombre("Crear órdenes de compra"),
  "roles.accion.ordenes_de_compra.pedir": nombre("Enviar una orden de compra al proveedor"),
  "roles.accion.ordenes_de_compra.cerrar": nombre("Cerrar una orden de compra"),
  "roles.accion.ordenes_de_compra.anular": nombre("Anular una orden de compra"),
  "roles.accion.devoluciones_a_proveedor.ver": nombre("Ver las devoluciones a proveedores"),
  "roles.accion.devoluciones_a_proveedor.registrar": nombre(
    "Registrar una devolución a un proveedor",
  ),
  "roles.accion.devoluciones_a_proveedor.anular": nombre("Anular una devolución a un proveedor"),
  "roles.accion.notas_de_credito_de_proveedor.ver": nombre(
    "Ver las notas de crédito de proveedores",
  ),
  "roles.accion.notas_de_debito_de_proveedor.ver": nombre("Ver las notas de débito de proveedores"),
  "roles.accion.notas_de_credito_de_proveedor.registrar": nombre(
    "Registrar una nota de crédito de proveedor",
  ),
  "roles.accion.notas_de_debito_de_proveedor.registrar": nombre(
    "Registrar una nota de débito de proveedor",
  ),
  "roles.accion.notas_de_credito_de_proveedor.anular": nombre(
    "Anular una nota de crédito de proveedor",
  ),
  "roles.accion.notas_de_debito_de_proveedor.anular": nombre(
    "Anular una nota de débito de proveedor",
  ),
  "roles.accion.diferencias_de_compra.ver": nombre("Ver las diferencias de compra"),
  "roles.accion.diferencias_de_compra.resolver": nombre("Resolver una diferencia de compra"),
  "roles.accion.compras.configurar": nombre("Configurar las compras"),
  // DIF-1 (permiso nuevo del dueño, 06/12/2026; texto aceptado por el orquestador, delegación del 15/11, fila 173): mismo patrón que las vecinas.
  "roles.accion.compras.configurar_tolerancias": nombre(
    "Configurar las tolerancias de las diferencias de compra",
  ),
  "roles.accion.compras.corregir": nombre("Corregir una compra ya registrada"),
  "roles.accion.compras.exportar": nombre("Exportar las compras a Excel"),
  // Comprobantes de venta cargados (CVC-2a): nombres con las palabras de la maqueta v14 (DEC-CVC-012) y de DEC-CVC-013, aceptados por el orquestador por delegación (fila 173).
  "roles.accion.ventas_cargadas.ver": nombre(
    "Ver los comprobantes de venta cargados",
    undefined,
    FUENTE_DE_VENTAS_CARGADAS,
  ),
  "roles.accion.ventas_cargadas.cargar": nombre(
    "Cargar comprobantes de venta",
    undefined,
    FUENTE_DE_VENTAS_CARGADAS,
  ),
  "roles.accion.ventas_cargadas.completar": nombre(
    "Completar los comprobantes pendientes",
    undefined,
    FUENTE_DE_VENTAS_CARGADAS,
  ),
  "roles.accion.ventas_cargadas.vincular_cobros": nombre(
    "Vincular cobros a los comprobantes",
    undefined,
    FUENTE_DE_VENTAS_CARGADAS,
  ),
  "roles.accion.ventas_cargadas.corregir": nombre(
    "Corregir los comprobantes cargados",
    undefined,
    FUENTE_DE_VENTAS_CARGADAS,
  ),
  "roles.accion.ventas_cargadas.anular": nombre(
    "Anular los comprobantes cargados",
    undefined,
    FUENTE_DE_VENTAS_CARGADAS,
  ),
  "roles.accion.ventas_cargadas.importar": nombre(
    "Importar comprobantes",
    undefined,
    FUENTE_DE_VENTAS_CARGADAS,
  ),
  "roles.accion.ventas_cargadas.exportar": nombre(
    "Exportar los comprobantes cargados a Excel",
    undefined,
    FUENTE_DE_VENTAS_CARGADAS,
  ),
  "roles.accion.ventas_cargadas.administrar_conceptos": nombre(
    "Administrar los conceptos",
    undefined,
    FUENTE_DE_VENTAS_CARGADAS,
  ),
  "roles.accion.ventas_cargadas.administrar_puntos_de_venta": nombre(
    "Administrar los puntos de venta externos",
    undefined,
    FUENTE_DE_VENTAS_CARGADAS,
  ),
  // Reservas (PR-1): tipos de habitación y habitaciones, con el patrón de los nombres de mesas e impresoras (DEC-RES-016).
  "roles.accion.tipos_de_habitacion.ver": nombre(
    "Ver los tipos de habitación",
    undefined,
    FUENTE_DE_RESERVAS,
  ),
  "roles.accion.tipos_de_habitacion.crear": nombre(
    "Crear tipos de habitación",
    undefined,
    FUENTE_DE_RESERVAS,
  ),
  "roles.accion.tipos_de_habitacion.editar": nombre(
    "Editar tipos de habitación",
    undefined,
    FUENTE_DE_RESERVAS,
  ),
  "roles.accion.tipos_de_habitacion.desactivar": nombre(
    "Desactivar tipos de habitación",
    undefined,
    FUENTE_DE_RESERVAS,
  ),
  "roles.accion.tipos_de_habitacion.reactivar": nombre(
    "Reactivar tipos de habitación",
    undefined,
    FUENTE_DE_RESERVAS,
  ),
  "roles.accion.habitaciones.ver": nombre("Ver las habitaciones", undefined, FUENTE_DE_RESERVAS),
  "roles.accion.habitaciones.crear": nombre("Crear habitaciones", undefined, FUENTE_DE_RESERVAS),
  "roles.accion.habitaciones.editar": nombre("Editar habitaciones", undefined, FUENTE_DE_RESERVAS),
  "roles.accion.habitaciones.dar_de_baja": nombre(
    "Dar de baja habitaciones",
    undefined,
    FUENTE_DE_RESERVAS,
  ),
  "roles.accion.habitaciones.reactivar": nombre(
    "Reactivar habitaciones",
    undefined,
    FUENTE_DE_RESERVAS,
  ),
  "roles.accion.bloqueos.ver": nombre("Ver los bloqueos", undefined, FUENTE_DE_BLOQUEOS),
  "roles.accion.bloqueos.crear": nombre("Bloquear habitaciones", undefined, FUENTE_DE_BLOQUEOS),
  "roles.accion.bloqueos.levantar": nombre("Levantar bloqueos", undefined, FUENTE_DE_BLOQUEOS),
  "roles.accion.tarifas.ver": nombre("Ver las tarifas", undefined, FUENTE_DE_TARIFAS),
  "roles.accion.tarifas.crear": nombre("Crear tarifas", undefined, FUENTE_DE_TARIFAS),
  "roles.accion.tarifas.editar": nombre("Editar tarifas", undefined, FUENTE_DE_TARIFAS),
  "roles.accion.tarifas.pausar": nombre("Pausar tarifas", undefined, FUENTE_DE_TARIFAS),
  "roles.accion.tarifas.reactivar": nombre("Reactivar tarifas", undefined, FUENTE_DE_TARIFAS),
  // Rubros de gasto (GS-1): etiqueta ACEPTADA por el orquestador (delegación del 15/11/2026, fila 173; es el nombre del permiso que el dueño aprobó el 03/12/2026).
  "roles.accion.rubros_de_gasto.administrar": nombre(
    "Administrar los rubros de gasto",
    undefined,
    FUENTE_DE_GASTOS,
  ),
  // Ver los rubros de gasto (GS-CAJA): etiqueta ACEPTADA por el orquestador por delegación (fila 173; DEC-COM-054): es el nombre del permiso que el dueño aprobó el 04/12/2026 (DEC-COM-052).
  "roles.accion.rubros_de_gasto.ver": nombre(
    "Ver los rubros de gasto",
    undefined,
    FUENTE_DE_RUBROS_PARA_CAJA,
  ),
  // Gastos (GS-2): etiquetas ACEPTADAS por el orquestador (mensaje del 03/12/2026: «Ver los gastos», «Registrar un gasto», «Anular un gasto»; son los nombres de los permisos que el dueño aprobó ese día).
  "roles.accion.gastos.ver": nombre("Ver los gastos", undefined, FUENTE_DE_GASTOS),
  "roles.accion.gastos.registrar": nombre("Registrar un gasto", undefined, FUENTE_DE_GASTOS),
  "roles.accion.gastos.anular": nombre("Anular un gasto", undefined, FUENTE_DE_GASTOS),
  "roles.accion.gastos.ajustar_imputacion": nombre(
    "Ajustar la imputación de un gasto",
    undefined,
    FUENTE_DE_AJUSTE_DE_GASTOS,
  ),
  "roles.accion.cuenta_de_proveedor.ajustar": nombre(
    "Ajustar saldo",
    undefined,
    FUENTE_DE_AJUSTE_DE_SALDO,
  ),
  "roles.accion.pedidos_de_pago.enviar": nombre(
    "Pedir el pago de facturas a Administración",
    undefined,
    FUENTE_DEL_PEDIDO_DE_PAGO,
  ),
  "roles.accion.pedidos_de_pago.ver": nombre(
    "Ver los pedidos de pago",
    undefined,
    FUENTE_DEL_PEDIDO_DE_PAGO,
  ),
  "roles.accion.pedidos_de_pago.anular": nombre(
    "Anular un pedido de pago",
    undefined,
    FUENTE_DEL_PEDIDO_DE_PAGO,
  ),
  "roles.accion.pedidos_de_pago.configurar": nombre(
    "Elegir a quién se piden los pagos",
    undefined,
    FUENTE_DEL_PEDIDO_DE_PAGO,
  ),
  "roles.accion.cuenta_corriente.ver": nombre("Ver las cuentas corrientes"),
  "roles.accion.cuenta_corriente.administrar": nombre("Administrar las cuentas corrientes"),
  "roles.accion.cuenta_corriente.cargar_a_cuenta": nombre(
    "Cargar una venta a la cuenta corriente de un cliente",
  ),
  "roles.accion.cuenta_corriente.aprobar_exceso": nombre(
    "Aprobar que un cliente pase su límite de cuenta corriente",
  ),
  "roles.accion.cuenta_corriente.consultar_al_vender": nombre(
    "Consultar la cuenta corriente al vender",
  ),
  // T1b: SUPUESTO hasta que el orquestador apruebe el inventario de textos (DEC-CCL-014).
  "roles.accion.cuenta_corriente.cobrar_a_cuenta": nombre("Cobrar a cuenta a un cliente"),
  "roles.accion.cuenta_corriente.aplicar_saldo_a_favor": nombre(
    "Aplicar el saldo a favor de un cliente",
  ),
  "roles.accion.cuenta_corriente.anular_cobranza_a_cuenta": nombre("Anular una cobranza a cuenta"),
  "roles.accion.transformaciones.ver": nombre("Ver las órdenes de producción"),
  "roles.accion.transformaciones.abrir": nombre("Abrir una orden de producción"),
  "roles.accion.transformaciones.cerrar": nombre("Cerrar una orden de producción"),
  "roles.accion.transformaciones.cancelar": nombre("Cancelar una orden de producción"),
  "roles.accion.transformaciones.anular": nombre("Anular una orden de producción"),
} as const;
