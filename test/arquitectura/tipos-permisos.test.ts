import { describe, expect, expectTypeOf, it } from "vitest";
import {
  CATALOGO_DE_MODULOS,
  type CatalogoComercial,
  type DefinicionDeAccion,
  type EfectoDeAccion,
  type ClaveAccion,
  type ClaveCapacidad,
  type ClaveModulo,
} from "../../src/capacidades/modulos/catalogo";
import {
  PERMISOS_DE_EMPRESA,
  REGLAS_DE_EMPRESA,
  type ReglasDeEmpresa,
} from "../../src/capacidades/permisos/empresa";
import { evaluarGuard, type MotivoDeRechazo } from "../../src/capacidades/permisos/guard";
import {
  CATALOGO_DE_PLATAFORMA,
  PERMISOS_DE_PLATAFORMA,
  REGLAS_DE_PLATAFORMA,
  type ClaveAccionDePlataforma,
  type ClaveCapacidadDePlataforma,
  type ClaveModuloDePlataforma,
  type ReglasDePlataforma,
  type RolDePlataforma,
} from "../../src/capacidades/permisos/plataforma";
import type { RolDeEmpresa } from "../../src/capacidades/permisos/roles";
import type { ContextoDePlataforma, ContextoOperativo } from "../../src/contexto/contexto";
import type { CargaDeAutorizacion } from "../../src/puertos/autorizacion";
import {
  type DECLARACIONES_DE_IDENTIDAD,
  crearCasosDeUsoDeIdentidad,
  type DeclaracionDeCaso,
} from "../../src/modulos/identidad/publico";

/**
 * P5: lo que NO debe compilar. Cada `@ts-expect-error` es una promesa del sistema de tipos: si el
 * compilador dejara de rechazar la línea, el propio `@ts-expect-error` fallaría en `npm run typecheck`
 * (que incluye `test/`). Nada de esto se ejecuta: son funciones que nadie llama.
 */

describe("tipos cerrados derivados del catálogo", () => {
  it("las claves salen del catálogo real", () => {
    expectTypeOf<ClaveModulo>().toEqualTypeOf<
      | "administracion"
      | "facturacion"
      | "catalogo"
      | "vidriera"
      | "stock"
      | "caja"
      | "cierre"
      | "ventas"
      | "comandas"
      | "salon"
      | "clientes"
      | "compras"
      | "cuenta_corriente"
      | "produccion"
      | "venta_sin_emision"
      | "reservas"
      | "presupuestos"
      | "turnos"
      | "consultas_de_alojamiento"
      | "abonos"
    >();
    expectTypeOf<ClaveAccion>().toEqualTypeOf<
      | "sesiones_caja.cerrar_de_otros"
      | "sesiones_caja.cancelar_cierre_de_otros"
      | "cobros.corregir_medio_de_otros"
      | "agenda.ver_todas"
      | "turnos.configurar"
      | "turnos.crear"
      | "turnos.cancelar"
      | "consultas.ver"
      | "consultas.atender"
      | "presupuestos.ver"
      | "presupuestos.preparar"
      | "presupuestos.ajustar_precio"
      | "presupuestos.configurar_documento"
      | "presupuestos.cambiar_datos_de_cobro"
      | "presupuestos.emitir"
      | "abonos.gestionar"
      | "presupuestos.registrar_respuesta"
      | "presupuestos.anular"
      | "motivos.administrar"
      | "para_revisar.ver"
      | "para_revisar.marcar"
      | "informe_de_anulaciones.ver"
      | "cortesias.dar"
      | "informe_de_cortesias.ver"
      | "usuarios.invitar"
      | "usuarios.reenviar_invitacion"
      | "usuarios.apagar"
      | "usuarios.ver"
      | "usuarios.asignar_sucursales"
      | "usuarios.editar_nombre"
      | "usuarios.revocar_invitacion"
      | "roles.ver"
      | "roles.crear"
      | "roles.editar"
      | "roles.archivar"
      | "usuarios.asignar_rol"
      | "sucursales.ver"
      | "sucursales.crear"
      | "sucursales.editar"
      | "sucursales.desactivar"
      | "sucursales.reactivar"
      | "gerencia.proponer_traspaso"
      | "gerencia.cancelar_traspaso"
      | "gerencia.ver_traspaso"
      | "gerencia.aceptar_traspaso"
      | "gerencia.rechazar_traspaso"
      | "modulos.ver"
      | "permisos.ver_propios"
      | "datos_fiscales.editar"
      | "datos_fiscales.confirmar"
      | "puntos_de_venta.crear"
      | "puntos_de_venta.editar"
      | "puntos_de_venta.activar"
      | "puntos_de_venta.desactivar"
      | "emisores.confirmar_regla"
      | "comprobantes.emitir"
      | "comprobantes.ver"
      | "comprobantes.quitar_factura_t"
      | "comprobantes.emitir_ventas_impagas"
      | "comprobantes.emitir_manual"
      | "notas_de_credito.emitir"
      | "comprobantes.descartar"
      | "comprobantes.reintentar"
      | "series.resincronizar"
      | "puntos_de_venta.cambiar_ambiente"
      | "certificados.gestionar"
      | "productos.ver"
      | "productos.crear"
      | "productos.editar"
      | "productos.reactivar"
      | "productos.cambiar_precio"
      | "productos.desactivar"
      | "opciones.editar"
      | "variantes.editar"
      | "vidrieras.ver"
      | "vidrieras.marcar_disponibilidad"
      | "vidrieras.ocultar_en_empresa"
      | "vidrieras.crear"
      | "vidrieras.editar"
      | "vidrieras.publicar"
      | "vidrieras.retirar"
      | "vidrieras.publicar_en_linea"
      | "vidrieras.renovar_enlace"
      | "vidrieras.retirar_de_linea"
      | "vidrieras.administrar_portal"
      | "vidrieras.administrar_cuentas_de_imagen"
      | "cuentas.anular_mostrada"
      | "stock.ver"
      | "stock.verificar_saldos"
      | "stock.ver_cobertura_de_consumo"
      | "costos.ver"
      | "stock.exportar"
      | "stock.registrar_entrada"
      | "stock.registrar_salida"
      | "stock.transferir"
      | "stock.ajustar"
      | "stock.anular"
      | "depositos.crear"
      | "depositos.editar"
      | "depositos.reactivar"
      | "depositos.desactivar"
      | "articulos.controlar"
      | "articulos.dejar_de_controlar"
      | "composiciones.editar"
      | "conteos.abrir"
      | "conteos.registrar"
      | "conteos.aplicar"
      | "conteos.cancelar"
      | "lotes.ver"
      | "lotes.controlar"
      | "lotes.dejar_de_controlar"
      | "lotes.cambiar_calidad"
      | "lotes.corregir"
      | "lotes.reasignar"
      | "transformaciones.ver"
      | "transformaciones.abrir"
      | "transformaciones.cerrar"
      | "transformaciones.cancelar"
      | "transformaciones.anular"
      | "cajas.ver"
      | "cajas.exportar"
      | "cajas.crear"
      | "cajas.editar"
      | "cajas.reactivar"
      | "cajas.desactivar"
      | "medios_de_pago.crear"
      | "medios_de_pago.editar"
      | "medios_de_pago.reactivar"
      | "medios_de_pago.desactivar"
      | "cuentas_de_cobro.crear"
      | "cuentas_de_cobro.editar"
      | "cuentas_de_cobro.reactivar"
      | "cuentas_de_cobro.desactivar"
      | "sesiones_caja.abrir"
      | "sesiones_caja.iniciar_cierre"
      | "sesiones_caja.cancelar_cierre"
      | "sesiones_caja.cerrar"
      | "movimientos_caja.registrar_manual"
      | "movimientos_caja.ajustar"
      | "movimientos_caja.anular"
      | "movimientos_caja.anular_de_otros"
      | "cobros.corregir_medio"
      | "declaraciones_de_total.registrar"
      | "salidas_de_dinero.registrar"
      | "devoluciones.registrar"
      | "devoluciones.registrar_sin_nota_de_credito"
      | "ingresos_de_dinero.registrar"
      | "caja_fuerte.ver"
      | "caja_fuerte.traspasar"
      | "caja_fuerte.administrar"
      | "jornadas.ver"
      | "jornadas.iniciar_auditoria"
      | "jornadas.cancelar_auditoria"
      | "jornadas.cerrar"
      | "ventas.ver"
      | "ventas.configurar"
      | "cuentas.abrir"
      | "cuentas.agregar_linea"
      | "cuentas.cerrar"
      | "cuentas.anular_linea"
      | "cuentas.anular"
      | "servicio.ver"
      | "servicio.abrir"
      | "servicio.cerrar"
      | "comandas.ver"
      | "comandas.enviar"
      | "impresiones.imprimir"
      | "impresiones.reimprimir"
      | "impresoras.ver"
      | "impresoras.crear"
      | "impresoras.editar"
      | "impresoras.desactivar"
      | "mesas.ver"
      | "mesas.crear"
      | "mesas.editar"
      | "mesas.reactivar"
      | "mesas.desactivar"
      | "salon.cambiar_mesa"
      | "salon.unir"
      | "salon.dividir"
      | "salon.cerrar_sin_consumo"
      | "salon.reservar_mesa"
      | "salon.cancelar_reserva_de_mesa"
      | "salon.configurar_reservas_de_mesa"
      | "tickets.cobrar"
      | "tickets.corregir"
      | "cuenta_corriente.ver"
      | "cuenta_corriente.administrar"
      | "cuenta_corriente.cargar_a_cuenta"
      | "cuenta_corriente.aprobar_exceso"
      | "cuenta_corriente.consultar_al_vender"
      | "cuenta_corriente.cobrar_a_cuenta"
      | "cuenta_corriente.aplicar_saldo_a_favor"
      | "cuenta_corriente.deshacer_saldo_a_favor"
      | "cuenta_corriente.anular_cobranza_a_cuenta"
      | "cuenta_corriente.deshacer_sena_aplicada"
      | "cuenta_corriente.compensar"
      | "cuenta_corriente.cargar_saldo_inicial"
      | "partes.ver"
      | "partes.crear"
      | "partes.editar"
      | "partes.cambiar_roles"
      | "partes.vincular_contacto"
      | "partes.desvincular_contacto"
      | "partes.desactivar"
      | "partes.reactivar"
      | "partes.anonimizar"
      | "proveedores.editar_ficha"
      | "proveedores.pedir_ficha"
      | "recepciones.ver"
      | "recepciones.registrar"
      | "recepciones.anular"
      | "recepciones.confirmar"
      | "conciliaciones.ver"
      | "comprobantes_de_proveedor.anular"
      | "conciliaciones.conciliar"
      | "conciliaciones.anular"
      | "ordenes_de_compra.ver"
      | "ordenes_de_compra.crear"
      | "ordenes_de_compra.pedir"
      | "ordenes_de_compra.cerrar"
      | "ordenes_de_compra.anular"
      | "devoluciones_a_proveedor.ver"
      | "devoluciones_a_proveedor.registrar"
      | "devoluciones_a_proveedor.anular"
      | "notas_de_credito_de_proveedor.ver"
      | "notas_de_debito_de_proveedor.ver"
      | "notas_de_credito_de_proveedor.registrar"
      | "notas_de_debito_de_proveedor.registrar"
      | "notas_de_credito_de_proveedor.anular"
      | "notas_de_debito_de_proveedor.anular"
      | "diferencias_de_compra.ver"
      | "diferencias_de_compra.resolver"
      | "comprobantes_de_proveedor.ver"
      | "comprobantes_de_proveedor.registrar"
      | "comprobantes_de_proveedor.pagar"
      | "comprobantes_de_proveedor.anular_pago"
      | "comprobantes_de_proveedor.reemplazar"
      | "compras.configurar"
      | "compras.configurar_tolerancias"
      | "compras.corregir"
      | "compras.exportar"
      | "rubros_de_gasto.administrar"
      | "rubros_de_gasto.ver"
      | "gastos.ver"
      | "gastos.registrar"
      | "gastos.anular"
      | "gastos.ajustar_imputacion"
      | "cuenta_de_proveedor.ajustar"
      | "pedidos_de_pago.enviar"
      | "pedidos_de_pago.ver"
      | "pedidos_de_pago.anular"
      | "pedidos_de_pago.configurar"
      | "cuentas_bancarias.gestionar"
      | "ventas_cargadas.ver"
      | "ventas_cargadas.cargar"
      | "ventas_cargadas.completar"
      | "ventas_cargadas.vincular_cobros"
      | "ventas_cargadas.corregir"
      | "ventas_cargadas.anular"
      | "ventas_cargadas.importar"
      | "ventas_cargadas.exportar"
      | "ventas_cargadas.administrar_conceptos"
      | "ventas_cargadas.administrar_puntos_de_venta"
      | "tipos_de_empresa.editar"
      | "tipos_de_habitacion.ver"
      | "tipos_de_habitacion.crear"
      | "tipos_de_habitacion.editar"
      | "tipos_de_habitacion.desactivar"
      | "tipos_de_habitacion.reactivar"
      | "habitaciones.ver"
      | "habitaciones.crear"
      | "habitaciones.editar"
      | "habitaciones.dar_de_baja"
      | "habitaciones.reactivar"
      | "bloqueos.ver"
      | "bloqueos.crear"
      | "bloqueos.levantar"
      | "estadias.ver"
      | "estadias.crear"
      | "estadias.editar"
      | "estadias.reprogramar"
      | "estadias.registrar_entrada"
      | "estadias.cancelar"
      | "estadias.registrar_salida"
      | "estadias.marcar_no_show"
      | "estadias.marcar_no_show_anticipado"
      | "estadias.deshacer"
      | "estadias.cambiar_destino_de_sena"
      | "estadias.configurar_cancelacion"
      | "armados.ver"
      | "camas.ver"
      | "armados.crear"
      | "armados.editar"
      | "armados.desactivar"
      | "armados.reactivar"
      | "camas.crear"
      | "camas.editar"
      | "camas.desactivar"
      | "camas.reactivar"
      | "tarifas.ver"
      | "tarifas.crear"
      | "tarifas.editar"
      | "tarifas.pausar"
      | "tarifas.reactivar"
      | "estadias.pactar_precio"
      | "estadias.ajustar_precio"
      | "estadias.dar_cortesia"
      | "folios.ver"
      | "folios.abrir"
      | "estadias.liquidar"
      | "estadias.cargar_consumo"
      | "estadias.cambiar_importe_al_cargar"
      | "estadias.habilitar_consumos"
      | "consumos.anular"
      | "reservas.registrar_cobro"
      | "reservas.configurar_cobro_de_senas"
      | "caja.configurar"
    >();
    // Hoy ninguna acción exige una capacidad de sucursal.
    expectTypeOf<ClaveCapacidad>().toEqualTypeOf<never>();
    expectTypeOf<RolDeEmpresa>().toEqualTypeOf<"GERENTE" | "ADMINISTRADOR" | "OPERADOR">();
  });

  it("una acción que no existe en el catálogo no compila", () => {
    const datos = {
      rol: "GERENTE",
      modulosActivos: new Set<ClaveModulo>(["administracion"]),
      capacidadesDeSucursal: null,
    } as const;
    const noSeEjecuta = () => {
      // @ts-expect-error la acción "gestion_usuarios" (el nombre viejo, sin granularidad) no existe
      evaluarGuard(REGLAS_DE_EMPRESA, "gestion_usuarios", datos);
      // @ts-expect-error tampoco una acción inventada
      evaluarGuard(REGLAS_DE_EMPRESA, "usuarios.borrar_todo", datos);
    };
    expect(noSeEjecuta).toBeTypeOf("function");
  });

  it("una matriz a la que le falta una acción, o le sobra una, o trae un rol inexistente, no compila", () => {
    const matriz = (permisos: ReglasDeEmpresa["permisos"]) => permisos;
    const sinUnaAccion: Omit<typeof PERMISOS_DE_EMPRESA, "usuarios.apagar"> = PERMISOS_DE_EMPRESA;
    const faltaUna = () =>
      // @ts-expect-error falta "usuarios.apagar"
      matriz(sinUnaAccion);
    const faltanLasNuevas = () =>
      // @ts-expect-error faltan todas las acciones que sumó H6
      matriz({
        "usuarios.invitar": ["GERENTE"],
        "usuarios.reenviar_invitacion": ["GERENTE"],
        "usuarios.apagar": ["GERENTE"],
      });
    const conAccionDeMas = () =>
      matriz({
        ...PERMISOS_DE_EMPRESA,
        // @ts-expect-error esa acción no existe en el catálogo
        "usuarios.borrar_todo": ["GERENTE"],
      });
    const conRolInexistente = () =>
      matriz({
        ...PERMISOS_DE_EMPRESA,
        // @ts-expect-error "SUPERVISOR" no es un rol de empresa
        "usuarios.apagar": ["SUPERVISOR"],
      });
    expect([faltaUna, faltanLasNuevas, conAccionDeMas, conRolInexistente]).toHaveLength(4);
  });

  it("un módulo del catálogo con una forma incompleta no compila", () => {
    // @ts-expect-error al módulo le faltan estado, obligatorio, requiere, etc.
    const incompleto: CatalogoComercial = { sin_ficha: { acciones: {} } };
    expect(incompleto).toBeDefined();
    expect(Object.keys(CATALOGO_DE_MODULOS)).toEqual([
      "administracion",
      "facturacion",
      "catalogo",
      "vidriera",
      "stock",
      "caja",
      "cierre",
      "ventas",
      "comandas",
      "salon",
      "clientes",
      "compras",
      "cuenta_corriente",
      "produccion",
      "venta_sin_emision",
      "reservas",
      "turnos",
      "consultas_de_alojamiento",
      "presupuestos",
      "abonos",
    ]);
  });
});

describe("la carga de autorización solo acepta el contexto operativo", () => {
  it("un contexto de plataforma, de grupo, de trabajos o de invitación no compila", () => {
    const noSeEjecuta = async (
      carga: CargaDeAutorizacion,
      operativo: ContextoOperativo,
      plataforma: ContextoDePlataforma,
    ) => {
      await carga.delActor(operativo);
      // @ts-expect-error un administrador de plataforma no es un actor de empresa
      await carga.delActor(plataforma);
      // @ts-expect-error ni el cron de trabajos
      await carga.delActor({ tipo: "TRABAJOS", ahora: new Date(0) });
    };
    expect(noSeEjecuta).toBeTypeOf("function");
  });
});

describe("los casos de uso deben estar declarados", () => {
  type Casos = ReturnType<typeof crearCasosDeUsoDeIdentidad>;

  it("los casos de uso y sus declaraciones son exactamente los mismos", () => {
    expectTypeOf<keyof Casos>().toEqualTypeOf<keyof typeof DECLARACIONES_DE_IDENTIDAD>();
  });

  it("un caso de uso sin declarar, o una declaración sin caso de uso, no compila (el patrón de casos-de-uso.ts)", () => {
    const exacto = (casos: Record<keyof typeof DECLARACIONES_DE_IDENTIDAD, unknown>) => casos;
    const sinDeclarar = () =>
      exacto({
        aceptarInvitacion: 1,
        invitarUsuario: 1,
        apagarMembresia: 1,
        reenviarInvitacion: 1,
        revocarInvitacion: 1,
        asignarSucursales: 1,
        proponerTraspaso: 1,
        cancelarTraspaso: 1,
        aceptarTraspaso: 1,
        rechazarTraspaso: 1,
        // @ts-expect-error un caso de uso nuevo sin entrada en DECLARACIONES
        nuevoCaso: 1,
      });
    const sinCaso = () =>
      // @ts-expect-error una declaración sin caso de uso (faltan todos menos tres)
      exacto({ aceptarInvitacion: 1, invitarUsuario: 1, apagarMembresia: 1 });
    expect([sinDeclarar, sinCaso]).toHaveLength(2);
  });

  it("una declaración con una acción que no existe, o ni acción ni motivo, no compila", () => {
    // @ts-expect-error esa acción no existe en el catálogo
    const inventada: DeclaracionDeCaso = { accion: "usuarios.borrar_todo" };
    // @ts-expect-error ni acción ni motivo de no pasar por el guard
    const vacia: DeclaracionDeCaso = {};
    expect([inventada, vacia]).toHaveLength(2);
  });

  it("sin `reglas` el guard no tiene con qué autorizar: no compila", () => {
    const noSeEjecuta = (dependencias: Parameters<typeof crearCasosDeUsoDeIdentidad>[0]) => {
      const { transacciones, tokens } = dependencias;
      // @ts-expect-error falta `reglas`
      return crearCasosDeUsoDeIdentidad({ transacciones, tokens });
    };
    expect(noSeEjecuta).toBeTypeOf("function");
  });
});

describe("H5 P1: los tipos de plataforma salen de su catálogo y no se mezclan con los de empresa", () => {
  it("las claves y los roles de plataforma son exactamente estos", () => {
    expectTypeOf<ClaveModuloDePlataforma>().toEqualTypeOf<"plataforma">();
    expectTypeOf<ClaveAccionDePlataforma>().toEqualTypeOf<
      | "tenants.ver"
      | "empresas.ver"
      | "invitaciones.ver"
      | "trabajos.ver_fallidos"
      | "auditoria.ver"
      | "configuracion.ver"
      | "soporte.buscar_referencia"
      | "soporte.explicar"
      | "altas.reenviar_invitacion"
      | "altas.revocar_invitacion"
      | "empresas.alta"
      | "altas.cancelar"
      | "tenants.suspender"
      | "tenants.reactivar"
      | "empresas.suspender"
      | "empresas.reactivar"
      | "personas.suspender"
      | "personas.reactivar"
      | "marcas.ver"
      | "planes.ver"
      | "marcas.crear"
      | "marcas.editar_borrador"
      | "marcas.confirmar_version"
      | "dominios.agregar"
      | "dominios.retirar"
      | "dominios.verificar"
      | "dominios.activar"
      | "dominios.desactivar"
      | "planes.crear"
      | "planes.editar_borrador"
      | "planes.publicar_version"
      | "planes.asignar"
      | "politica_de_plan.definir"
      | "planes.arrepentir"
      | "perillas.ajustar"
      | "perfiles.publicar"
      | "perfiles.asignar"
      | "modulos_de_empresa.activar"
      | "modulos_de_empresa.desactivar"
      | "listas.ver"
      | "listas.editar"
      | "dominios.ver"
      | "tope_de_consumidor_final.cargar"
    >();
    expectTypeOf<ClaveCapacidadDePlataforma>().toEqualTypeOf<never>();
    expectTypeOf<RolDePlataforma>().toEqualTypeOf<"ADMIN" | "SOPORTE">();
  });

  it("el rol de plataforma y el de empresa son tipos distintos y disjuntos", () => {
    expectTypeOf<RolDePlataforma>().not.toMatchTypeOf<RolDeEmpresa>();
    expectTypeOf<RolDeEmpresa>().not.toMatchTypeOf<RolDePlataforma>();
    expectTypeOf<Extract<RolDePlataforma, RolDeEmpresa>>().toEqualTypeOf<never>();
    expectTypeOf<Extract<ClaveAccionDePlataforma, ClaveAccion>>().toEqualTypeOf<never>();
  });

  it("una acción de plataforma en el guard de empresa no compila, y una de empresa en el de plataforma tampoco", () => {
    const datosDeEmpresa = {
      rol: "GERENTE",
      modulosActivos: new Set<ClaveModulo>(["administracion"]),
      capacidadesDeSucursal: null,
    } as const;
    const datosDePlataforma = {
      rol: "ADMIN",
      modulosActivos: new Set<ClaveModuloDePlataforma>(["plataforma"]),
      capacidadesDeSucursal: null,
    } as const;
    const noSeEjecuta = () => {
      // @ts-expect-error "empresas.alta" es una acción de plataforma, no de empresa
      evaluarGuard(REGLAS_DE_EMPRESA, "empresas.alta", datosDeEmpresa);
      // @ts-expect-error "usuarios.invitar" es una acción de empresa, no de plataforma
      evaluarGuard(REGLAS_DE_PLATAFORMA, "usuarios.invitar", datosDePlataforma);
      // Las propias sí compilan.
      evaluarGuard(REGLAS_DE_EMPRESA, "usuarios.invitar", datosDeEmpresa);
      evaluarGuard(REGLAS_DE_PLATAFORMA, "empresas.alta", datosDePlataforma);
    };
    expect(noSeEjecuta).toBeTypeOf("function");
  });

  it("un rol de plataforma en el guard de empresa no compila, y uno de empresa en el de plataforma tampoco", () => {
    const noSeEjecuta = () => {
      evaluarGuard(REGLAS_DE_EMPRESA, "usuarios.invitar", {
        // @ts-expect-error "SOPORTE" no es un rol de empresa
        rol: "SOPORTE",
        modulosActivos: new Set<ClaveModulo>(["administracion"]),
        capacidadesDeSucursal: null,
      });
      evaluarGuard(REGLAS_DE_PLATAFORMA, "empresas.alta", {
        // @ts-expect-error "GERENTE" no es un rol de plataforma
        rol: "GERENTE",
        modulosActivos: new Set<ClaveModuloDePlataforma>(["plataforma"]),
        capacidadesDeSucursal: null,
      });
      evaluarGuard(REGLAS_DE_PLATAFORMA, "empresas.alta", {
        // @ts-expect-error tampoco un texto cualquiera
        rol: "SUPERUSUARIO",
        modulosActivos: new Set<ClaveModuloDePlataforma>(["plataforma"]),
        capacidadesDeSucursal: null,
      });
    };
    expect(noSeEjecuta).toBeTypeOf("function");
  });

  it("los módulos activos de empresa no sirven para el guard de plataforma", () => {
    const noSeEjecuta = () =>
      evaluarGuard(REGLAS_DE_PLATAFORMA, "empresas.alta", {
        rol: "ADMIN",
        // @ts-expect-error "administracion" no es un módulo de plataforma
        modulosActivos: new Set<ClaveModulo>(["administracion"]),
        capacidadesDeSucursal: null,
      });
    expect(noSeEjecuta).toBeTypeOf("function");
  });

  it("una matriz de plataforma a la que le falta una acción, le sobra una o trae un rol inexistente, no compila", () => {
    const matriz = (permisos: ReglasDePlataforma["permisos"]) => permisos;
    const sinUnaAccion: Omit<typeof PERMISOS_DE_PLATAFORMA, "empresas.alta"> =
      PERMISOS_DE_PLATAFORMA;
    const faltaUna = () =>
      // @ts-expect-error falta "empresas.alta"
      matriz(sinUnaAccion);
    const conAccionDeMas = () =>
      matriz({
        ...PERMISOS_DE_PLATAFORMA,
        // @ts-expect-error esa acción no existe en el catálogo de plataforma
        "empresas.borrar_todo": ["ADMIN"],
      });
    const conRolDeEmpresa = () =>
      matriz({
        ...PERMISOS_DE_PLATAFORMA,
        // @ts-expect-error "GERENTE" no es un rol de plataforma
        "empresas.alta": ["GERENTE"],
      });
    const conRolInexistente = () =>
      matriz({
        ...PERMISOS_DE_PLATAFORMA,
        // @ts-expect-error "SUPERADMIN" no es un rol de plataforma
        "empresas.alta": ["SUPERADMIN"],
      });
    expect([faltaUna, conAccionDeMas, conRolDeEmpresa, conRolInexistente]).toHaveLength(4);
  });

  it("un módulo de plataforma con una forma incompleta no compila", () => {
    // @ts-expect-error al módulo le faltan estado, obligatorio, requiere, etc.
    const incompleto: CatalogoComercial = { plataforma: { acciones: {} } };
    expect(incompleto).toBeDefined();
    expect(Object.keys(CATALOGO_DE_PLATAFORMA)).toEqual(["plataforma"]);
  });
});

describe("solo lectura (corrección 16): toda acción declara su efecto", () => {
  it("los motivos del guard son exactamente estos cinco", () => {
    expectTypeOf<MotivoDeRechazo>().toEqualTypeOf<
      | "MODULO_EN_DESARROLLO"
      | "MODULO_NO_ACTIVO"
      | "MODULO_EN_SOLO_LECTURA"
      | "SIN_CAPACIDAD"
      | "SIN_PERMISO"
    >();
  });

  it("los efectos posibles son exactamente tres", () => {
    expectTypeOf<EfectoDeAccion>().toEqualTypeOf<"LECTURA" | "CREA_AMPLIA" | "COMPLETA_CIERRA">();
  });

  it("el efecto de cada acción real queda como literal, no como texto cualquiera", () => {
    const empresa = CATALOGO_DE_MODULOS.administracion.acciones;
    expectTypeOf(empresa["usuarios.invitar"].efecto).toEqualTypeOf<"CREA_AMPLIA">();
    expectTypeOf(empresa["usuarios.apagar"].efecto).toEqualTypeOf<"COMPLETA_CIERRA">();
    expectTypeOf(empresa["usuarios.ver"].efecto).toEqualTypeOf<"LECTURA">();
    const plataforma = CATALOGO_DE_PLATAFORMA.plataforma.acciones;
    expectTypeOf(plataforma["empresas.alta"].efecto).toEqualTypeOf<"CREA_AMPLIA">();
    expectTypeOf(plataforma["empresas.suspender"].efecto).toEqualTypeOf<"COMPLETA_CIERRA">();
    expectTypeOf(plataforma["empresas.ver"].efecto).toEqualTypeOf<"LECTURA">();
  });

  it("una acción sin efecto, o con un efecto inexistente, no compila", () => {
    // @ts-expect-error falta `efecto`: una acción nueva no puede quedar sin clasificar
    const sinEfecto: DefinicionDeAccion = { capacidad: null };
    // @ts-expect-error "ESCRITURA" no es un efecto (el viejo booleano de lectura tampoco)
    const inventado: DefinicionDeAccion = { capacidad: null, efecto: "ESCRITURA" };
    // @ts-expect-error el booleano `lectura` que reemplaza `efecto` ya no existe
    const booleano: DefinicionDeAccion = { capacidad: null, lectura: true };
    expect([sinEfecto, inventado, booleano]).toHaveLength(3);
  });

  it("un módulo del catálogo con una acción sin efecto no compila", () => {
    const base = {
      estado: "disponible",
      obligatorio: false,
      requiere: [],
      usaSiExiste: [],
      datosRequeridos: [],
      implementadoPor: [],
    } as const;
    const catalogo: CatalogoComercial = {
      completo: { ...base, acciones: { "completo.ver": { capacidad: null, efecto: "LECTURA" } } },
      incompleto: {
        ...base,
        // @ts-expect-error la acción "incompleto.ver" no declara su efecto
        acciones: { "incompleto.ver": { capacidad: null } },
      },
    };
    expect(Object.keys(catalogo)).toEqual(["completo", "incompleto"]);
  });

  it("el guard acepta como solo lectura únicamente módulos del catálogo", () => {
    const noSeEjecuta = () => {
      evaluarGuard(REGLAS_DE_EMPRESA, "usuarios.invitar", {
        rol: "GERENTE",
        modulosActivos: new Set<ClaveModulo>(["administracion"]),
        modulosEnSoloLectura: new Set<ClaveModulo>(["administracion"]),
        capacidadesDeSucursal: null,
      });
      evaluarGuard(REGLAS_DE_EMPRESA, "usuarios.invitar", {
        rol: "GERENTE",
        modulosActivos: new Set<ClaveModulo>(["administracion"]),
        // @ts-expect-error "plataforma" no es un módulo de empresa
        modulosEnSoloLectura: new Set<ClaveModuloDePlataforma>(["plataforma"]),
        capacidadesDeSucursal: null,
      });
    };
    expect(noSeEjecuta).toBeTypeOf("function");
  });
});
