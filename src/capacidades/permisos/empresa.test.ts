import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { estadoDeModulos } from "../modulos/activos";
import { CATALOGO_DE_MODULOS, type ClaveModulo } from "../modulos/catalogo";
import {
  PERMISOS_DE_EMPRESA,
  REGLAS_DE_EMPRESA,
  tablaDePermisos,
  type ReglasDeEmpresa,
} from "./empresa";
import { evaluarGuard } from "./guard";
import { ROLES_DE_EMPRESA, type RolDeEmpresa } from "./roles";

/**
 * P2 y P4: la matriz REAL como tabla legible. Si alguien cambia un permiso, esta prueba falla y el
 * dueño lee la diferencia: es la única copia "a la vista" de quién puede qué.
 */

/** Las acciones que puede cada rol, escritas a mano desde la tabla de §B.4 de la especificación de H6. */
const DEL_OPERADOR_DE_EMPRESA = [
  "comprobantes.descartar",
  "comprobantes.emitir",
  "comprobantes.emitir_manual",
  "comprobantes.reintentar",
  "comprobantes.ver",
  "gerencia.aceptar_traspaso",
  "gerencia.rechazar_traspaso",
  "gerencia.ver_traspaso",
  "notas_de_credito.emitir",
  "permisos.ver_propios",
] as const;

/**
 * Facturación (H7 facturación §C, F5): resincronizar una serie (QF1) y cambiar el ambiente de un punto de venta
 * (QF2) son solo del gerente (DECIDIDO, dueño 2026-10-13).
 */
const SOLO_DEL_GERENTE_DE_FACTURACION = [
  "certificados.gestionar",
  "puntos_de_venta.cambiar_ambiente",
  "series.resincronizar",
] as const;

/**
 * Catálogo, carta y stock (catalogo-y-stock §C, opciones A de F6, F7 e I.4): el operador mira, marca
 * «agotado», registra entradas y salidas, transfiere y cuenta, en sus sucursales.
 */
const DEL_OPERADOR_DE_CATALOGO_Y_STOCK = [
  "conteos.registrar",
  "productos.ver",
  "stock.registrar_entrada",
  "stock.registrar_salida",
  "stock.transferir",
  "stock.ver",
  "vidrieras.marcar_disponibilidad",
  "vidrieras.ver",
] as const;

/** Lo que el administrador puede de más que el operador en catálogo, carta y stock (27 acciones). */
const SOLO_DEL_ADMINISTRADOR_DE_CATALOGO_Y_STOCK = [
  "articulos.controlar",
  "articulos.dejar_de_controlar",
  "composiciones.editar",
  "conteos.abrir",
  "conteos.aplicar",
  "conteos.cancelar",
  "costos.ver",
  "stock.exportar",
  "depositos.crear",
  "depositos.desactivar",
  "depositos.editar",
  "depositos.reactivar",
  "opciones.editar",
  "productos.cambiar_precio",
  "productos.crear",
  "productos.desactivar",
  "productos.editar",
  "productos.reactivar",
  "stock.ajustar",
  "stock.anular",
  // DEC-STK-027 (dueño, 17/12/2026: «Encargado lo crea el gerente»; el gerente puede dar la acción a un rol propio): quién ve los avisos de insumos sin artículo ni receta.
  "stock.ver_cobertura_de_consumo",
  "vidrieras.administrar_cuentas_de_imagen",
  "vidrieras.administrar_portal",
  "vidrieras.crear",
  "vidrieras.editar",
  "vidrieras.ocultar_en_empresa",
  "vidrieras.publicar",
  "vidrieras.publicar_en_linea",
  "vidrieras.renovar_enlace",
  "vidrieras.retirar",
  "vidrieras.retirar_de_linea",
] as const;

/**
 * La acción que queda de CE0 (catalogo-carta-niveles-y-elecciones §7.2): gerente y administrador. Las 6 de grupos de
 * precio y `opciones.asignar` se retiraron en E0-T1 (decisiones 138 y 133; «copiar de otro producto» es `opciones.editar`) y
 * `conjuntos.editar_contenido` se quitó el 23/11/2026 por no tener caso de uso (tercera pata, decisión del dueño del 21/11).
 */
const DE_LA_ESCALERA_DE_ELECCIONES = ["variantes.editar"] as const;

/**
 * Caja, cierre y ventas (E0-T1, e0-cimientos-especificacion §3.1): los tres módulos pasaron a `disponible` (caja y ventas el 15/11/2026, DEC-0463); esta tabla fija quién puede cada acción.
 */
const SOLO_DEL_GERENTE_DE_CAJA = [
  "caja.configurar",
  "ventas.configurar",
  "cajas.crear",
  "cajas.desactivar",
  "cajas.reactivar",
  // C2 (DEC-VEN-112, dueño 17/12/2026): devolver dinero sin la nota de crédito del ticket facturado.
  "devoluciones.registrar_sin_nota_de_credito",
] as const;

/** Caja que pueden el gerente y el administrador pero no el operador (decisiones 123 y 124). */
const DEL_ADMINISTRADOR_DE_CAJA = [
  "cajas.exportar",
  "cuentas.anular_mostrada",
  "informe_de_anulaciones.ver",
  "informe_de_cortesias.ver",
  "caja_fuerte.administrar",
  "caja_fuerte.traspasar",
  "caja_fuerte.ver",
  "cajas.editar",
  "cuentas_de_cobro.crear",
  "cuentas_de_cobro.desactivar",
  "cuentas_de_cobro.editar",
  "cuentas_de_cobro.reactivar",
  "medios_de_pago.crear",
  "medios_de_pago.desactivar",
  "medios_de_pago.editar",
  "medios_de_pago.reactivar",
  "movimientos_caja.ajustar",
  "salidas_de_dinero.registrar",
  "devoluciones.registrar",
  "movimientos_caja.anular_de_otros",
  "sesiones_caja.cerrar_de_otros",
  "sesiones_caja.cancelar_cierre_de_otros",
  "cobros.corregir_medio_de_otros",
] as const;

/** Los tres roles: caja del turno (decisiones 123, 145 y 161), cierre del día y ventas (decisiones 155 y 161). */
const DEL_OPERADOR_DE_CAJA_CIERRE_Y_VENTAS = [
  "cajas.ver",
  "cobros.corregir_medio",
  "cortesias.dar",
  "cuentas.abrir",
  "cuentas.agregar_linea",
  "cuentas.anular",
  "cuentas.anular_linea",
  "cuentas.cerrar",
  "declaraciones_de_total.registrar",
  "ingresos_de_dinero.registrar",
  "jornadas.cancelar_auditoria",
  "jornadas.cerrar",
  "jornadas.iniciar_auditoria",
  "jornadas.ver",
  "movimientos_caja.anular",
  "movimientos_caja.registrar_manual",
  "servicio.abrir",
  "servicio.cerrar",
  "servicio.ver",
  "sesiones_caja.abrir",
  "sesiones_caja.cancelar_cierre",
  "sesiones_caja.cerrar",
  "sesiones_caja.iniciar_cierre",
  "tickets.cobrar",
  "tickets.corregir",
  "ventas.ver",
] as const;

/**
 * Clientes y compras (E9-T1; F1 del directorio y P-3 de compras, decidida por el padre el 10/11/2026): el operador busca, da de
 * alta y edita partes, pide puntos de venta o comprobantes y carga la compra y la factura. Los dos módulos están `en_desarrollo`.
 */
/** CVC-2a (DEC-CVC-018, supuesto conservador de la tabla del brief §6): lo que el operador puede de «Comprobantes de venta cargados»: mirar, cargar, completar y vincular cobros. */
const DEL_OPERADOR_DE_VENTAS_CARGADAS = [
  "ventas_cargadas.cargar",
  "ventas_cargadas.completar",
  "ventas_cargadas.ver",
  "ventas_cargadas.vincular_cobros",
] as const;

/** Lo que de «Comprobantes de venta cargados» pueden el gerente y el administrador y no el operador: corregir, anular, importar, exportar y administrar conceptos y puntos de venta. */
const DEL_ADMINISTRADOR_DE_VENTAS_CARGADAS = [
  "ventas_cargadas.administrar_conceptos",
  "ventas_cargadas.administrar_puntos_de_venta",
  "ventas_cargadas.anular",
  "ventas_cargadas.corregir",
  "ventas_cargadas.exportar",
  "ventas_cargadas.importar",
] as const;

/** PR-1 de Reservas (SUPUESTO DEC-RES-014): el operador solo mira los tipos de habitación y las habitaciones. */
const DEL_OPERADOR_DE_RESERVAS = [
  "armados.ver",
  "bloqueos.crear",
  "bloqueos.ver",
  "camas.ver",
  "estadias.cancelar",
  "estadias.crear",
  "estadias.editar",
  "estadias.liquidar",
  "consumos.anular",
  "estadias.cargar_consumo",
  "estadias.cambiar_importe_al_cargar",
  "reservas.registrar_cobro",
  "estadias.marcar_no_show",
  "estadias.pactar_precio",
  "estadias.registrar_entrada",
  "estadias.registrar_salida",
  "estadias.reprogramar",
  "estadias.ver",
  "consultas.ver",
  "consultas.atender",
  "folios.abrir",
  "folios.ver",
  "habitaciones.ver",
  "tarifas.ver",
  "tipos_de_habitacion.ver",
] as const;

/** Lo que de Reservas pueden el gerente y el administrador y no el operador: dar de alta, editar, desactivar y reactivar tipos y habitaciones. */
const DEL_ADMINISTRADOR_DE_RESERVAS = [
  "estadias.ajustar_precio",
  "estadias.cambiar_destino_de_sena",
  "estadias.configurar_cancelacion",
  "estadias.deshacer",
  "estadias.dar_cortesia",
  "estadias.habilitar_consumos",
  "tarifas.crear",
  "tarifas.editar",
  "tarifas.pausar",
  "tarifas.reactivar",
  "armados.crear",
  "armados.editar",
  "armados.desactivar",
  "armados.reactivar",
  "camas.crear",
  "camas.editar",
  "camas.desactivar",
  "camas.reactivar",
  "bloqueos.levantar",
  "tipos_de_empresa.editar",
  "habitaciones.crear",
  "habitaciones.dar_de_baja",
  "habitaciones.editar",
  "habitaciones.reactivar",
  "tipos_de_habitacion.crear",
  "tipos_de_habitacion.desactivar",
  "tipos_de_habitacion.editar",
  "tipos_de_habitacion.reactivar",
] as const;

const DEL_OPERADOR_DE_CLIENTES_Y_COMPRAS = [
  "comprobantes_de_proveedor.registrar",
  "comprobantes_de_proveedor.ver",
  "devoluciones_a_proveedor.ver",
  "notas_de_credito_de_proveedor.ver",
  "notas_de_debito_de_proveedor.ver",
  "ordenes_de_compra.ver",
  "partes.cambiar_roles",
  "partes.crear",
  "partes.desvincular_contacto",
  "partes.editar",
  "partes.ver",
  "partes.vincular_contacto",
  "proveedores.pedir_ficha",
  "recepciones.registrar",
  "recepciones.ver",
  // GS-CAJA (dueño, 04/12/2026, opción A): el operador VE los rubros activos para elegir el de una salida de dinero; crear y desactivar rubros no.
  "rubros_de_gasto.ver",
] as const;

/** Lo que de clientes y compras pueden el gerente y el administrador pero no el operador: desactivar y reactivar, aprobar la ficha, pagar, anular y corregir. */
const DEL_ADMINISTRADOR_DE_CLIENTES_Y_COMPRAS = [
  "comprobantes_de_proveedor.anular_pago",
  "comprobantes_de_proveedor.reemplazar",
  "comprobantes_de_proveedor.pagar",
  "compras.configurar_tolerancias",
  "compras.corregir",
  "compras.exportar",
  "rubros_de_gasto.administrar",
  "gastos.ver",
  "gastos.registrar",
  "gastos.anular",
  "gastos.ajustar_imputacion",
  "cuenta_de_proveedor.ajustar",
  "pedidos_de_pago.enviar",
  "pedidos_de_pago.ver",
  "pedidos_de_pago.anular",
  "pedidos_de_pago.configurar",
  "cuentas_bancarias.gestionar",
  "partes.desactivar",
  "partes.reactivar",
  "proveedores.editar_ficha",
  "recepciones.anular",
  "recepciones.confirmar",
  "comprobantes_de_proveedor.anular",
  "conciliaciones.conciliar",
  "conciliaciones.anular",
  "conciliaciones.ver",
  "ordenes_de_compra.crear",
  "ordenes_de_compra.pedir",
  "ordenes_de_compra.cerrar",
  "ordenes_de_compra.anular",
  "devoluciones_a_proveedor.registrar",
  "devoluciones_a_proveedor.anular",
  "notas_de_credito_de_proveedor.registrar",
  "notas_de_debito_de_proveedor.registrar",
  "notas_de_credito_de_proveedor.anular",
  "notas_de_debito_de_proveedor.anular",
  "diferencias_de_compra.ver",
  "diferencias_de_compra.resolver",
] as const;

/** El nivel de operación de las compras es solo del gerente. */
const SOLO_DEL_GERENTE_DE_COMPRAS = ["compras.configurar"] as const;
/** Anonimizar una parte (derecho de supresión del titular): solo el gerente (clientes.md §C, decidido; dueño, 25/11/2026). */
const SOLO_DEL_GERENTE_DE_CLIENTES = ["partes.anonimizar"] as const;
/** Deshacer una seña aplicada (DEC-CCL-070): de fábrica solo el gerente, delegable. */
const SOLO_DEL_GERENTE_DE_CUENTA_CORRIENTE = ["cuenta_corriente.deshacer_sena_aplicada"] as const;

/** E6-T7 (P-2): lotes y calidad. Mirar lo ven los tres roles; el resto, gerente y administrador. */
const DEL_OPERADOR_DE_LOTES = ["lotes.ver"] as const;
const SOLO_DEL_ADMINISTRADOR_DE_LOTES = [
  "lotes.controlar",
  "lotes.dejar_de_controlar",
  "lotes.cambiar_calidad",
  "lotes.corregir",
  "lotes.reasignar",
] as const;

/** E6-T8 (DEC-0101, DEC-0430): producción. Ver y abrir una orden, los tres roles; cerrar, cancelar y anular, gerente y administrador. */
const DEL_OPERADOR_DE_PRODUCCION = ["transformaciones.ver", "transformaciones.abrir"] as const;
const SOLO_DEL_ADMINISTRADOR_DE_PRODUCCION = [
  "transformaciones.cerrar",
  "transformaciones.cancelar",
  "transformaciones.anular",
] as const;

/** CC-1 (brief PR-CC-1 §4): cuenta corriente de clientes. Ver la ficha y administrarla: gerente y administrador (el operador no). CC-2: aprobar un exceso del límite, también de ellos. */
const DEL_ADMINISTRADOR_DE_CUENTA_CORRIENTE = [
  "cuenta_corriente.ver",
  "cuenta_corriente.administrar",
  "cuenta_corriente.aprobar_exceso",
  // T1b (CC-013 del dueño): deshacer la aplicación de un saldo a favor y anular una cobranza a cuenta.
  "cuenta_corriente.deshacer_saldo_a_favor",
  "cuenta_corriente.anular_cobranza_a_cuenta",
  // C (dueño, 18/12/2026): compensar las dos cuentas de una parte.
  "cuenta_corriente.compensar",
  "cuenta_corriente.cargar_saldo_inicial",
] as const;

/** CC-2 (brief PR-CC-2 §1.6, DEC-CCL-001): cerrar una cuenta a nombre de un cliente lo hacen los tres roles (los que hoy cierran cuentas). */
const DEL_OPERADOR_DE_CUENTA_CORRIENTE = [
  "cuenta_corriente.cargar_a_cuenta",
  "cuenta_corriente.consultar_al_vender",
  // T1b (CC-013 del dueño): cobrar a cuenta lo hace también quien está en la caja.
  "cuenta_corriente.cobrar_a_cuenta",
  // A-119 (dueño, 29/12/2026): recepción aplica el saldo a favor.
  "cuenta_corriente.aplicar_saldo_a_favor",
] as const;

/** E7 (spec §3.13, PP-2): los tres roles unen, dividen, cambian de mesa, envían a cocina e imprimen; el operador también mira mesas e impresoras. */
const DEL_OPERADOR_DE_SALON_Y_COMANDAS = [
  "comandas.enviar",
  "comandas.ver",
  "impresiones.imprimir",
  "impresiones.reimprimir",
  "impresoras.ver",
  "mesas.ver",
  "salon.cambiar_mesa",
  "salon.dividir",
  "salon.reservar_mesa",
  "salon.cancelar_reserva_de_mesa",
  "salon.unir",
] as const;

/** E7: armar el plano de mesas y las impresoras es del gerente y el administrador. */
const DEL_ADMINISTRADOR_DE_SALON_Y_COMANDAS = [
  "salon.cerrar_sin_consumo",
  "salon.configurar_reservas_de_mesa",
  "impresoras.crear",
  "impresoras.desactivar",
  "impresoras.editar",
  "mesas.crear",
  "mesas.desactivar",
  "mesas.editar",
  "mesas.reactivar",
] as const;

const DEL_OPERADOR = [
  "turnos.cancelar",
  "turnos.crear",
  ...DEL_OPERADOR_DE_EMPRESA,
  ...DEL_OPERADOR_DE_CLIENTES_Y_COMPRAS,
  ...DEL_OPERADOR_DE_VENTAS_CARGADAS,
  ...DEL_OPERADOR_DE_RESERVAS,
  ...DEL_OPERADOR_DE_CATALOGO_Y_STOCK,
  ...DEL_OPERADOR_DE_LOTES,
  ...DEL_OPERADOR_DE_PRODUCCION,
  ...DEL_OPERADOR_DE_CAJA_CIERRE_Y_VENTAS,
  ...DEL_OPERADOR_DE_CUENTA_CORRIENTE,
  ...DEL_OPERADOR_DE_SALON_Y_COMANDAS,
] as const;

/** Verificación de saldos: solo el gerente. */
const SOLO_DEL_GERENTE_DE_CATALOGO_Y_STOCK = ["stock.verificar_saldos"] as const;

/**
 * Configuración fiscal (H7 fiscal §C, T5; C11): confirmar datos fiscales, activar un punto de venta y confirmar
 * la regla del emisor son solo del gerente: el administrador y el operador quedan afuera.
 */
const SOLO_DEL_GERENTE_DE_CONFIGURACION_FISCAL = [
  "datos_fiscales.confirmar",
  "datos_fiscales.editar",
  "emisores.confirmar_regla",
  "puntos_de_venta.activar",
  "puntos_de_venta.crear",
  "puntos_de_venta.desactivar",
  "puntos_de_venta.editar",
] as const;

/** H4b T4: los roles propios y su asignación son solo del gerente (y su piso SOLO_GERENTE lo fija la base). */
const SOLO_DEL_GERENTE_DE_ROLES = [
  "roles.archivar",
  "roles.crear",
  "roles.editar",
  "roles.ver",
  "usuarios.asignar_rol",
] as const;

const SOLO_DEL_GERENTE = [
  "abonos.gestionar",
  "gerencia.cancelar_traspaso",
  "gerencia.proponer_traspaso",
  "sucursales.desactivar",
  "sucursales.reactivar",
  // Encender el cobro de señas: solo el gerente (DEC-RES-137).
  "reservas.configurar_cobro_de_senas",
  ...SOLO_DEL_GERENTE_DE_CATALOGO_Y_STOCK,
  ...SOLO_DEL_GERENTE_DE_ROLES,
  ...SOLO_DEL_GERENTE_DE_FACTURACION,
  ...SOLO_DEL_GERENTE_DE_CONFIGURACION_FISCAL,
  ...SOLO_DEL_GERENTE_DE_CAJA,
  ...SOLO_DEL_GERENTE_DE_COMPRAS,
  ...SOLO_DEL_GERENTE_DE_CLIENTES,
  ...SOLO_DEL_GERENTE_DE_CUENTA_CORRIENTE,
  // La plantilla del presupuesto lleva el CBU que se imprime (piso SOLO_GERENTE de 0223; DEC-VEN-126).
  "presupuestos.configurar_documento",
  "presupuestos.cambiar_datos_de_cobro",
  // «No se presentó» en la jornada de la entrada (DEC-RES-140; dueño: «antes, solo gerencia»), sin piso: delegable.
  "estadias.marcar_no_show_anticipado",
] as const;

/** Presupuestos (P2; SUPUESTO (DEC-VEN-117)): gerente y administrador. */
const DE_PRESUPUESTOS = [
  "presupuestos.ajustar_precio",
  "presupuestos.anular",
  "presupuestos.emitir",
  "presupuestos.preparar",
  "presupuestos.registrar_respuesta",
  "presupuestos.ver",
] as const;

const DEL_ADMINISTRADOR = [
  ...DEL_OPERADOR,
  "agenda.ver_todas",
  "turnos.configurar",
  "modulos.ver",
  "motivos.administrar",
  "para_revisar.ver",
  "para_revisar.marcar",
  "sucursales.crear",
  "sucursales.editar",
  "sucursales.ver",
  "usuarios.apagar",
  "usuarios.asignar_sucursales",
  "usuarios.editar_nombre",
  "usuarios.invitar",
  "usuarios.reenviar_invitacion",
  "usuarios.revocar_invitacion",
  "usuarios.ver",
  "comprobantes.quitar_factura_t",
  "comprobantes.emitir_ventas_impagas",
  ...SOLO_DEL_ADMINISTRADOR_DE_CATALOGO_Y_STOCK,
  ...SOLO_DEL_ADMINISTRADOR_DE_LOTES,
  ...SOLO_DEL_ADMINISTRADOR_DE_PRODUCCION,
  ...DE_LA_ESCALERA_DE_ELECCIONES,
  ...DEL_ADMINISTRADOR_DE_CAJA,
  ...DEL_ADMINISTRADOR_DE_CLIENTES_Y_COMPRAS,
  ...DEL_ADMINISTRADOR_DE_VENTAS_CARGADAS,
  ...DEL_ADMINISTRADOR_DE_RESERVAS,
  ...DE_PRESUPUESTOS,
  ...DEL_ADMINISTRADOR_DE_CUENTA_CORRIENTE,
  ...DEL_ADMINISTRADOR_DE_SALON_Y_COMANDAS,
].sort();

const ACCIONES_DE_USUARIOS = [
  "usuarios.apagar",
  "usuarios.asignar_sucursales",
  "usuarios.editar_nombre",
  "usuarios.invitar",
  "usuarios.reenviar_invitacion",
  "usuarios.revocar_invitacion",
  "usuarios.ver",
] as const;

describe("la matriz rol → acciones (roles fijos, decisión 18)", () => {
  it("tabla de permisos: qué puede cada rol (§B.4 de la especificación de H6)", () => {
    expect(tablaDePermisos(PERMISOS_DE_EMPRESA)).toEqual({
      GERENTE: [...DEL_ADMINISTRADOR, ...SOLO_DEL_GERENTE].sort(),
      ADMINISTRADOR: DEL_ADMINISTRADOR,
      OPERADOR: [...DEL_OPERADOR].sort(),
    });
  });

  it("hay 318 acciones (2 de consultas de alojamiento, 3 de reserva de mesa, 4 de turnos, 1 de cargar y dar de baja abonos, 1 de cambiar el importe al cargar a la habitación, 1 de deshacer una seña aplicada, 1 de configurar ventas, 1 de facturar ventas a cuenta impagas, 2 de «Para revisar», 1 de deshacer lo ajeno, 1 de configurar la caja, 1 de «Para revisar», 1 de bajar la caja del día a Excel, 1 de bajar el stock a Excel, 1 de cuenta ya mostrada, 2 de cortesías de ventas, 1 de quitar la factura T, 8 de presupuestos, 3 de la caja fuerte, 53 de reservas (1 de encender el cobro de señas, 1 de anular un consumo de habitación, 1 de cambiar el destino de la seña, 1 del cobro de la seña, 1 de «no se presentó» antes de hora): 10 del PR-1 de Reservas, 1 de la lista de tipos de la empresa, 3 de bloqueos, 8 de estadías, 3 del precio pactado, 3 de la cuenta de la estadía, 2 de consumos a la habitación, 10 de armados y camas y 5 de tarifas): 41 de empresa (5 de roles propios y su asignación, 1 de motivos), configuración fiscal y facturación, 47 de catálogo, carta y stock (34 de T0, 1 de CE0, 6 de lotes de E6 y 1 de los avisos de cobertura de consumo), 45 de caja, cierre y ventas (una de PR-S2, una de PR-E1, tres del servicio, una de C2 y tres sobre lo de otra persona), 50 de clientes y compras (una de tolerancias de las diferencias, una de rubros de gasto de GS-1, una de ver los rubros de GS-CAJA, tres de gastos de GS-2 una de GS-3 y una de la cuenta del proveedor de CP-5 y una de la cuenta bancaria del proveedor de 0281) y 17 de salón y comandas (una de cerrar una cuenta sin consumo) y 12 de cuenta corriente (una del saldo inicial) (2 de CC-1, 2 de CC-2, 1 de CC-5, 4 de T1b y 1 de compensar de C)", () => {
    const todas = Object.keys(PERMISOS_DE_EMPRESA);
    expect(todas).toHaveLength(318);
    const porPrefijo = (prefijo: string) => todas.filter((a) => a.startsWith(`${prefijo}.`)).length;
    expect(porPrefijo("presupuestos")).toBe(8);
    expect([
      porPrefijo("usuarios"),
      porPrefijo("sucursales"),
      porPrefijo("gerencia"),
      porPrefijo("modulos"),
      porPrefijo("permisos"),
      porPrefijo("comprobantes"),
      porPrefijo("notas_de_credito"),
      porPrefijo("series"),
      porPrefijo("puntos_de_venta"),
      porPrefijo("certificados"),
      porPrefijo("datos_fiscales"),
      porPrefijo("emisores"),
    ]).toEqual([8, 5, 5, 1, 1, 7, 1, 1, 5, 1, 2, 1]);
    expect([
      porPrefijo("productos"),
      porPrefijo("categorias"),
      porPrefijo("opciones"),
      porPrefijo("variantes"),
      porPrefijo("grupos_de_precio"),
      porPrefijo("conjuntos"),
      porPrefijo("vidrieras"),
      porPrefijo("stock"),
      porPrefijo("depositos"),
      porPrefijo("articulos"),
      porPrefijo("composiciones"),
      porPrefijo("conteos"),
      porPrefijo("costos"),
    ]).toEqual([6, 0, 1, 1, 0, 0, 12, 9, 4, 2, 1, 4, 1]);
    expect([
      porPrefijo("cajas"),
      porPrefijo("medios_de_pago"),
      porPrefijo("cuentas_de_cobro"),
      porPrefijo("sesiones_caja"),
      porPrefijo("movimientos_caja"),
      porPrefijo("cobros"),
      porPrefijo("declaraciones_de_total"),
      porPrefijo("jornadas"),
      porPrefijo("ventas"),
      porPrefijo("cuentas"),
      porPrefijo("tickets"),
    ]).toEqual([6, 4, 4, 6, 4, 2, 1, 4, 2, 6, 2]);
    expect([
      porPrefijo("partes"),
      porPrefijo("proveedores"),
      porPrefijo("recepciones"),
      porPrefijo("comprobantes_de_proveedor"),
      porPrefijo("compras"),
      porPrefijo("conciliaciones"),
    ]).toEqual([9, 2, 4, 6, 4, 3]);
  });

  it("las acciones retiradas por las decisiones 138 y 133 ya no existen: ni en la matriz ni en el catálogo", () => {
    const retiradas = [
      "grupos_de_precio.crear",
      "grupos_de_precio.editar",
      "grupos_de_precio.asignar",
      "grupos_de_precio.reactivar",
      "grupos_de_precio.desactivar",
      "opciones.asignar",
    ];
    const delCatalogo = Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones));
    for (const accion of retiradas) {
      expect(Object.keys(PERMISOS_DE_EMPRESA), accion).not.toContain(accion);
      expect(delCatalogo, accion).not.toContain(accion);
    }
  });

  it("las acciones de usuarios son seis y las tienen exactamente el gerente y el administrador", () => {
    const deUsuarios = Object.keys(PERMISOS_DE_EMPRESA)
      .filter((a) => a.startsWith("usuarios.") && a !== "usuarios.asignar_rol") // esa es solo del gerente
      .sort();
    expect(deUsuarios).toEqual([...ACCIONES_DE_USUARIOS]);
    for (const accion of ACCIONES_DE_USUARIOS) {
      expect(PERMISOS_DE_EMPRESA[accion], accion).toEqual(["GERENTE", "ADMINISTRADOR"]);
    }
  });

  it("las siete acciones de la configuración fiscal son solo del gerente: administrador y operador no pueden ninguna", () => {
    expect(SOLO_DEL_GERENTE_DE_CONFIGURACION_FISCAL).toHaveLength(7);
    for (const accion of SOLO_DEL_GERENTE_DE_CONFIGURACION_FISCAL) {
      expect(PERMISOS_DE_EMPRESA[accion], accion).toEqual(["GERENTE"]);
    }
  });

  it("los cinco permisos de roles propios y su asignación son solo del gerente: administrador y operador no pueden ninguno", () => {
    expect(SOLO_DEL_GERENTE_DE_ROLES).toHaveLength(5);
    for (const accion of SOLO_DEL_GERENTE_DE_ROLES) {
      expect(PERMISOS_DE_EMPRESA[accion], accion).toEqual(["GERENTE"]);
    }
  });

  it("desactivar y reactivar una sucursal, y proponer o cancelar el traspaso, son solo del gerente (F4)", () => {
    for (const accion of SOLO_DEL_GERENTE.slice(0, 4)) {
      expect(PERMISOS_DE_EMPRESA[accion], accion).toEqual(["GERENTE"]);
    }
  });

  it("resincronizar una serie (QF1) y cambiar el ambiente de un punto de venta (QF2) son solo del gerente", () => {
    for (const accion of SOLO_DEL_GERENTE_DE_FACTURACION) {
      expect(PERMISOS_DE_EMPRESA[accion], accion).toEqual(["GERENTE"]);
    }
  });

  it("verificar los saldos es solo del gerente (control)", () => {
    for (const accion of SOLO_DEL_GERENTE_DE_CATALOGO_Y_STOCK) {
      expect(PERMISOS_DE_EMPRESA[accion], accion).toEqual(["GERENTE"]);
    }
  });

  it("ver, aceptar y rechazar un traspaso, ver los permisos propios y emitir un comprobante son de los tres roles", () => {
    for (const accion of DEL_OPERADOR_DE_EMPRESA) {
      expect(PERMISOS_DE_EMPRESA[accion], accion).toEqual(["GERENTE", "ADMINISTRADOR", "OPERADOR"]);
    }
  });

  it("el operador ve el catálogo, la carta y el stock, marca «agotado», mueve stock y cuenta: exactamente esas ocho (F7, opción A)", () => {
    expect(DEL_OPERADOR_DE_CATALOGO_Y_STOCK).toHaveLength(8);
    for (const accion of DEL_OPERADOR_DE_CATALOGO_Y_STOCK) {
      expect(PERMISOS_DE_EMPRESA[accion], accion).toEqual(["GERENTE", "ADMINISTRADOR", "OPERADOR"]);
    }
    expect(tablaDePermisos(PERMISOS_DE_EMPRESA).OPERADOR).toEqual([...DEL_OPERADOR].sort());
  });

  it("definir el catálogo, los precios, las opciones y la carta, corregir el stock y exponer la carta a internet son de gerente y administrador (F6 e I.4, opción A)", () => {
    for (const accion of [
      ...SOLO_DEL_ADMINISTRADOR_DE_CATALOGO_Y_STOCK,
      ...DE_LA_ESCALERA_DE_ELECCIONES,
    ]) {
      expect(PERMISOS_DE_EMPRESA[accion], accion).toEqual(["GERENTE", "ADMINISTRADOR"]);
    }
  });

  it("CE0: la acción que queda de la escalera de elecciones no la puede el operador", () => {
    expect(DE_LA_ESCALERA_DE_ELECCIONES).toHaveLength(1);
    const operador = tablaDePermisos(PERMISOS_DE_EMPRESA).OPERADOR as readonly string[];
    for (const accion of DE_LA_ESCALERA_DE_ELECCIONES) {
      expect(operador, accion).not.toContain(accion);
    }
  });

  it("emitir un comprobante lo pueden los tres roles: quien cobra emite en el mismo acto (H7, §C)", () => {
    expect(PERMISOS_DE_EMPRESA["comprobantes.emitir"]).toEqual([
      "GERENTE",
      "ADMINISTRADOR",
      "OPERADOR",
    ]);
  });

  it("el operador no puede ninguna acción de usuarios (decisión 2) ni de sucursales ni de módulos", () => {
    const tabla = tablaDePermisos(PERMISOS_DE_EMPRESA);
    expect(tabla.OPERADOR.filter((a) => /^(usuarios|sucursales|modulos)\./.test(a))).toEqual([]);
  });

  it("los roles son exactamente estos tres, en este orden", () => {
    expect(ROLES_DE_EMPRESA).toEqual(["GERENTE", "ADMINISTRADOR", "OPERADOR"]);
  });

  it("cada acción del catálogo tiene su fila en la matriz, y no hay filas de más", () => {
    const delCatalogo = Object.values(CATALOGO_DE_MODULOS)
      .flatMap((m) => Object.keys(m.acciones))
      .sort();
    expect(Object.keys(PERMISOS_DE_EMPRESA).sort()).toEqual(delCatalogo);
  });

  it("P4: piso jerárquico: lo que puede el operador lo puede el administrador, y lo del administrador, el gerente", () => {
    const tabla = tablaDePermisos(PERMISOS_DE_EMPRESA);
    for (const accion of tabla.OPERADOR) expect(tabla.ADMINISTRADOR).toContain(accion);
    for (const accion of tabla.ADMINISTRADOR) expect(tabla.GERENTE).toContain(accion);
  });

  it("E0-T1: caja, cierre y ventas dan lo que dice la especificación, rol por rol (55 acciones)", () => {
    const de = (modulo: "caja" | "cierre" | "ventas") =>
      Object.keys(CATALOGO_DE_MODULOS[modulo].acciones) as (keyof typeof PERMISOS_DE_EMPRESA)[];
    const nuevas = [...de("caja"), ...de("cierre"), ...de("ventas")];
    expect(nuevas).toHaveLength(55);
    expect([...nuevas].sort()).toEqual(
      [
        ...SOLO_DEL_GERENTE_DE_CAJA,
        ...DEL_ADMINISTRADOR_DE_CAJA,
        ...DEL_OPERADOR_DE_CAJA_CIERRE_Y_VENTAS,
      ].sort(),
    );
    for (const accion of SOLO_DEL_GERENTE_DE_CAJA) {
      expect(PERMISOS_DE_EMPRESA[accion], accion).toEqual(["GERENTE"]);
    }
    for (const accion of DEL_ADMINISTRADOR_DE_CAJA) {
      expect(PERMISOS_DE_EMPRESA[accion], accion).toEqual(["GERENTE", "ADMINISTRADOR"]);
    }
    for (const accion of DEL_OPERADOR_DE_CAJA_CIERRE_Y_VENTAS) {
      expect(PERMISOS_DE_EMPRESA[accion], accion).toEqual(["GERENTE", "ADMINISTRADOR", "OPERADOR"]);
    }
  });

  it("E0-T1: piso jerárquico de las 35 acciones nuevas (lo del operador lo puede el administrador, y lo del administrador, el gerente)", () => {
    const nuevas = (["caja", "cierre", "ventas"] as const).flatMap(
      (m) => Object.keys(CATALOGO_DE_MODULOS[m].acciones) as (keyof typeof PERMISOS_DE_EMPRESA)[],
    );
    for (const accion of nuevas) {
      const roles = PERMISOS_DE_EMPRESA[accion] as readonly RolDeEmpresa[];
      if (roles.includes("OPERADOR")) expect(roles, accion).toContain("ADMINISTRADOR");
      if (roles.includes("ADMINISTRADOR")) expect(roles, accion).toContain("GERENTE");
    }
  });

  it("coherencia de caja: quien puede anular movimientos de otros puede anular los propios", () => {
    for (const rol of ROLES_DE_EMPRESA) {
      const roles = PERMISOS_DE_EMPRESA[
        "movimientos_caja.anular_de_otros"
      ] as readonly RolDeEmpresa[];
      if (roles.includes(rol)) {
        expect(PERMISOS_DE_EMPRESA["movimientos_caja.anular"], rol).toContain(rol);
      }
    }
  });

  it("coherencia de ventas: todo rol con tickets.cobrar puede abrir cuenta, agregar línea y cerrar, y emitir el comprobante", () => {
    for (const rol of ROLES_DE_EMPRESA) {
      if (!(PERMISOS_DE_EMPRESA["tickets.cobrar"] as readonly RolDeEmpresa[]).includes(rol))
        continue;
      for (const accion of [
        "cuentas.abrir",
        "cuentas.agregar_linea",
        "cuentas.cerrar",
        "comprobantes.emitir",
      ] as const) {
        expect(
          PERMISOS_DE_EMPRESA[accion] as readonly RolDeEmpresa[],
          `${rol} ${accion}`,
        ).toContain(rol);
      }
    }
  });

  it("cobrar es únicamente tickets.cobrar y, sin ticket, cuenta_corriente.cobrar_a_cuenta (T1b, CC-013 del dueño): ninguna otra acción de ningún módulo cobra", () => {
    const quePareceCobrar = Object.values(CATALOGO_DE_MODULOS)
      .flatMap((m) => Object.keys(m.acciones))
      .filter((a) => /(^|[._])cobrar($|[._])/.test(a));
    expect(quePareceCobrar).toEqual(["tickets.cobrar", "cuenta_corriente.cobrar_a_cuenta"]);
  });

  it("no existen sesiones_caja.reabrir, arqueos.revisar ni acciones de plataforma para crear cajas (decisiones del dueño)", () => {
    const todas = Object.keys(PERMISOS_DE_EMPRESA);
    expect(todas).not.toContain("sesiones_caja.reabrir");
    expect(todas.filter((a) => a.startsWith("arqueos."))).toEqual([]);
  });

  it("las reglas de empresa son el catálogo y la matriz reales", () => {
    expect(REGLAS_DE_EMPRESA.catalogo).toBe(CATALOGO_DE_MODULOS);
    expect(REGLAS_DE_EMPRESA.permisos).toBe(PERMISOS_DE_EMPRESA);
  });
});

describe("tablaDePermisos con otras matrices", () => {
  it("ordena las acciones de cada rol y deja vacío al rol sin acciones", () => {
    const tabla = tablaDePermisos({
      "z.ultima": ["GERENTE", "OPERADOR"],
      "a.primera": ["GERENTE"],
      "m.media": ["OPERADOR"],
    });
    expect(tabla).toEqual({
      GERENTE: ["a.primera", "z.ultima"],
      ADMINISTRADOR: [],
      OPERADOR: ["m.media", "z.ultima"],
    });
  });

  it("una matriz vacía da una tabla vacía por rol", () => {
    expect(tablaDePermisos({})).toEqual({ GERENTE: [], ADMINISTRADOR: [], OPERADOR: [] });
  });

  it("no cambia la matriz que recibe", () => {
    const matriz: Record<string, readonly RolDeEmpresa[]> = { b: ["GERENTE"], a: ["GERENTE"] };
    tablaDePermisos(matriz);
    expect(Object.keys(matriz)).toEqual(["b", "a"]);
  });
});

/** Las acciones del núcleo (`administracion`), el único módulo disponible. */
const ACCIONES_DE_ADMINISTRACION = Object.keys(
  CATALOGO_DE_MODULOS.administracion.acciones,
) as (keyof typeof CATALOGO_DE_MODULOS.administracion.acciones)[];

describe("el guard con las reglas reales", () => {
  const activos = estadoDeModulos(CATALOGO_DE_MODULOS, [], []).modulosActivos;
  const acciones = ACCIONES_DE_ADMINISTRACION;

  it("administracion es obligatorio: está activo aunque no se haya activado nada", () => {
    expect([...activos]).toEqual(["administracion", "clientes"]);
  });

  it("cada rol puede exactamente lo que dice la tabla, y no puede, SIN_PERMISO", () => {
    const tabla = tablaDePermisos(PERMISOS_DE_EMPRESA);
    for (const rol of ROLES_DE_EMPRESA) {
      for (const accion of acciones) {
        const resultado = evaluarGuard(REGLAS_DE_EMPRESA, accion, {
          rol,
          modulosActivos: activos,
          capacidadesDeSucursal: null,
        });
        const puede = (tabla[rol] as readonly string[]).includes(accion);
        expect(resultado, `${rol} ${accion}`).toEqual(
          puede ? { ok: true, valor: null } : { ok: false, error: "SIN_PERMISO" },
        );
      }
    }
  });

  it("sin rol (sin persona, sin membresía activa o suspendida) no puede ninguna acción", () => {
    for (const accion of acciones) {
      expect(
        evaluarGuard(REGLAS_DE_EMPRESA, accion, {
          rol: null,
          modulosActivos: activos,
          capacidadesDeSucursal: null,
        }),
      ).toEqual({ ok: false, error: "SIN_PERMISO" });
    }
  });

  // `facturacion` es `disponible` (dueño, 2026-11-04) pero no nace activa: la empresa la tiene que activar (la plataforma) y la acción
  // tiene que estar en su rol. Estas tres pruebas fijan que ser «disponible» no abre nada por sí solo.
  const accionesDeFacturacion = Object.keys(
    CATALOGO_DE_MODULOS.facturacion.acciones,
  ) as (keyof typeof CATALOGO_DE_MODULOS.facturacion.acciones)[];

  it("facturacion sin activar da MODULO_NO_ACTIVO a todos, también al gerente, también sin rol y también si el plan la incluye", () => {
    // El plan solo fija el techo: sin la activación de la empresa `estadoDeModulos` no la deja activa.
    const { modulosActivos } = estadoDeModulos(CATALOGO_DE_MODULOS, [], ["facturacion"]);
    expect(modulosActivos.has("facturacion")).toBe(false);
    for (const rol of [...ROLES_DE_EMPRESA, null]) {
      for (const accion of accionesDeFacturacion) {
        expect(
          evaluarGuard(REGLAS_DE_EMPRESA, accion, {
            rol,
            modulosActivos,
            capacidadesDeSucursal: null,
          }),
          `${rol} ${accion}`,
        ).toEqual({ ok: false, error: "MODULO_NO_ACTIVO" });
      }
    }
  });

  it("facturacion activa: cada rol puede exactamente lo que dice la tabla y no puede, SIN_PERMISO (sin rol, tampoco)", () => {
    const { modulosActivos } = estadoDeModulos(
      CATALOGO_DE_MODULOS,
      ["facturacion"],
      ["facturacion"],
    );
    const tabla = tablaDePermisos(PERMISOS_DE_EMPRESA);
    for (const rol of ROLES_DE_EMPRESA) {
      for (const accion of accionesDeFacturacion) {
        const puede = (tabla[rol] as readonly string[]).includes(accion);
        expect(
          evaluarGuard(REGLAS_DE_EMPRESA, accion, {
            rol,
            modulosActivos,
            capacidadesDeSucursal: null,
          }),
          `${rol} ${accion}`,
        ).toEqual(puede ? { ok: true, valor: null } : { ok: false, error: "SIN_PERMISO" });
      }
    }
    for (const accion of accionesDeFacturacion) {
      expect(
        evaluarGuard(REGLAS_DE_EMPRESA, accion, {
          rol: null,
          modulosActivos,
          capacidadesDeSucursal: null,
        }),
        `sin rol ${accion}`,
      ).toEqual({ ok: false, error: "SIN_PERMISO" });
    }
  });

  it("facturacion en solo lectura (baja de plan): el gerente pierde lo que crea o amplía y conserva lo que mira o cierra", () => {
    const estado = estadoDeModulos(CATALOGO_DE_MODULOS, ["facturacion"], []);
    expect([...estado.modulosEnSoloLectura]).toEqual(["facturacion"]);
    for (const accion of accionesDeFacturacion) {
      const { efecto } = CATALOGO_DE_MODULOS.facturacion.acciones[accion];
      expect(
        evaluarGuard(REGLAS_DE_EMPRESA, accion, {
          rol: "GERENTE",
          modulosActivos: estado.modulosActivos,
          modulosEnSoloLectura: estado.modulosEnSoloLectura,
          capacidadesDeSucursal: null,
        }),
        `${accion} (${efecto})`,
      ).toEqual(
        efecto === "CREA_AMPLIA"
          ? { ok: false, error: "MODULO_EN_SOLO_LECTURA" }
          : { ok: true, valor: null },
      );
    }
  });

  // «Nadie puede usar lo que no está construido» (E0-T1, §5): recorre TODO el catálogo, no una lista escrita a mano,
  // para que un módulo `en_desarrollo` agregado después y olvidado no quede sin cubrir. El módulo se marca activo a
  // propósito (el guard rechaza por «en desarrollo» antes de mirar si está activo o qué rol tiene).
  const ENDESARROLLO = (Object.keys(CATALOGO_DE_MODULOS) as ClaveModulo[]).filter(
    (m) => (CATALOGO_DE_MODULOS[m].estado as string) === "en_desarrollo",
  );

  it("los módulos del catálogo real en desarrollo son turnos (sin pantalla), presupuestos y abonos (P1; DEC-RES-193; reservas se abrió con DEC-RES-167): venta_sin_emision se abrió el 09/12/2026 (DEC-CVC-043); cuenta_corriente se abrió el 26/11/2026 (CC-5; producción el 25/11/2026, DEC-1050; comandas y salon desde S-0r; cierre desde E3b, stock desde E5, clientes desde E9-T4, compras desde E9-T12, catalogo, caja y ventas desde el 15/11/2026, DEC-0463, y vidriera desde el 20/11/2026, DEC-0826)", () => {
    // `venta_sin_emision` se abrió el 09/12/2026 (DEC-CVC-043).
    // `reservas` se abrió con DEC-RES-167.
    expect([...ENDESARROLLO]).toEqual([
      "turnos",
      "consultas_de_alojamiento",
      "presupuestos",
      "abonos",
    ]);
  });

  // La regla de «nadie usa lo que no está construido» se sigue probando, ahora con una COPIA del catálogo donde cuenta_corriente vuelve a estar en desarrollo (violación inyectada: el catálogo real ya no tiene ninguno).
  const REGLAS_CON_CUENTA_CORRIENTE_CERRADA = {
    ...REGLAS_DE_EMPRESA,
    catalogo: {
      ...CATALOGO_DE_MODULOS,
      cuenta_corriente: { ...CATALOGO_DE_MODULOS.cuenta_corriente, estado: "en_desarrollo" },
    },
  } as unknown as typeof REGLAS_DE_EMPRESA;
  const ACCIONES_DE_CUENTA_CORRIENTE = Object.keys(
    CATALOGO_DE_MODULOS.cuenta_corriente.acciones,
  ) as (keyof typeof PERMISOS_DE_EMPRESA)[];

  it("un módulo en desarrollo (cuenta_corriente en una copia del catálogo) da MODULO_EN_DESARROLLO a todos los roles, también sin rol, con el módulo activado", () => {
    const todosActivos = new Set<ClaveModulo>(Object.keys(CATALOGO_DE_MODULOS) as ClaveModulo[]);
    expect(ACCIONES_DE_CUENTA_CORRIENTE).toHaveLength(12);
    for (const rol of [...ROLES_DE_EMPRESA, null]) {
      for (const accion of ACCIONES_DE_CUENTA_CORRIENTE) {
        expect(
          evaluarGuard(REGLAS_CON_CUENTA_CORRIENTE_CERRADA, accion, {
            rol,
            modulosActivos: todosActivos,
            capacidadesDeSucursal: null,
          }),
          `${rol} ${accion}`,
        ).toEqual({ ok: false, error: "MODULO_EN_DESARROLLO" });
      }
    }
  });

  it("propiedad: para cualquier subconjunto de módulos activos y cualquier rol, un módulo en desarrollo siempre rechaza igual (no depende del rol)", () => {
    const claves = Object.keys(CATALOGO_DE_MODULOS) as ClaveModulo[];
    fc.assert(
      fc.property(
        fc.subarray(claves),
        fc.subarray(claves),
        fc.constantFrom<RolDeEmpresa | null>(...ROLES_DE_EMPRESA, null),
        fc.constantFrom(...ACCIONES_DE_CUENTA_CORRIENTE),
        (activos, enSoloLectura, rol, accion) => {
          expect(
            evaluarGuard(REGLAS_CON_CUENTA_CORRIENTE_CERRADA, accion, {
              rol,
              modulosActivos: new Set(activos),
              modulosEnSoloLectura: new Set(enSoloLectura),
              capacidadesDeSucursal: null,
            }),
          ).toEqual({ ok: false, error: "MODULO_EN_DESARROLLO" });
        },
      ),
    );
  });

  // CC-5: con el módulo ABIERTO, cada acción × cada rol sigue la matriz (aprobar_exceso, administrar y ver: gerente y administrador; cargar_a_cuenta y consultar_al_vender: también el operador) y sin el
  // módulo activo la empresa recibe MODULO_NO_ACTIVO (abrirlo NO lo enciende a nadie: cada empresa lo activa y su plan lo incluye).
  it("cuenta_corriente abierta: la matriz por rol con el módulo activo, y MODULO_NO_ACTIVO si la empresa no lo activó", () => {
    const esperado: Readonly<Record<string, readonly (RolDeEmpresa | null)[]>> = {
      "cuenta_corriente.ver": ["GERENTE", "ADMINISTRADOR"],
      "cuenta_corriente.administrar": ["GERENTE", "ADMINISTRADOR"],
      "cuenta_corriente.aprobar_exceso": ["GERENTE", "ADMINISTRADOR"],
      "cuenta_corriente.cargar_a_cuenta": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
      "cuenta_corriente.consultar_al_vender": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
      "cuenta_corriente.cobrar_a_cuenta": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
      "cuenta_corriente.aplicar_saldo_a_favor": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
      "cuenta_corriente.deshacer_saldo_a_favor": ["GERENTE", "ADMINISTRADOR"],
      "cuenta_corriente.anular_cobranza_a_cuenta": ["GERENTE", "ADMINISTRADOR"],
      "cuenta_corriente.deshacer_sena_aplicada": ["GERENTE"],
      "cuenta_corriente.compensar": ["GERENTE", "ADMINISTRADOR"],
      "cuenta_corriente.cargar_saldo_inicial": ["GERENTE", "ADMINISTRADOR"],
    };
    const activos = new Set<ClaveModulo>(["administracion", "clientes", "cuenta_corriente"]);
    const sinElModulo = new Set<ClaveModulo>(["administracion", "clientes"]);
    expect(Object.keys(esperado).sort()).toEqual([...ACCIONES_DE_CUENTA_CORRIENTE].sort());
    for (const accion of ACCIONES_DE_CUENTA_CORRIENTE) {
      for (const rol of [...ROLES_DE_EMPRESA, null]) {
        const conModulo = evaluarGuard(REGLAS_DE_EMPRESA, accion, {
          rol,
          modulosActivos: activos,
          capacidadesDeSucursal: null,
        });
        expect(conModulo.ok, `${rol} ${accion}`).toBe(esperado[accion]?.includes(rol) === true);
        expect(
          evaluarGuard(REGLAS_DE_EMPRESA, accion, {
            rol,
            modulosActivos: sinElModulo,
            capacidadesDeSucursal: null,
          }),
          `${rol} ${accion} sin el módulo`,
        ).toEqual({ ok: false, error: "MODULO_NO_ACTIVO" });
      }
    }
  });

  it("caja, ventas y catalogo (disponibles, DEC-0463) no nacen activos: solo quedan activos si la empresa los activa Y el plan los incluye", () => {
    const todos = ["caja", "ventas", "catalogo"];
    const base = ["administracion", "clientes"];
    expect([...estadoDeModulos(CATALOGO_DE_MODULOS, [], todos).modulosActivos]).toEqual(base);
    expect([...estadoDeModulos(CATALOGO_DE_MODULOS, todos, []).modulosActivos]).toEqual(base);
    expect([...estadoDeModulos(CATALOGO_DE_MODULOS, todos, todos).modulosActivos].sort()).toEqual(
      [...base, ...todos].sort(),
    );
  });

  it("si el módulo no figura entre los activos, MODULO_NO_ACTIVO (el guard no lo da por hecho)", () => {
    expect(
      evaluarGuard(REGLAS_DE_EMPRESA, "usuarios.invitar", {
        rol: "GERENTE",
        modulosActivos: new Set<ClaveModulo>(),
        capacidadesDeSucursal: null,
      }),
    ).toEqual({ ok: false, error: "MODULO_NO_ACTIVO" });
  });
});

describe("el guard con las reglas reales y la solo lectura (corrección 16)", () => {
  const acciones = ACCIONES_DE_ADMINISTRACION;
  const enSoloLectura = new Set<ClaveModulo>(["administracion"]);
  const activos = estadoDeModulos(CATALOGO_DE_MODULOS, [], []).modulosActivos;

  it("el núcleo no depende de un plan: marcarlo en solo lectura no cambia ninguna decisión", () => {
    for (const rol of ROLES_DE_EMPRESA) {
      for (const accion of acciones) {
        const datos = { rol, modulosActivos: activos, capacidadesDeSucursal: null } as const;
        expect(
          evaluarGuard(REGLAS_DE_EMPRESA, accion, {
            ...datos,
            modulosEnSoloLectura: enSoloLectura,
          }),
          `${rol} ${accion}`,
        ).toEqual(evaluarGuard(REGLAS_DE_EMPRESA, accion, datos));
      }
    }
  });

  it("si un día el módulo fuera activable y quedara en solo lectura, el gerente solo perdería lo que crea o amplía", () => {
    const activable: ReglasDeEmpresa = {
      catalogo: {
        ...CATALOGO_DE_MODULOS,
        administracion: { ...CATALOGO_DE_MODULOS.administracion, obligatorio: false },
      },
      permisos: PERMISOS_DE_EMPRESA,
    };
    for (const accion of acciones) {
      const efecto = CATALOGO_DE_MODULOS.administracion.acciones[accion].efecto;
      expect(
        evaluarGuard(activable, accion, {
          rol: "GERENTE",
          modulosActivos: new Set<ClaveModulo>(),
          modulosEnSoloLectura: enSoloLectura,
          capacidadesDeSucursal: null,
        }),
        `${accion} (${efecto})`,
      ).toEqual(
        efecto === "CREA_AMPLIA"
          ? { ok: false, error: "MODULO_EN_SOLO_LECTURA" }
          : { ok: true, valor: null },
      );
    }
  });
});

describe("el guard con catálogo, carta y stock como si estuvieran disponibles (stock lo está desde E5; catálogo y carta, lo que decidirá su cierre)", () => {
  const modulosNuevos = ["catalogo", "vidriera", "stock"] as const;
  const disponibles: ReglasDeEmpresa = {
    catalogo: {
      ...CATALOGO_DE_MODULOS,
      catalogo: { ...CATALOGO_DE_MODULOS.catalogo, estado: "disponible" },
      vidriera: { ...CATALOGO_DE_MODULOS.vidriera, estado: "disponible" },
      stock: { ...CATALOGO_DE_MODULOS.stock, estado: "disponible" },
    },
    permisos: PERMISOS_DE_EMPRESA,
  };
  const accionesDe = (modulo: (typeof modulosNuevos)[number]) =>
    Object.keys(CATALOGO_DE_MODULOS[modulo].acciones) as (keyof typeof PERMISOS_DE_EMPRESA)[];
  const todas = modulosNuevos.flatMap(accionesDe);
  const activos = new Set<ClaveModulo>(["administracion", ...modulosNuevos]);
  const efectoDe = (accion: string) =>
    Object.values(CATALOGO_DE_MODULOS)
      .flatMap((m) => Object.entries(m.acciones))
      .find(([nombre]) => nombre === accion)?.[1].efecto;

  it("activos, cada rol puede exactamente lo que dice la matriz, y no puede, SIN_PERMISO", () => {
    const tabla = tablaDePermisos(PERMISOS_DE_EMPRESA);
    for (const rol of ROLES_DE_EMPRESA) {
      for (const accion of todas) {
        const puede = (tabla[rol] as readonly string[]).includes(accion);
        expect(
          evaluarGuard(disponibles, accion, {
            rol,
            modulosActivos: activos,
            capacidadesDeSucursal: null,
          }),
          `${rol} ${accion}`,
        ).toEqual(puede ? { ok: true, valor: null } : { ok: false, error: "SIN_PERMISO" });
      }
    }
  });

  it("sin el módulo activo, MODULO_NO_ACTIVO para todos, también sin rol", () => {
    for (const rol of [...ROLES_DE_EMPRESA, null]) {
      for (const accion of todas) {
        expect(
          evaluarGuard(disponibles, accion, {
            rol,
            modulosActivos: new Set<ClaveModulo>(["administracion"]),
            capacidadesDeSucursal: null,
          }),
          `${rol} ${accion}`,
        ).toEqual({ ok: false, error: "MODULO_NO_ACTIVO" });
      }
    }
  });

  it("en solo lectura solo se rechaza lo que crea o amplía (también al operador y sin rol); mirar y cerrar siguen según la matriz", () => {
    const tabla = tablaDePermisos(PERMISOS_DE_EMPRESA);
    for (const rol of [...ROLES_DE_EMPRESA, null]) {
      for (const accion of todas) {
        const efecto = efectoDe(accion);
        const puede = rol !== null && (tabla[rol] as readonly string[]).includes(accion);
        const esperado =
          efecto === "CREA_AMPLIA"
            ? { ok: false, error: "MODULO_EN_SOLO_LECTURA" }
            : puede
              ? { ok: true, valor: null }
              : { ok: false, error: "SIN_PERMISO" };
        expect(
          evaluarGuard(disponibles, accion, {
            rol,
            modulosActivos: new Set<ClaveModulo>(["administracion"]),
            modulosEnSoloLectura: new Set<ClaveModulo>(modulosNuevos),
            capacidadesDeSucursal: null,
          }),
          `${rol} ${accion} (${efecto})`,
        ).toEqual(esperado);
      }
    }
  });
});

describe("rol propio guardado con la acción vieja de saldo a favor (A-119)", () => {
  it("conserva aplicar y pierde deshacer, que ahora es una acción aparte", () => {
    const datos = {
      rol: "OPERADOR" as const,
      modulosActivos: new Set<ClaveModulo>(Object.keys(CATALOGO_DE_MODULOS) as ClaveModulo[]),
      capacidadesDeSucursal: null,
      accionesDelActor: new Set(["cuenta_corriente.aplicar_saldo_a_favor"]),
    };
    expect(
      evaluarGuard(REGLAS_DE_EMPRESA, "cuenta_corriente.aplicar_saldo_a_favor", datos).ok,
    ).toBe(true);
    expect(
      evaluarGuard(REGLAS_DE_EMPRESA, "cuenta_corriente.deshacer_saldo_a_favor", datos),
    ).toEqual({ ok: false, error: "SIN_PERMISO" });
  });
});
