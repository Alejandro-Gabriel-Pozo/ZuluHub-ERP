import { describe, expect, it } from "vitest";
import { estadoDeModulos } from "./activos";
import { CATALOGO_DE_MODULOS, EFECTOS_DE_ACCION, type EfectoDeAccion } from "./catalogo";

/**
 * El catálogo comercial real, fijado a propósito: agregar o cambiar un módulo o una acción obliga a
 * actualizar esta prueba en el mismo cambio (y a pensar su matriz, sus cruces y su ficha).
 */
describe("el catálogo comercial de módulos", () => {
  it("ninguna acción declara una capacidad de sucursal: `accionesPermitidas` lo da por cierto (si algún día una la exige, hay que darle la sucursal a esa función)", () => {
    const conCapacidad = Object.entries(CATALOGO_DE_MODULOS).flatMap(([modulo, definicion]) =>
      Object.entries(definicion.acciones)
        .filter(([, accion]) => accion.capacidad !== null)
        .map(([accion]) => `${modulo}/${accion}`),
    );
    expect(conCapacidad).toEqual([]);
  });

  it("tiene veinte módulos (consultas_de_alojamiento nace en_desarrollo, DEC-RES-228; turnos nace en_desarrollo; abonos también, DEC-RES-193; presupuestos nace en_desarrollo en P1; reservas nació en_desarrollo en el PR-1 de Reservas y es disponible desde el 31/12/2026, DEC-RES-167; el de venta_sin_emision nació en_desarrollo en CVC-2a y es disponible desde el 09/12/2026, DEC-CVC-043; el de cuenta_corriente nació en_desarrollo, CC-1, y es disponible desde el 26/11/2026, CC-5; produccion es disponible desde el 25/11/2026, DEC-1050): administracion (obligatorio y disponible), facturacion (disponible, sin activar para nadie), catalogo, caja y ventas (disponibles desde el 15/11/2026, DEC-0463), compras (disponible desde E9-T12), vidriera (disponible desde el 20/11/2026, DEC-0826), comandas y salon (disponibles desde S-0r, 17/11/2026, Q-S0-3), cierre (disponible desde E3b), stock (disponible desde E5) y clientes (disponible y obligatorio desde E9-T4)", () => {
    expect(CATALOGO_DE_MODULOS).toEqual({
      administracion: {
        estado: "disponible",
        obligatorio: true,
        requiere: [],
        usaSiExiste: [],
        datosRequeridos: [],
        implementadoPor: [
          "modulos/identidad",
          "modulos/empresas",
          "modulos/fiscal",
          "modulos/listas",
          "modulos/revision",
        ],
        acciones: {
          "usuarios.invitar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "usuarios.reenviar_invitacion": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "usuarios.apagar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "usuarios.ver": { capacidad: null, efecto: "LECTURA" },
          "usuarios.asignar_sucursales": { capacidad: null, efecto: "CREA_AMPLIA" },
          "usuarios.editar_nombre": { capacidad: null, efecto: "CREA_AMPLIA" },
          "usuarios.revocar_invitacion": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "roles.ver": { capacidad: null, efecto: "LECTURA" },
          "roles.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "roles.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "roles.archivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "usuarios.asignar_rol": { capacidad: null, efecto: "CREA_AMPLIA" },
          "sucursales.ver": { capacidad: null, efecto: "LECTURA" },
          "sucursales.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "sucursales.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "sucursales.desactivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "sucursales.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "gerencia.proponer_traspaso": { capacidad: null, efecto: "CREA_AMPLIA" },
          "gerencia.cancelar_traspaso": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "gerencia.ver_traspaso": { capacidad: null, efecto: "LECTURA" },
          "gerencia.aceptar_traspaso": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "gerencia.rechazar_traspaso": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "modulos.ver": { capacidad: null, efecto: "LECTURA" },
          "motivos.administrar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "para_revisar.ver": { capacidad: null, efecto: "LECTURA" },
          "para_revisar.marcar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "permisos.ver_propios": { capacidad: null, efecto: "LECTURA" },
          "datos_fiscales.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "datos_fiscales.confirmar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "puntos_de_venta.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "puntos_de_venta.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "puntos_de_venta.activar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "puntos_de_venta.desactivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "emisores.confirmar_regla": { capacidad: null, efecto: "CREA_AMPLIA" },
        },
      },
      facturacion: {
        estado: "disponible",
        obligatorio: false,
        requiere: ["administracion"],
        usaSiExiste: [],
        datosRequeridos: ["emisor_principal.datos_fiscales_confirmados", "punto_de_venta.activo"],
        implementadoPor: ["modulos/fiscal"],
        acciones: {
          "comprobantes.emitir": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "comprobantes.ver": { capacidad: null, efecto: "LECTURA" },
          "comprobantes.emitir_ventas_impagas": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "comprobantes.emitir_manual": { capacidad: null, efecto: "CREA_AMPLIA" },
          "notas_de_credito.emitir": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "comprobantes.quitar_factura_t": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "comprobantes.descartar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "comprobantes.reintentar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "series.resincronizar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "puntos_de_venta.cambiar_ambiente": { capacidad: null, efecto: "CREA_AMPLIA" },
          "certificados.gestionar": { capacidad: null, efecto: "CREA_AMPLIA" },
        },
      },
      catalogo: {
        estado: "disponible",
        obligatorio: false,
        requiere: ["administracion"],
        usaSiExiste: [],
        datosRequeridos: [],
        implementadoPor: ["modulos/catalogo", "modulos/vidriera"],
        acciones: {
          "productos.ver": { capacidad: null, efecto: "LECTURA" },
          "productos.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "productos.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "productos.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "productos.cambiar_precio": { capacidad: null, efecto: "CREA_AMPLIA" },
          "productos.desactivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "opciones.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "variantes.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
        },
      },
      vidriera: {
        estado: "disponible",
        obligatorio: false,
        requiere: ["catalogo"],
        usaSiExiste: [],
        datosRequeridos: [],
        implementadoPor: ["modulos/catalogo", "modulos/vidriera"],
        acciones: {
          "vidrieras.ver": { capacidad: null, efecto: "LECTURA" },
          "vidrieras.marcar_disponibilidad": { capacidad: null, efecto: "CREA_AMPLIA" },
          "vidrieras.ocultar_en_empresa": { capacidad: null, efecto: "CREA_AMPLIA" },
          "vidrieras.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "vidrieras.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "vidrieras.publicar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "vidrieras.retirar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "vidrieras.publicar_en_linea": { capacidad: null, efecto: "CREA_AMPLIA" },
          "vidrieras.renovar_enlace": { capacidad: null, efecto: "CREA_AMPLIA" },
          "vidrieras.retirar_de_linea": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "vidrieras.administrar_portal": { capacidad: null, efecto: "CREA_AMPLIA" },
          "vidrieras.administrar_cuentas_de_imagen": { capacidad: null, efecto: "CREA_AMPLIA" },
        },
      },
      stock: {
        estado: "disponible",
        obligatorio: false,
        requiere: ["catalogo"],
        usaSiExiste: [],
        datosRequeridos: [],
        implementadoPor: ["modulos/stock"],
        acciones: {
          "stock.ver": { capacidad: null, efecto: "LECTURA" },
          "stock.verificar_saldos": { capacidad: null, efecto: "LECTURA" },
          "stock.ver_cobertura_de_consumo": { capacidad: null, efecto: "LECTURA" },
          "costos.ver": { capacidad: null, efecto: "LECTURA" },
          "stock.exportar": { capacidad: null, efecto: "LECTURA" },
          "stock.registrar_entrada": { capacidad: null, efecto: "CREA_AMPLIA" },
          "stock.registrar_salida": { capacidad: null, efecto: "CREA_AMPLIA" },
          "stock.transferir": { capacidad: null, efecto: "CREA_AMPLIA" },
          "stock.ajustar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "stock.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "depositos.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "depositos.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "depositos.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "depositos.desactivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "articulos.controlar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "articulos.dejar_de_controlar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "composiciones.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "conteos.abrir": { capacidad: null, efecto: "CREA_AMPLIA" },
          "conteos.registrar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "conteos.aplicar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "conteos.cancelar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "lotes.ver": { capacidad: null, efecto: "LECTURA" },
          "lotes.controlar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "lotes.dejar_de_controlar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "lotes.cambiar_calidad": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "lotes.corregir": { capacidad: null, efecto: "CREA_AMPLIA" },
          "lotes.reasignar": { capacidad: null, efecto: "CREA_AMPLIA" },
        },
      },
      caja: {
        estado: "disponible",
        obligatorio: false,
        requiere: ["administracion"],
        usaSiExiste: ["facturacion"],
        datosRequeridos: [],
        implementadoPor: ["modulos/caja"],
        acciones: {
          "caja.configurar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cajas.ver": { capacidad: null, efecto: "LECTURA" },
          "cajas.exportar": { capacidad: null, efecto: "LECTURA" },
          "cajas.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cajas.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cajas.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cajas.desactivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "medios_de_pago.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "medios_de_pago.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "medios_de_pago.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "medios_de_pago.desactivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "cuentas_de_cobro.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cuentas_de_cobro.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cuentas_de_cobro.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cuentas_de_cobro.desactivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "sesiones_caja.abrir": { capacidad: null, efecto: "CREA_AMPLIA" },
          "sesiones_caja.iniciar_cierre": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "sesiones_caja.cancelar_cierre": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "sesiones_caja.cerrar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "sesiones_caja.cerrar_de_otros": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "sesiones_caja.cancelar_cierre_de_otros": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "movimientos_caja.registrar_manual": { capacidad: null, efecto: "CREA_AMPLIA" },
          "movimientos_caja.ajustar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "movimientos_caja.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "movimientos_caja.anular_de_otros": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "cobros.corregir_medio": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "cobros.corregir_medio_de_otros": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "declaraciones_de_total.registrar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "salidas_de_dinero.registrar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "devoluciones.registrar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "devoluciones.registrar_sin_nota_de_credito": { capacidad: null, efecto: "CREA_AMPLIA" },
          "ingresos_de_dinero.registrar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "caja_fuerte.ver": { capacidad: null, efecto: "LECTURA" },
          "caja_fuerte.traspasar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "caja_fuerte.administrar": { capacidad: null, efecto: "CREA_AMPLIA" },
        },
      },
      cierre: {
        estado: "disponible",
        obligatorio: false,
        requiere: ["administracion"],
        usaSiExiste: [],
        datosRequeridos: [],
        implementadoPor: ["modulos/cierre"],
        acciones: {
          "jornadas.ver": { capacidad: null, efecto: "LECTURA" },
          "jornadas.iniciar_auditoria": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "jornadas.cancelar_auditoria": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "jornadas.cerrar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
        },
      },
      ventas: {
        estado: "disponible",
        obligatorio: false,
        requiere: ["administracion", "catalogo", "caja"],
        usaSiExiste: ["facturacion", "stock"],
        datosRequeridos: [],
        implementadoPor: ["modulos/ventas"],
        acciones: {
          "ventas.ver": { capacidad: null, efecto: "LECTURA" },
          "ventas.configurar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "informe_de_anulaciones.ver": { capacidad: null, efecto: "LECTURA" },
          "cortesias.dar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "informe_de_cortesias.ver": { capacidad: null, efecto: "LECTURA" },
          "cuentas.abrir": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cuentas.agregar_linea": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cuentas.cerrar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "cuentas.anular_linea": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "cuentas.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "cuentas.anular_mostrada": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "tickets.cobrar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "tickets.corregir": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "servicio.ver": { capacidad: null, efecto: "LECTURA" },
          "servicio.abrir": { capacidad: null, efecto: "CREA_AMPLIA" },
          "servicio.cerrar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
        },
      },
      comandas: {
        estado: "disponible",
        obligatorio: false,
        requiere: ["ventas"],
        usaSiExiste: ["stock"],
        datosRequeridos: [],
        implementadoPor: ["modulos/comandas"],
        acciones: {
          "comandas.ver": { capacidad: null, efecto: "LECTURA" },
          "comandas.enviar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "impresiones.imprimir": { capacidad: null, efecto: "CREA_AMPLIA" },
          "impresiones.reimprimir": { capacidad: null, efecto: "CREA_AMPLIA" },
          "impresoras.ver": { capacidad: null, efecto: "LECTURA" },
          "impresoras.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "impresoras.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "impresoras.desactivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
        },
      },
      salon: {
        estado: "disponible",
        obligatorio: false,
        requiere: ["ventas", "comandas"],
        usaSiExiste: [],
        datosRequeridos: [],
        implementadoPor: ["modulos/salon", "modulos/reservas"],
        acciones: {
          "mesas.ver": { capacidad: null, efecto: "LECTURA" },
          "mesas.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "mesas.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "mesas.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "mesas.desactivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "salon.cambiar_mesa": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "salon.unir": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "salon.dividir": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "salon.cerrar_sin_consumo": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "salon.reservar_mesa": { capacidad: null, efecto: "CREA_AMPLIA" },
          "salon.cancelar_reserva_de_mesa": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "salon.configurar_reservas_de_mesa": { capacidad: null, efecto: "CREA_AMPLIA" },
        },
      },
      clientes: {
        estado: "disponible",
        obligatorio: true,
        requiere: ["administracion"],
        usaSiExiste: [],
        datosRequeridos: [],
        implementadoPor: ["modulos/clientes"],
        acciones: {
          "partes.ver": { capacidad: null, efecto: "LECTURA" },
          "partes.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "partes.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "partes.cambiar_roles": { capacidad: null, efecto: "CREA_AMPLIA" },
          "partes.vincular_contacto": { capacidad: null, efecto: "CREA_AMPLIA" },
          "partes.desvincular_contacto": { capacidad: null, efecto: "CREA_AMPLIA" },
          "partes.desactivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "partes.anonimizar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "partes.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
        },
      },
      compras: {
        estado: "disponible",
        obligatorio: false,
        requiere: ["administracion", "clientes", "catalogo"],
        usaSiExiste: ["stock"],
        datosRequeridos: [],
        implementadoPor: ["modulos/compras"],
        acciones: {
          "proveedores.editar_ficha": { capacidad: null, efecto: "CREA_AMPLIA" },
          "proveedores.pedir_ficha": { capacidad: null, efecto: "CREA_AMPLIA" },
          "recepciones.ver": { capacidad: null, efecto: "LECTURA" },
          "recepciones.registrar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "recepciones.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "recepciones.confirmar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "conciliaciones.ver": { capacidad: null, efecto: "LECTURA" },
          "comprobantes_de_proveedor.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "conciliaciones.conciliar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "conciliaciones.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "comprobantes_de_proveedor.ver": { capacidad: null, efecto: "LECTURA" },
          "comprobantes_de_proveedor.registrar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "comprobantes_de_proveedor.pagar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "comprobantes_de_proveedor.anular_pago": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "comprobantes_de_proveedor.reemplazar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "ordenes_de_compra.ver": { capacidad: null, efecto: "LECTURA" },
          "ordenes_de_compra.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "ordenes_de_compra.pedir": { capacidad: null, efecto: "CREA_AMPLIA" },
          "ordenes_de_compra.cerrar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "ordenes_de_compra.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "devoluciones_a_proveedor.ver": { capacidad: null, efecto: "LECTURA" },
          "devoluciones_a_proveedor.registrar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "devoluciones_a_proveedor.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "notas_de_credito_de_proveedor.ver": { capacidad: null, efecto: "LECTURA" },
          "notas_de_debito_de_proveedor.ver": { capacidad: null, efecto: "LECTURA" },
          "notas_de_credito_de_proveedor.registrar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "notas_de_debito_de_proveedor.registrar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "notas_de_credito_de_proveedor.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "notas_de_debito_de_proveedor.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "diferencias_de_compra.ver": { capacidad: null, efecto: "LECTURA" },
          "diferencias_de_compra.resolver": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "compras.configurar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "compras.configurar_tolerancias": { capacidad: null, efecto: "CREA_AMPLIA" },
          "compras.corregir": { capacidad: null, efecto: "CREA_AMPLIA" },
          "compras.exportar": { capacidad: null, efecto: "LECTURA" },
          "rubros_de_gasto.administrar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "rubros_de_gasto.ver": { capacidad: null, efecto: "LECTURA" },
          "gastos.ver": { capacidad: null, efecto: "LECTURA" },
          "gastos.registrar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "gastos.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "gastos.ajustar_imputacion": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cuenta_de_proveedor.ajustar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "pedidos_de_pago.enviar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "pedidos_de_pago.ver": { capacidad: null, efecto: "LECTURA" },
          "pedidos_de_pago.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "pedidos_de_pago.configurar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cuentas_bancarias.gestionar": { capacidad: null, efecto: "CREA_AMPLIA" },
        },
      },
      cuenta_corriente: {
        estado: "disponible",
        obligatorio: false,
        requiere: ["clientes"],
        usaSiExiste: [],
        datosRequeridos: [],
        implementadoPor: ["modulos/cuenta_corriente"],
        acciones: {
          "cuenta_corriente.ver": { capacidad: null, efecto: "LECTURA" },
          "cuenta_corriente.administrar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cuenta_corriente.cargar_a_cuenta": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cuenta_corriente.aprobar_exceso": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cuenta_corriente.consultar_al_vender": { capacidad: null, efecto: "LECTURA" },
          "cuenta_corriente.cobrar_a_cuenta": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cuenta_corriente.aplicar_saldo_a_favor": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cuenta_corriente.deshacer_saldo_a_favor": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cuenta_corriente.anular_cobranza_a_cuenta": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cuenta_corriente.deshacer_sena_aplicada": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cuenta_corriente.compensar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "cuenta_corriente.cargar_saldo_inicial": { capacidad: null, efecto: "CREA_AMPLIA" },
        },
      },
      produccion: {
        estado: "disponible",
        obligatorio: false,
        requiere: ["stock"],
        usaSiExiste: ["catalogo"],
        datosRequeridos: [],
        implementadoPor: ["modulos/produccion"],
        acciones: {
          "transformaciones.ver": { capacidad: null, efecto: "LECTURA" },
          "transformaciones.abrir": { capacidad: null, efecto: "CREA_AMPLIA" },
          "transformaciones.cerrar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "transformaciones.cancelar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "transformaciones.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
        },
      },
      venta_sin_emision: {
        estado: "disponible",
        obligatorio: false,
        requiere: ["administracion", "clientes"],
        usaSiExiste: [],
        datosRequeridos: [],
        implementadoPor: ["modulos/venta_sin_emision"],
        acciones: {
          "ventas_cargadas.ver": { capacidad: null, efecto: "LECTURA" },
          "ventas_cargadas.cargar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "ventas_cargadas.completar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "ventas_cargadas.vincular_cobros": { capacidad: null, efecto: "CREA_AMPLIA" },
          "ventas_cargadas.corregir": { capacidad: null, efecto: "CREA_AMPLIA" },
          "ventas_cargadas.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "ventas_cargadas.importar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "ventas_cargadas.exportar": { capacidad: null, efecto: "LECTURA" },
          "ventas_cargadas.administrar_conceptos": { capacidad: null, efecto: "CREA_AMPLIA" },
          "ventas_cargadas.administrar_puntos_de_venta": { capacidad: null, efecto: "CREA_AMPLIA" },
        },
      },
      reservas: {
        estado: "disponible",
        obligatorio: false,
        requiere: ["administracion"],
        usaSiExiste: [],
        datosRequeridos: [],
        implementadoPor: ["modulos/reservas", "modulos/tarifas"],
        acciones: {
          "tipos_de_habitacion.ver": { capacidad: null, efecto: "LECTURA" },
          "tipos_de_habitacion.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "tipos_de_habitacion.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "tipos_de_habitacion.desactivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "tipos_de_habitacion.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "tipos_de_empresa.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "habitaciones.ver": { capacidad: null, efecto: "LECTURA" },
          "habitaciones.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "habitaciones.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "habitaciones.dar_de_baja": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "habitaciones.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "bloqueos.ver": { capacidad: null, efecto: "LECTURA" },
          "bloqueos.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "bloqueos.levantar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "estadias.ver": { capacidad: null, efecto: "LECTURA" },
          "estadias.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "estadias.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "estadias.reprogramar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "estadias.registrar_entrada": { capacidad: null, efecto: "CREA_AMPLIA" },
          "estadias.cancelar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "estadias.registrar_salida": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "estadias.marcar_no_show": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "estadias.marcar_no_show_anticipado": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "estadias.deshacer": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "estadias.cambiar_destino_de_sena": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "estadias.configurar_cancelacion": { capacidad: null, efecto: "CREA_AMPLIA" },
          "armados.ver": { capacidad: null, efecto: "LECTURA" },
          "camas.ver": { capacidad: null, efecto: "LECTURA" },
          "armados.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "armados.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "armados.desactivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "armados.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "camas.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "camas.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "camas.desactivar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "camas.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "tarifas.ver": { capacidad: null, efecto: "LECTURA" },
          "tarifas.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "tarifas.editar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "tarifas.pausar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "tarifas.reactivar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "estadias.pactar_precio": { capacidad: null, efecto: "CREA_AMPLIA" },
          "estadias.ajustar_precio": { capacidad: null, efecto: "CREA_AMPLIA" },
          "estadias.dar_cortesia": { capacidad: null, efecto: "CREA_AMPLIA" },
          "folios.ver": { capacidad: null, efecto: "LECTURA" },
          "folios.abrir": { capacidad: null, efecto: "CREA_AMPLIA" },
          "estadias.liquidar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "estadias.cargar_consumo": { capacidad: null, efecto: "CREA_AMPLIA" },
          "estadias.cambiar_importe_al_cargar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "consumos.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "estadias.habilitar_consumos": { capacidad: null, efecto: "CREA_AMPLIA" },
          "reservas.registrar_cobro": { capacidad: null, efecto: "CREA_AMPLIA" },
          "reservas.configurar_cobro_de_senas": { capacidad: null, efecto: "CREA_AMPLIA" },
        },
      },
      turnos: {
        estado: "en_desarrollo",
        obligatorio: false,
        requiere: ["administracion"],
        usaSiExiste: [],
        datosRequeridos: [],
        implementadoPor: ["modulos/reservas"],
        acciones: {
          "agenda.ver_todas": { capacidad: null, efecto: "LECTURA" },
          "turnos.configurar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "turnos.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
          "turnos.cancelar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
        },
      },
      presupuestos: {
        estado: "en_desarrollo",
        obligatorio: false,
        requiere: ["clientes"],
        usaSiExiste: [],
        datosRequeridos: [],
        implementadoPor: ["modulos/presupuestos"],
        acciones: {
          "presupuestos.ver": { capacidad: null, efecto: "LECTURA" },
          "presupuestos.preparar": { capacidad: null, efecto: "CREA_AMPLIA" },
          "presupuestos.ajustar_precio": { capacidad: null, efecto: "CREA_AMPLIA" },
          "presupuestos.registrar_respuesta": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "presupuestos.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          "presupuestos.configurar_documento": { capacidad: null, efecto: "CREA_AMPLIA" },
          "presupuestos.cambiar_datos_de_cobro": { capacidad: null, efecto: "CREA_AMPLIA" },
          "presupuestos.emitir": { capacidad: null, efecto: "COMPLETA_CIERRA" },
        },
      },
      consultas_de_alojamiento: {
        estado: "en_desarrollo",
        obligatorio: false,
        requiere: ["administracion", "reservas"],
        usaSiExiste: [],
        datosRequeridos: [],
        implementadoPor: ["modulos/reservas"],
        acciones: {
          "consultas.ver": { capacidad: null, efecto: "LECTURA" },
          "consultas.atender": { capacidad: null, efecto: "CREA_AMPLIA" },
        },
      },
      abonos: {
        estado: "en_desarrollo",
        obligatorio: false,
        requiere: ["clientes", "catalogo"],
        usaSiExiste: [],
        datosRequeridos: [],
        implementadoPor: ["modulos/abonos"],
        acciones: { "abonos.gestionar": { capacidad: null, efecto: "CREA_AMPLIA" } },
      },
    });
  });

  it("catalogo y carta (el módulo comercial «vidriera») comparten LAS MISMAS dos carpetas (separación de la carta, DEC-CAT-046: código propio, sin Tx propia) y stock tiene la suya sola", () => {
    const carpetas = ["catalogo", "vidriera", "stock"].map(
      (m) => CATALOGO_DE_MODULOS[m as "catalogo" | "vidriera" | "stock"].implementadoPor,
    );
    expect(carpetas).toEqual([
      ["modulos/catalogo", "modulos/vidriera"],
      ["modulos/catalogo", "modulos/vidriera"],
      ["modulos/stock"],
    ]);
  });

  it("el catálogo tiene 47 acciones de catálogo, carta y stock (8 + 12 + 27), 54 de caja, cierre y ventas (35 + 4 + 15) y 56 de clientes y compras (9 + 47), sin repetir ninguna", () => {
    const cuantas = (
      m: "catalogo" | "vidriera" | "stock" | "caja" | "cierre" | "ventas" | "clientes" | "compras",
    ) => Object.keys(CATALOGO_DE_MODULOS[m].acciones).length;
    expect([cuantas("catalogo"), cuantas("vidriera"), cuantas("stock")]).toEqual([8, 12, 27]);
    expect([cuantas("caja"), cuantas("cierre"), cuantas("ventas")]).toEqual([35, 4, 16]);
    expect([cuantas("clientes"), cuantas("compras")]).toEqual([9, 47]);
    const todas = Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones));
    // 32 de administración (1 de motivos, DEC-IDE-014; 19 de usuarios, sucursales, gerencia y permisos, 5 de roles propios y su asignación de H4b T4, y 7 de la configuración fiscal de H7 T5),
    // 11 de facturación (1 de ventas a cuenta impagas, A-78; 2 de H7, 6 de F5, 1 de F7 y 1 de quitar la factura T, 0302), 49 de catálogo, carta y stock (54 menos las 6 retiradas por las
    // decisiones 138 y 133 y `depositos.asignar_emisor`, que E5 retiró: el piloto no exige emisor, D156, más `costos.ver`
    // de E5-T10, más `vidrieras.ocultar_en_empresa` de la 22A y `vidrieras.administrar_portal` del portal), 38 de caja, cierre y ventas (E0-T1; una más del ingreso de dinero, PR-E1, y tres de la caja fuerte), 42 de clientes y compras (E9-T1, T11, N3-2b, N3-4, N4-1, N4-3, N4-4, N4-5, la exportación del 25/11/2026, las 3 de notas de débito de NOTAS-1 y la de rubros de gasto de GS-1, y la de tolerancias de las diferencias de DIF-1), 17 de salón y comandas (E7, y la de cerrar una cuenta sin consumo), 6 de lotes de E6-T7, 5 de producción de E6-T8 y 8 de cuenta corriente (CC-1, CC-2, CC-5 y las 3 de T1b) y 13 de reservas (tipos de habitación y habitaciones, PR-1 de Reservas, y 3 de bloqueos) más 5 de tarifas, 3 del precio pactado (la de cortesía incluida) y 3 de la cuenta de la estadía.
    // Las 2 de consumos: cargar consumos a la habitación y volver a permitirlos (DEC-RES-101 y 110). Y 1 del cobro de la seña de una estadía (DEC-RES-129).
    // Y 4 de presupuestos (P2) 1 del precio de sus renglones (DEC-VEN-124) 1 de su plantilla (DEC-VEN-126) 1 de firmarlo (DEC-VEN-127) y 1 de cambiar el CBU y el alias (DEC-VEN-135).
    // Y 3 sobre lo que hizo otra persona en la caja (DEC-CAJ-173) y 1 de anular un consumo de habitación (DEC-AUD-014). Y 2 de cortesías de ventas (DEC-VEN-194) y 1 de encender el cobro de señas (DEC-RES-155).
    // Y 1 de ver «Para revisar» (DEC-AUD-020) y 1 de deshacer una seña aplicada (DEC-CCL-070).
    // Y 1 de cargar y dar de baja abonos (DEC-RES-194).
    expect(todas).toHaveLength(
      1 +
        32 +
        11 +
        47 +
        44 +
        56 +
        17 +
        5 +
        11 +
        10 +
        50 +
        8 +
        2 +
        1 +
        3 +
        1 +
        2 +
        1 +
        1 +
        1 +
        1 +
        1 +
        1 +
        1 +
        3 +
        1 +
        1 +
        // Y 3 de reserva de mesa (DEC-RES-231).
        3 +
        // Las 2 de consultas de alojamiento (DEC-RES-228).
        2,
    );
    expect(new Set(todas).size).toBe(todas.length);
  });

  it("administracion y clientes (los obligatorios) están activos sin guardar nada por empresa", () => {
    expect([...estadoDeModulos(CATALOGO_DE_MODULOS, [], []).modulosActivos]).toEqual([
      "administracion",
      "clientes",
    ]);
  });

  it("facturacion es disponible pero NO nace activa: sin activarla la empresa no la tiene, ni aunque el plan la incluya", () => {
    const sinActivar = estadoDeModulos(CATALOGO_DE_MODULOS, [], ["facturacion"]);
    expect([...sinActivar.modulosActivos]).toEqual(["administracion", "clientes"]);
    expect([...sinActivar.modulosEnSoloLectura]).toEqual([]);
  });

  it("facturacion activada y dentro del plan opera; activada y fuera del plan queda en solo lectura", () => {
    const activa = estadoDeModulos(CATALOGO_DE_MODULOS, ["facturacion"], ["facturacion"]);
    expect([...activa.modulosActivos].sort()).toEqual([
      "administracion",
      "clientes",
      "facturacion",
    ]);
    const bajaDePlan = estadoDeModulos(CATALOGO_DE_MODULOS, ["facturacion"], []);
    expect([...bajaDePlan.modulosActivos]).toEqual(["administracion", "clientes"]);
    expect([...bajaDePlan.modulosEnSoloLectura]).toEqual(["facturacion"]);
  });

  it("vidriera es disponible (DEC-0826) pero NO nace activa: sin activarla y sin plan la empresa no la tiene; activada y en el plan opera", () => {
    expect(CATALOGO_DE_MODULOS.vidriera.estado).toBe("disponible");
    expect([...estadoDeModulos(CATALOGO_DE_MODULOS, [], ["vidriera"]).modulosActivos]).toEqual([
      "administracion",
      "clientes",
    ]);
    expect([...estadoDeModulos(CATALOGO_DE_MODULOS, ["vidriera"], []).modulosActivos]).toEqual([
      "administracion",
      "clientes",
    ]);
    expect(
      [...estadoDeModulos(CATALOGO_DE_MODULOS, ["vidriera"], ["vidriera"]).modulosActivos].sort(),
    ).toEqual(["administracion", "clientes", "vidriera"]);
  });

  it("catalogo, caja y ventas son disponibles (DEC-0463) pero NO nacen activos: sin activarlos y sin plan la empresa no los tiene; activados y en el plan operan", () => {
    const todos = ["catalogo", "caja", "ventas"];
    for (const clave of todos) {
      expect(CATALOGO_DE_MODULOS[clave as keyof typeof CATALOGO_DE_MODULOS].estado).toBe(
        "disponible",
      );
    }
    expect([...estadoDeModulos(CATALOGO_DE_MODULOS, [], todos).modulosActivos]).toEqual([
      "administracion",
      "clientes",
    ]);
    expect([...estadoDeModulos(CATALOGO_DE_MODULOS, todos, []).modulosActivos]).toEqual([
      "administracion",
      "clientes",
    ]);
    expect([...estadoDeModulos(CATALOGO_DE_MODULOS, todos, todos).modulosActivos].sort()).toEqual([
      "administracion",
      "caja",
      "catalogo",
      "clientes",
      "ventas",
    ]);
  });

  it("stock es disponible desde E5 (D-E5-4) pero NO nace activo: sin activarlo la empresa no lo tiene, y activado y dentro del plan opera (fuera del plan, solo lectura)", () => {
    expect(CATALOGO_DE_MODULOS.stock.estado).toBe("disponible");
    expect([...estadoDeModulos(CATALOGO_DE_MODULOS, [], ["stock"]).modulosActivos]).toEqual([
      "administracion",
      "clientes",
    ]);
    expect(
      [...estadoDeModulos(CATALOGO_DE_MODULOS, ["stock"], ["stock"]).modulosActivos].sort(),
    ).toEqual(["administracion", "clientes", "stock"]);
    const bajaDePlan = estadoDeModulos(CATALOGO_DE_MODULOS, ["stock"], []);
    expect([...bajaDePlan.modulosActivos]).toEqual(["administracion", "clientes"]);
    expect([...bajaDePlan.modulosEnSoloLectura]).toEqual(["stock"]);
  });

  it("depositos.asignar_emisor ya no existe (E5-T8, S-5): el piloto no exige emisor y la tabla de depósitos no tiene la columna", () => {
    const todas = Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones));
    expect(todas).not.toContain("depositos.asignar_emisor");
  });
});

/** Las acciones de cada efecto, ordenadas, leídas del catálogo. */
function accionesPorEfecto(
  catalogo: Readonly<
    Record<string, Readonly<{ acciones: Readonly<Record<string, { efecto: EfectoDeAccion }>> }>>
  >,
): Record<EfectoDeAccion, string[]> {
  const todas = Object.values(catalogo).flatMap((m) => Object.entries(m.acciones));
  const de = (efecto: EfectoDeAccion) =>
    todas
      .filter(([, definicion]) => definicion.efecto === efecto)
      .map(([nombre]) => nombre)
      .sort();
  return {
    LECTURA: de("LECTURA"),
    CREA_AMPLIA: de("CREA_AMPLIA"),
    COMPLETA_CIERRA: de("COMPLETA_CIERRA"),
  };
}

/**
 * La clasificación de cada acción de empresa para la SOLO LECTURA (corrección 16, reglas
 * transversales §7.9), fijada a propósito: una acción nueva, o una que cambia de efecto, obliga a
 * tocar esta tabla en el mismo cambio. Los criterios no obvios:
 *  - Apagar, revocar y desactivar RESTRINGEN: nunca pueden quedar bloqueados por una baja de plan.
 *  - Reenviar una invitación retoma una ya iniciada (la anterior queda sin efecto): no suma gente.
 *  - Cancelar, aceptar y rechazar un traspaso CIERRAN un proceso iniciado.
 *  - Reactivar una sucursal vuelve a consumir capacidad del plan: CREA_AMPLIA.
 *  - Editar una sucursal y asignar sucursales a una persona cambian o amplían lo que hay: CREA_AMPLIA.
 *  - Emitir un comprobante completa algo ya vendido o cobrado (§C de H7): COMPLETA_CIERRA.
 *  - Facturación F5 (§C de la facturación): emitir a mano crea un cargo nuevo (CREA_AMPLIA, no en solo lectura);
 *    la nota de crédito, descartar, reintentar y resincronizar cierran lo existente; cambiar el ambiente de un
 *    punto de venta habilita a emitir con valor fiscal: CREA_AMPLIA.
 *  - Catálogo, carta y stock (§C de catalogo-y-stock): desactivar, retirar, anular, aplicar o cancelar
 *    un conteo CIERRAN algo iniciado; registrar un conteo completa uno ya abierto, así que también.
 *    Cambiar un precio, publicar, mover stock, controlar un artículo o asignar un emisor AMPLÍAN.
 *  - Configuración fiscal del gerente (H7 fiscal §C, T5): guardar un borrador de datos fiscales, crear, editar y
 *    activar un punto de venta y confirmar la regla del emisor crean o amplían (CREA_AMPLIA); confirmar los
 *    datos fiscales y desactivar un punto de venta cierran lo ya iniciado (COMPLETA_CIERRA). Son de `administracion`,
 *    que es obligatoria: nunca quedan en solo lectura.
 *  - CE0 (§7.2): editar variantes y editar el contenido de un combo AMPLÍAN. No hay acciones de grupos de precio ni
 *    `opciones.asignar` (decisiones 138 y 133).
 *  - Caja, cierre y ventas (E0-T1, e0-cimientos-especificacion §3.1): alta, edición, reactivar, abrir una sesión,
 *    registrar o ajustar un movimiento y abrir o agregar a una cuenta CREAN o AMPLÍAN; desactivar, cerrar, anular,
 *    cobrar, corregir y declarar un total (de un cobro) CIERRAN lo ya iniciado; las lecturas miran.
 */
const EFECTOS_DE_EMPRESA = {
  LECTURA: [
    "agenda.ver_todas",
    "armados.ver",
    "bloqueos.ver",
    "caja_fuerte.ver",
    "cajas.exportar",
    "cajas.ver",
    "camas.ver",
    "comandas.ver",
    "compras.exportar",
    "comprobantes.ver",
    "comprobantes_de_proveedor.ver",
    "conciliaciones.ver",
    "consultas.ver",
    "costos.ver",
    "cuenta_corriente.consultar_al_vender",
    "cuenta_corriente.ver",
    "devoluciones_a_proveedor.ver",
    "diferencias_de_compra.ver",
    "estadias.ver",
    "folios.ver",
    "gastos.ver",
    "gerencia.ver_traspaso",
    "habitaciones.ver",
    "impresoras.ver",
    "informe_de_anulaciones.ver",
    "informe_de_cortesias.ver",
    "jornadas.ver",
    "lotes.ver",
    "mesas.ver",
    "modulos.ver",
    "notas_de_credito_de_proveedor.ver",
    "notas_de_debito_de_proveedor.ver",
    "ordenes_de_compra.ver",
    "para_revisar.ver",
    "partes.ver",
    "pedidos_de_pago.ver",
    "permisos.ver_propios",
    "presupuestos.ver",
    "productos.ver",
    "recepciones.ver",
    "roles.ver",
    "rubros_de_gasto.ver",
    "servicio.ver",
    "stock.exportar",
    "stock.ver",
    "stock.ver_cobertura_de_consumo",
    "stock.verificar_saldos",
    "sucursales.ver",
    "tarifas.ver",
    "tipos_de_habitacion.ver",
    "transformaciones.ver",
    "usuarios.ver",
    "ventas.ver",
    "ventas_cargadas.exportar",
    "ventas_cargadas.ver",
    "vidrieras.ver",
  ],
  CREA_AMPLIA: [
    "abonos.gestionar",
    "armados.crear",
    "armados.editar",
    "armados.reactivar",
    "articulos.controlar",
    "bloqueos.crear",
    "bloqueos.levantar",
    "caja.configurar",
    "caja_fuerte.administrar",
    "caja_fuerte.traspasar",
    "cajas.crear",
    "cajas.editar",
    "cajas.reactivar",
    "camas.crear",
    "camas.editar",
    "camas.reactivar",
    "certificados.gestionar",
    "comandas.enviar",
    "composiciones.editar",
    "compras.configurar",
    "compras.configurar_tolerancias",
    "compras.corregir",
    "comprobantes.emitir_manual",
    "comprobantes_de_proveedor.pagar",
    "comprobantes_de_proveedor.registrar",
    "consultas.atender",
    "conteos.abrir",
    "cortesias.dar",
    "cuenta_corriente.administrar",
    "cuenta_corriente.anular_cobranza_a_cuenta",
    "cuenta_corriente.aplicar_saldo_a_favor",
    "cuenta_corriente.aprobar_exceso",
    "cuenta_corriente.cargar_a_cuenta",
    "cuenta_corriente.cargar_saldo_inicial",
    "cuenta_corriente.cobrar_a_cuenta",
    "cuenta_corriente.compensar",
    "cuenta_corriente.deshacer_saldo_a_favor",
    "cuenta_corriente.deshacer_sena_aplicada",
    "cuenta_de_proveedor.ajustar",
    "cuentas.abrir",
    "cuentas.agregar_linea",
    "cuentas_bancarias.gestionar",
    "cuentas_de_cobro.crear",
    "cuentas_de_cobro.editar",
    "cuentas_de_cobro.reactivar",
    "datos_fiscales.editar",
    "depositos.crear",
    "depositos.editar",
    "depositos.reactivar",
    "devoluciones.registrar",
    "devoluciones.registrar_sin_nota_de_credito",
    "devoluciones_a_proveedor.registrar",
    "emisores.confirmar_regla",
    "estadias.ajustar_precio",
    "estadias.cambiar_importe_al_cargar",
    "estadias.cargar_consumo",
    "estadias.configurar_cancelacion",
    "estadias.crear",
    "estadias.dar_cortesia",
    "estadias.editar",
    "estadias.habilitar_consumos",
    "estadias.pactar_precio",
    "estadias.registrar_entrada",
    "estadias.reprogramar",
    "folios.abrir",
    "gastos.ajustar_imputacion",
    "gastos.registrar",
    "gerencia.proponer_traspaso",
    "habitaciones.crear",
    "habitaciones.editar",
    "habitaciones.reactivar",
    "impresiones.imprimir",
    "impresiones.reimprimir",
    "impresoras.crear",
    "impresoras.editar",
    "ingresos_de_dinero.registrar",
    "lotes.controlar",
    "lotes.corregir",
    "lotes.reasignar",
    "medios_de_pago.crear",
    "medios_de_pago.editar",
    "medios_de_pago.reactivar",
    "mesas.crear",
    "mesas.editar",
    "mesas.reactivar",
    "motivos.administrar",
    "movimientos_caja.ajustar",
    "movimientos_caja.registrar_manual",
    "notas_de_credito_de_proveedor.registrar",
    "notas_de_debito_de_proveedor.registrar",
    "opciones.editar",
    "ordenes_de_compra.crear",
    "ordenes_de_compra.pedir",
    "partes.cambiar_roles",
    "partes.crear",
    "partes.desvincular_contacto",
    "partes.editar",
    "partes.reactivar",
    "partes.vincular_contacto",
    "pedidos_de_pago.configurar",
    "pedidos_de_pago.enviar",
    "presupuestos.ajustar_precio",
    "presupuestos.cambiar_datos_de_cobro",
    "presupuestos.configurar_documento",
    "presupuestos.preparar",
    "productos.cambiar_precio",
    "productos.crear",
    "productos.editar",
    "productos.reactivar",
    "proveedores.editar_ficha",
    "proveedores.pedir_ficha",
    "puntos_de_venta.activar",
    "puntos_de_venta.cambiar_ambiente",
    "puntos_de_venta.crear",
    "puntos_de_venta.editar",
    "recepciones.registrar",
    "reservas.configurar_cobro_de_senas",
    "reservas.registrar_cobro",
    "roles.crear",
    "roles.editar",
    "rubros_de_gasto.administrar",
    "salidas_de_dinero.registrar",
    "salon.configurar_reservas_de_mesa",
    "salon.reservar_mesa",
    "servicio.abrir",
    "sesiones_caja.abrir",
    "stock.ajustar",
    "stock.registrar_entrada",
    "stock.registrar_salida",
    "stock.transferir",
    "sucursales.crear",
    "sucursales.editar",
    "sucursales.reactivar",
    "tarifas.crear",
    "tarifas.editar",
    "tarifas.reactivar",
    "tipos_de_empresa.editar",
    "tipos_de_habitacion.crear",
    "tipos_de_habitacion.editar",
    "tipos_de_habitacion.reactivar",
    "transformaciones.abrir",
    "turnos.configurar",
    "turnos.crear",
    "usuarios.asignar_rol",
    "usuarios.asignar_sucursales",
    "usuarios.editar_nombre",
    "usuarios.invitar",
    "variantes.editar",
    "ventas.configurar",
    "ventas_cargadas.administrar_conceptos",
    "ventas_cargadas.administrar_puntos_de_venta",
    "ventas_cargadas.cargar",
    "ventas_cargadas.corregir",
    "ventas_cargadas.importar",
    "ventas_cargadas.vincular_cobros",
    "vidrieras.administrar_cuentas_de_imagen",
    "vidrieras.administrar_portal",
    "vidrieras.crear",
    "vidrieras.editar",
    "vidrieras.marcar_disponibilidad",
    "vidrieras.ocultar_en_empresa",
    "vidrieras.publicar",
    "vidrieras.publicar_en_linea",
    "vidrieras.renovar_enlace",
  ],
  COMPLETA_CIERRA: [
    "armados.desactivar",
    "articulos.dejar_de_controlar",
    "cajas.desactivar",
    "camas.desactivar",
    "cobros.corregir_medio",
    "cobros.corregir_medio_de_otros",
    "comprobantes.descartar",
    "comprobantes.emitir",
    "comprobantes.emitir_ventas_impagas",
    "comprobantes.quitar_factura_t",
    "comprobantes.reintentar",
    "comprobantes_de_proveedor.anular",
    "comprobantes_de_proveedor.anular_pago",
    "comprobantes_de_proveedor.reemplazar",
    "conciliaciones.anular",
    "conciliaciones.conciliar",
    "consumos.anular",
    "conteos.aplicar",
    "conteos.cancelar",
    "conteos.registrar",
    "cuentas.anular",
    "cuentas.anular_linea",
    "cuentas.anular_mostrada",
    "cuentas.cerrar",
    "cuentas_de_cobro.desactivar",
    "datos_fiscales.confirmar",
    "declaraciones_de_total.registrar",
    "depositos.desactivar",
    "devoluciones_a_proveedor.anular",
    "diferencias_de_compra.resolver",
    "estadias.cambiar_destino_de_sena",
    "estadias.cancelar",
    "estadias.deshacer",
    "estadias.liquidar",
    "estadias.marcar_no_show",
    "estadias.marcar_no_show_anticipado",
    "estadias.registrar_salida",
    "gastos.anular",
    "gerencia.aceptar_traspaso",
    "gerencia.cancelar_traspaso",
    "gerencia.rechazar_traspaso",
    "habitaciones.dar_de_baja",
    "impresoras.desactivar",
    "jornadas.cancelar_auditoria",
    "jornadas.cerrar",
    "jornadas.iniciar_auditoria",
    "lotes.cambiar_calidad",
    "lotes.dejar_de_controlar",
    "medios_de_pago.desactivar",
    "mesas.desactivar",
    "movimientos_caja.anular",
    "movimientos_caja.anular_de_otros",
    "notas_de_credito.emitir",
    "notas_de_credito_de_proveedor.anular",
    "notas_de_debito_de_proveedor.anular",
    "ordenes_de_compra.anular",
    "ordenes_de_compra.cerrar",
    "para_revisar.marcar",
    "partes.anonimizar",
    "partes.desactivar",
    "pedidos_de_pago.anular",
    "presupuestos.anular",
    "presupuestos.emitir",
    "presupuestos.registrar_respuesta",
    "productos.desactivar",
    "puntos_de_venta.desactivar",
    "recepciones.anular",
    "recepciones.confirmar",
    "roles.archivar",
    "salon.cambiar_mesa",
    "salon.cancelar_reserva_de_mesa",
    "salon.cerrar_sin_consumo",
    "salon.dividir",
    "salon.unir",
    "series.resincronizar",
    "servicio.cerrar",
    "sesiones_caja.cancelar_cierre",
    "sesiones_caja.cancelar_cierre_de_otros",
    "sesiones_caja.cerrar",
    "sesiones_caja.cerrar_de_otros",
    "sesiones_caja.iniciar_cierre",
    "stock.anular",
    "sucursales.desactivar",
    "tarifas.pausar",
    "tickets.cobrar",
    "tickets.corregir",
    "tipos_de_habitacion.desactivar",
    "transformaciones.anular",
    "transformaciones.cancelar",
    "transformaciones.cerrar",
    "turnos.cancelar",
    "usuarios.apagar",
    "usuarios.reenviar_invitacion",
    "usuarios.revocar_invitacion",
    "ventas_cargadas.anular",
    "ventas_cargadas.completar",
    "vidrieras.retirar",
    "vidrieras.retirar_de_linea",
  ],
} as const;

describe("el efecto de cada acción (solo lectura, corrección 16)", () => {
  it("los efectos posibles son exactamente tres", () => {
    expect(EFECTOS_DE_ACCION).toEqual(["LECTURA", "CREA_AMPLIA", "COMPLETA_CIERRA"]);
  });

  it("tabla de efectos: qué acción de empresa mira, crea o amplía, o completa y cierra", () => {
    expect(accionesPorEfecto(CATALOGO_DE_MODULOS)).toEqual(EFECTOS_DE_EMPRESA);
  });

  it("toda acción tiene exactamente un efecto, y ninguna queda sin clasificar", () => {
    const clasificadas = Object.values(EFECTOS_DE_EMPRESA).flat().sort();
    const delCatalogo = Object.values(CATALOGO_DE_MODULOS)
      .flatMap((m) => Object.keys(m.acciones))
      .sort();
    expect(clasificadas).toEqual(delCatalogo);
    expect(new Set(clasificadas).size).toBe(delCatalogo.length);
  });

  it("accionesPorEfecto separa las acciones de un catálogo de prueba por su efecto", () => {
    expect(
      accionesPorEfecto({
        m: {
          acciones: {
            "z.crear": { efecto: "CREA_AMPLIA" },
            "a.crear": { efecto: "CREA_AMPLIA" },
            "m.ver": { efecto: "LECTURA" },
          },
        },
        n: { acciones: { "n.cerrar": { efecto: "COMPLETA_CIERRA" } } },
      }),
    ).toEqual({
      LECTURA: ["m.ver"],
      CREA_AMPLIA: ["a.crear", "z.crear"],
      COMPLETA_CIERRA: ["n.cerrar"],
    });
  });
});
