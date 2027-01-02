import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { firmarCarga } from "../../src/adaptadores/postgres/contexto-firmado";
import { cuitDesdeTexto } from "../../src/primitivas/identificacion-fiscal/cuit";
import type { EstadoDeEmpresa } from "../../src/contexto/estados";
import { crearBaseAparte, cuitUnico } from "./entorno";
import {
  COLUMNAS_DE_EMPRESAS,
  ERRORES_DE_EMPRESAS_POR_RESTRICCION,
  TRANSICIONES_DE_EMPRESA,
} from "../../src/modulos/empresas/publico";
import {
  COLUMNAS_DE_TENANT,
  ERRORES_DE_TENANT_POR_RESTRICCION,
} from "../../src/modulos/tenants/publico";

const base = inject("baseDePruebas");

const ROLES = [
  "pedernal_app",
  "pedernal_grupo",
  "pedernal_trabajos",
  "pedernal_plataforma",
] as const;
const TABLAS_DE_NEGOCIO = [
  "instalacion",
  "tenant",
  "empresa",
  "sucursal",
  "persona",
  "membresia_tenant",
  "auditoria_empresa",
  "auditoria_plataforma",
  "auditoria_acceso_grupo",
  "trabajo",
  // H3 (0002_identidad)
  "membresia",
  "asignacion_sucursal",
  "invitacion",
  "invitacion_empresa",
  "invitacion_sucursal",
  // H5 plataforma (0004_plataforma)
  "admin_plataforma",
  "idempotencia_plataforma",
  "referencia_de_error",
  // H6 administración (0005_administracion)
  "traspaso_gerencia",
  // H7 fiscal (0006_fiscal)
  "provincia",
  "emisor",
  "domicilio",
  "datos_fiscales",
  "regla_emisor",
  "punto_de_venta",
  "serie_comprobante",
  // Marcas y planes (0007_marcas_y_planes)
  "marca",
  "dominio",
  "plan",
  "version_de_plan",
  "version_de_marca",
  "plan_de_tenant",
  // 0089 (política de cambio de plan)
  "politica_de_cambio_de_plan",
  "condiciones_de_cambio_de_plan",
  "arrepentimiento_de_plan",
  "ajuste_de_perilla",
  "perfil_de_rubro", // 0450
  "perfil_de_empresa", // 0450
  "modulo_de_empresa",
  "nivel_de_control",
  // Alta por solicitud (migración de captación)
  "solicitud_de_alta",
  "limite_de_captacion",
  // Consultas de alojamiento (0490)
  "consulta",
  "limite_de_consulta",
  // Facturación (0009_facturacion)
  "comprobante",
  "comprobante_linea",
  "comprobante_alicuota",
  "certificado_arca",
  "acceso_arca",
  "intento_arca",
  // Catálogo (0025_catalogo)
  "unidad_de_medida",
  "seccion_de_vidriera",
  "nodo_de_clasificacion", // 0045
  "clasificacion_de_producto", // 0046
  // Permisos configurables (0094, T1 de H4b)
  "plantilla_de_rol",
  "version_de_plantilla",
  "piso_de_plataforma",
  "accion_introducida",
  "rol_de_empresa",
  "version_de_rol",
  "rubro_de_gasto", // 0129
  "imputacion_de_comprobante", // 0129
  "ajuste_de_imputacion", // 0132
  "imputacion_de_ajuste", // 0132
  "pago_a_proveedor", // 0133
  "medio_de_pago_a_proveedor", // 0133
  "subida_de_archivo", // 0195
  "archivo_adjunto", // 0195
  "destinatario_de_pedidos", // 0196
  "pedido_de_pago", // 0196
  "pedido_de_pago_factura", // 0196
  "pedido_de_pago_archivo", // 0196
  "envio_de_pedido", // 0196
  "envio_por_otro_medio", // 0336
  "respuesta_de_pedido", // 0206
  "cierre_de_pedido", // 0207
  "correo_sin_pedido", // 0280
  "adjunto_de_respuesta", // 0280
  "revision_de_adjuntos", // 0280
  "cuenta_bancaria_del_proveedor", // 0281
  "confirmacion_de_cuenta", // 0281
  "confirmacion_fiscal_de_comprobante", // 0335
  "problema_de_cuenta", // 0281
  "contacto_anterior_de_parte", // 0281
  "pedido_cuenta", // 0281
  "pago_cuenta", // 0281
  "rebote_de_pedido", // 0281
  "reenvio_de_pedido", // 0281
  "envio_de_aviso", // 0281
  "respuesta_de_pago_sobre_pedido", // 0281
  "respuesta_de_pago_a_cuenta_sobre_pedido", // 0281
  "respuesta_de_aplicacion_sobre_pedido", // 0282
  "aviso_de_cambio", // 0281
  "devolucion_cubierta_por_nota", // 0221
  "devolucion_sin_nota_de_credito", // 0197
  "nota_de_credito_aplicada_a_cuenta", // 0199
  "factura_cargada_a_cuenta", // 0209
  "compensacion_de_saldo", // 0211
  "saldo_inicial_del_cliente", // 0277
  "huella_de_email_de_admin", // 0138
  "retencion_de_pago", // 0133
  "dato_de_retencion", // 0133
  "reintegro_de_proveedor", // 0136
  "medio_de_reintegro", // 0136
  "producto",
  "grupo_de_elecciones",
  "opcion",
  "version_de_opcion",
  "ficha_de_opcion", // 0126
  "consumo_de_opcion",
  "precio_de_venta",
  "copia_de_opciones",
  // La carta pública y el botón «Ocultar» (0043_carta_publica)
  "vidriera_publica",
  "disponibilidad_de_producto",
  "conjunto_en_la_vidriera", // 0212 (el interruptor «Sale en la carta» de una promoción)
  // La identidad de la carta: el color de la empresa para sus cartas (0077_identidad_de_la_carta)
  "identidad_de_vidriera_de_empresa",
  // Las cuentas del proveedor de imágenes que cada empresa declara (0102_cuentas_de_imagen_declaradas)
  "cuenta_de_imagen_declarada",
  // El portal de la vidriera (0078_portal_de_la_empresa)
  "portal_de_empresa",
  "portal_tarjeta",
  "portal_zona",
  // Familias de productos (0079, 0080 y 0081)
  "familia_de_producto",
  "miembro_de_familia",
  "aplicacion_de_precio_de_familia",
  "lugar_en_vidriera_de_producto",
  // Cierre del día (0026_cierre)
  "jornada_de_sucursal",
  "control_de_jornada_cerrada",
  // El servicio de la sucursal (0119, SAL-SRV)
  "servicio_de_sucursal",
  // Caja y cobros (0027_caja): `valor_de_lista` es la única tabla GLOBAL de negocio con escritura de la plataforma (sin `empresa_id`)
  "caja",
  "medio_de_pago",
  "cuenta_de_cobro",
  "sesion_caja",
  "movimiento_caja",
  "movimiento_de_dinero", // 0091
  "caja_fuerte", // 0215
  "movimiento_de_caja_fuerte", // 0215
  // Libro de saldos por parte (0092): `clase_de_asiento` es global y sembrada (sin `empresa_id`); los cuatro `saldo_*` los escribe solo un disparador
  "clase_de_asiento",
  "asiento_de_saldo",
  "distribucion_de_asiento",
  "imputacion_de_saldo",
  "saldo_de_asiento",
  "saldo_de_imputacion",
  "saldo_de_parte",
  "saldo_de_parte_por_centro_de_costo",
  "salida_de_dinero_con_gasto", // 0135
  "salida_marcada", // 0135
  "cuenta_del_cliente", // 0106
  "cobro",
  "arqueo_caja",
  "arqueo_billete",
  "valor_de_lista",
  "correccion_de_medio",
  "declaracion_de_total",
  "conforme_de_jornada",
  "cierre_de_caja_de_jornada",
  "conciliacion_de_jornada",
  "conciliacion_de_cobro_por_origen",
  // Ventas (0028_ventas)
  "cuenta_consumo",
  "linea_cuenta",
  "linea_cuenta_opcion",
  "numerador_ticket",
  "ticket",
  "ticket_ejemplar",
  "ejemplar_grupo",
  "ejemplar_linea",
  "cobranza_de_ticket",
  "aplicacion_de_cobro",
  "ticket_correccion",
  // Salón y comandas (0038_salon)
  "mesa",
  "mesa_celda",
  "union_de_mesas",
  "ocupacion_de_mesa", // 0128
  "linea_unida",
  "division_de_cuenta",
  "parte_de_division",
  "linea_copiada",
  "contador_de_envios",
  "envio_de_comanda",
  "renglon_de_envio",
  "linea_de_comanda",
  "aviso_de_anulacion",
  "anulacion_posterior", // 0260
  "cuenta_mostrada", // 0261
  "revision_de_excepcion", // 0274
  "precuenta", // 0261
  "impresora",
  "trabajo_de_impresion",
  "intento_de_impresion",
  // Stock (0030_stock): `motivo_de_movimiento` es global y sembrada (sin `empresa_id`)
  "deposito",
  "articulo_de_stock",
  "motivo_de_movimiento",
  "movimiento_de_stock",
  "renglon_de_movimiento",
  "saldo_de_stock",
  "conteo_fisico",
  "conteo_registro",
  "composicion",
  "componente_de_composicion",
  // Stock, conteo con hora (0042): `motivo_de_diferencia` es global y sembrada (sin `empresa_id`)
  "motivo_de_diferencia",
  "conteo_diferencia",
  "conteo_marca",
  // Motivos por empresa (0290): `motivo_tipo` es el catálogo global del sistema (sin `empresa_id`)
  "motivo_tipo",
  "motivo",
  // Stock, costos (0031_stock_costos)
  "costo_de_articulo",
  "costo_de_renglon",
  // Lotes, calidad y órdenes de producción (0032_lotes_y_recetas y 0033_produccion)
  "calidad_de_lote",
  "contador_de_ordenes",
  "control_de_lote",
  "lote",
  "orden_de_produccion",
  "reasignacion_de_lote",
  "renglon_de_lote",
  "renglon_de_orden",
  "saldo_de_lote",
  // PRO-1 (0145): la conciliación de una tanda al reponer
  "conciliacion_de_tanda",
  // Facturación de tickets (0029_facturacion)
  "documento_de_ticket",
  // Clientes y proveedores (0034_clientes) y compras (0037_compras); `presentacion_de_producto` es del catálogo y vive en 0037
  "asignacion_de_conciliacion",
  "comprobante_de_la_ficha",
  "comprobante_de_proveedor",
  "conciliacion",
  "configuracion_de_compras",
  "correccion_de_compra",
  "correccion_de_lo_recibido",
  "medio_de_un_pago",
  "ficha_de_compra_del_proveedor",
  "importe_por_alicuota",
  "linea_de_comprobante",
  "linea_de_recepcion",
  "oferta_de_proveedor",
  "pago_de_comprobante",
  "parte",
  "parte_rol",
  "parte_vinculo",
  "pedido_de_ficha",
  "presentacion_de_producto",
  "punto_de_venta_de_la_ficha",
  "recepcion",
  "entrada_de_linea_de_recepcion",
  "inspeccion_de_linea_de_recepcion",
  "linea_de_orden",
  "linea_de_recepcion_de_orden",
  "orden_de_compra",
  "saldo_de_linea_de_orden",
  "diferencia_de_compra",
  "diferencia_de_jornada_cerrada", // 0152
  "tope_de_consumidor_final", // 0153
  "punto_de_venta_externo", // 0154
  "numero_inicial_de_punto_externo", // 0154
  "concepto_de_venta_cargada", // 0154
  "importacion_de_comprobantes", // 0154
  "comprobante_de_venta_cargado", // 0154
  "linea_de_venta_cargada", // 0154
  "importe_por_alicuota_de_venta_cargada", // 0154
  "vinculo_de_cobro_de_venta_cargada", // 0157
  "comprobante_cargado_a_cuenta", // 0242
  "ticket_de_comprobante_cargado", // 0242
  "cuenta_cerrada_sin_consumo", // 0249
  "lote_de_importacion", // 0166
  "categoria_de_recurso", // 0168
  "capacidad_de_categoria", // 0168
  "recurso", // 0168
  "categoria_del_recurso", // 0168
  "tarifa", // 0191
  "periodo_de_tarifa", // 0191
  "valor_de_tarifa", // 0191
  "regla_de_tarifa", // 0191
  "feriado", // 0191
  "concepto_de_tarifa", // 0219
  "tipo_de_habitacion_de_empresa", // 0234
  "tarifa_compartida", // 0237
  "pacto_de_precio", // renglones pactados
  "renglon_pactado",
  "folio", // la cuenta de la estadía
  "vinculo_folio_estadia", // la cuenta de la estadía
  "liquidacion", // la cuenta de la estadía
  "cargo_de_folio", // la cuenta de la estadía
  "facturacion_de_estadia", // 0301
  "cargo_facturado", // 0301
  "cobro_de_reserva", // 0259
  "factura_t_de_estadia", // 0302
  "noche_en_factura_t", // 0302
  "quita_de_factura_t", // 0302
  "anulacion_de_cobro_de_reserva", // 0288
  "factura_de_sena", // 0303
  "sena_descontada", // 0303
  "devolucion_de_cobro_de_reserva", // 0310
  "resolucion_de_sena", // 0312
  "anulacion_de_resolucion_de_sena", // 0312
  "factura_de_retencion", // 0323
  "interruptor_de_empresa", // 0322
  "politica_de_cancelacion", // 0313
  "tramo_de_cancelacion", // 0313
  "bloqueo", // 0172
  "recurso_de_agenda", // 0420
  "turno", // 0421
  "ocupacion_de_franja", // 0421
  "servicio_de_turno", // 0422
  "profesional_de_servicio", // 0422
  "reserva_de_mesa", // 0430
  "reserva_de_mesa_estado", // 0430
  "configuracion_de_reserva_de_mesa", // 0431
  "abono", // 0440
  "cuota_de_abono", // 0441
  "cobro_de_cuota",
  "ocupacion_de_agenda", // 0172
  "estadia", // 0173
  "deshacer_de_estadia", // 0315
  "armado", // 0175
  "cama", // 0175
  "armado_cama", // 0175
  "habitacion_armado", // 0175
  "reserva", // 0176
  "contador_de_reserva", // 0176
  "contador_de_presupuesto", // 0218
  "presupuesto", // 0218
  "presupuesto_renglon", // 0218
  "presupuesto_seccion", // 0218
  "archivo_de_presupuesto", // 0223
  "plantilla_de_presupuesto", // 0223
  "emision_de_presupuesto", // 0224
  "referencia_de_presupuesto", // 0225
  "figura_de_salon", // 0171
  "figura_celda", // 0171
  "version_de_conjunto", // 0181
  "componente_de_conjunto", // 0181
  "candidato_de_componente", // 0181
  "opcion_predefinida_de_candidato", // 0181
  "medida_de_candidato", // 0189
  "linea_cuenta_conjunto", // 0181
  "linea_cuenta_componente", // 0181
  "componente_de_linea_opcion", // 0181
  "vinculo_de_diferencia",
  "cobertura_de_documento",
  "devolucion_a_proveedor",
  "linea_de_devolucion",
  "tolerancia_aplicada_de_conciliacion",
  "tolerancia_de_compras",
  "rol_de_parte",
  "saldo_de_linea_de_comprobante",
  "saldo_de_linea_de_recepcion",
  "tipo_de_vinculo",
  "tributo_de_comprobante",
] as const;
const TABLAS_DE_AUDITORIA = ["auditoria_empresa", "auditoria_plataforma", "auditoria_acceso_grupo"];

/** Restricciones que no están en el catálogo porque las lanzan los disparadores con nombre propio. */
const RESTRICCIONES_DE_DISPARADORES = [
  "factura_de_retencion_aislamiento",
  "factura_de_retencion_persona_del_contexto",
  "factura_de_retencion_de_una_vigente",
  "factura_de_retencion_sena_facturada",
  "factura_de_retencion_de_su_importe",
  "anulacion_de_resolucion_de_sena_facturada",
  "factura_de_sena_con_retencion_facturada",
  "empresa_tenant_inmutable",
  "empresa_tenant_no_activo",
  "empresa_transicion_invalida",
  "empresa_zona_horaria_ck",
  "tenant_instalacion_single",
  "sucursal_ultima_activa", // 0005
  "interruptor_de_empresa_persona_del_contexto", // 0322
  "interruptor_de_empresa_momento", // 0322
  "interruptor_de_empresa_numero_invalido", // 0322
  "tenant_marca_inmutable", // 0007
];

describe.skipIf(base === null)("meta-tests sobre el catálogo de la base", () => {
  let dueno: pg.Client;

  beforeAll(async () => {
    if (base === null) return;
    dueno = new pg.Client({ connectionString: base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
  });

  const filas = async <T extends Record<string, unknown>>(
    texto: string,
    parametros: unknown[] = [],
  ) => (await dueno.query<T>(texto, parametros)).rows;

  // Tablas ordinarias ('r') y particionadas ('p'): una tabla madre particionada también tiene que
  // pasar por el control de RLS. (Las particiones son 'r' y se revisan como cualquier tabla.)
  const tablasDeNegocio = async (cliente: pg.Client) =>
    (
      await cliente.query<{
        relname: string;
        relkind: string;
        relrowsecurity: boolean;
        relforcerowsecurity: boolean;
      }>(
        `select c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind in ('r', 'p')
           and c.relname not in ('migracion', 'contexto_clave')`,
      )
    ).rows;

  // Las dos miran TABLAS ('r' y 'p'): una vista (0267, con `security_invoker`) no tiene claves ni políticas propias; la protegen las de las tablas que lee.
  const tablasSinClaveAEmpresa = async (cliente: pg.Client) =>
    (
      await cliente.query<{ tabla: string }>(
        `select c.table_name as tabla
         from information_schema.columns c
         join pg_class t on t.oid = format('public.%I', c.table_name)::regclass and t.relkind in ('r', 'p')
         where c.table_schema = 'public' and c.column_name = 'empresa_id'
           and not exists (
             select 1 from pg_constraint k
             where k.conrelid = t.oid and k.contype = 'f' and k.confrelid = 'public.empresa'::regclass
           )`,
      )
    ).rows;

  const tablasSinPolitica = async (cliente: pg.Client) =>
    (
      await cliente.query<{ tabla: string; rol: string }>(
        `select p.table_name as tabla, p.grantee as rol
         from information_schema.table_privileges p
         join pg_class t on t.oid = format('public.%I', p.table_name)::regclass and t.relkind in ('r', 'p')
         where p.table_schema = 'public' and p.grantee = any($1)
           and p.privilege_type in ('SELECT', 'INSERT', 'UPDATE')
           and not exists (
             select 1 from pg_policies pol
             where pol.schemaname = 'public' and pol.tablename = p.table_name and p.grantee = any(pol.roles::text[])
           )
         group by 1, 2`,
        [[...ROLES]],
      )
    ).rows;

  describe("aislamiento", () => {
    it("toda tabla de negocio tiene RLS activo y forzado", async () => {
      const tablas = await tablasDeNegocio(dueno);
      expect(tablas.map((t) => t.relname).sort()).toEqual([...TABLAS_DE_NEGOCIO].sort());
      for (const tabla of tablas) {
        expect(tabla.relrowsecurity, `${tabla.relname}: RLS activo`).toBe(true);
        expect(tabla.relforcerowsecurity, `${tabla.relname}: RLS forzado`).toBe(true);
      }
    });

    it("contexto_clave tiene RLS activo (sin FORCE ni políticas) y nadie más que el dueño la toca", async () => {
      const tabla = await filas<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>(
        `select relrowsecurity, relforcerowsecurity from pg_class
         where oid = 'public.contexto_clave'::regclass`,
      );
      expect(tabla).toEqual([{ relrowsecurity: true, relforcerowsecurity: false }]);
      expect(
        await filas(`select 1 from pg_policies where tablename = 'contexto_clave'`),
        "contexto_clave no tiene políticas",
      ).toEqual([]);
      // Ni privilegios de tabla ni de columna, para los cuatro roles ni para PUBLIC.
      expect(
        await filas(
          `select grantee, privilege_type from information_schema.table_privileges
           where table_schema = 'public' and table_name = 'contexto_clave'
             and (grantee = any($1) or grantee = 'PUBLIC')`,
          [[...ROLES]],
        ),
      ).toEqual([]);
      expect(
        await filas(
          `select grantee, column_name, privilege_type from information_schema.column_privileges
           where table_schema = 'public' and table_name = 'contexto_clave'
             and (grantee = any($1) or grantee = 'PUBLIC')`,
          [[...ROLES]],
        ),
      ).toEqual([]);
      // Y la tabla es del dueño de la migración, no de un rol limitado.
      const duenos = await filas<{ tableowner: string }>(
        `select tableowner from pg_tables where schemaname = 'public' and tablename = 'contexto_clave'`,
      );
      expect(ROLES).not.toContain(duenos[0]?.tableowner);
    });

    it("toda tabla con empresa_id tiene una clave foránea a empresa(id)", async () => {
      expect(await tablasSinClaveAEmpresa(dueno)).toEqual([]);
    });

    it("toda tabla de negocio tiene al menos una política por rol que puede tocarla", async () => {
      expect(await tablasSinPolitica(dueno)).toEqual([]);
    });
  });

  describe("roles de base", () => {
    it("los cuatro roles existen y ninguno es superusuario, dueño ni evade RLS", async () => {
      const roles = await filas<Record<string, unknown>>(
        `select rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication, rolinherit
         from pg_roles where rolname = any($1) order by rolname`,
        [[...ROLES]],
      );
      expect(roles.map((r) => r["rolname"])).toEqual([...ROLES].sort());
      for (const rol of roles) {
        expect(rol, String(rol["rolname"])).toMatchObject({
          rolsuper: false,
          rolbypassrls: false,
          rolcreaterole: false,
          rolcreatedb: false,
          rolreplication: false,
          rolinherit: false,
        });
      }
      const duenos = await filas<{ tablename: string; tableowner: string }>(
        `select tablename, tableowner from pg_tables where schemaname = 'public' and tableowner = any($1)`,
        [[...ROLES]],
      );
      expect(duenos).toEqual([]);
      const pertenencias = await filas(
        `select 1 from pg_auth_members m join pg_roles r on r.oid = m.member where r.rolname = any($1)`,
        [[...ROLES]],
      );
      expect(pertenencias).toEqual([]);
    });

    it("ningún rol puede borrar, truncar, referenciar ni crear disparadores en ninguna tabla", async () => {
      const prohibidos = await filas<{
        grantee: string;
        table_name: string;
        privilege_type: string;
      }>(
        `select grantee, table_name, privilege_type from information_schema.table_privileges
         where table_schema = 'public' and grantee = any($1)
           and privilege_type in ('DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')`,
        [[...ROLES]],
      );
      expect(prohibidos).toEqual([]);
    });

    it("las tablas de auditoría no tienen UPDATE para nadie", async () => {
      const permitidos = await filas(
        `select grantee, table_name from information_schema.table_privileges
         where table_schema = 'public' and table_name = any($1) and grantee = any($2)
           and privilege_type = 'UPDATE'`,
        [TABLAS_DE_AUDITORIA, [...ROLES]],
      );
      expect(permitidos).toEqual([]);
    });

    it("los privilegios de tabla por rol son exactamente los esperados (INSERT y UPDATE van por columna, en los tests siguientes)", async () => {
      const privilegios = await filas<{
        grantee: string;
        table_name: string;
        privilege_type: string;
      }>(
        `select grantee, table_name, privilege_type from information_schema.table_privileges
         where table_schema = 'public' and grantee = any($1) order by 1, 2, 3`,
        [[...ROLES]],
      );
      const porRol = (rol: string) =>
        privilegios
          .filter((p) => p.grantee === rol)
          .map((p) => `${p.table_name}:${p.privilege_type}`);
      expect(porRol("pedernal_app")).toEqual(
        [
          "abono:SELECT", // 0440
          "consulta:SELECT", // 0490
          "cobro_de_cuota:SELECT", // 0441
          "cuota_de_abono:SELECT",
          "acceso_arca:SELECT", // 0009
          "asignacion_sucursal:SELECT",
          "auditoria_empresa:SELECT",
          "certificado_arca:SELECT", // 0009
          "comprobante:SELECT", // 0009
          "comprobante_alicuota:SELECT", // 0009
          "comprobante_linea:SELECT", // 0009
          "datos_fiscales:SELECT", // 0006
          "domicilio:SELECT", // 0006
          "emisor:SELECT", // 0006
          "empresa:SELECT",
          "huella_de_email_de_admin:SELECT", // 0138
          "intento_arca:SELECT", // 0009
          "invitacion:SELECT",
          "invitacion_empresa:SELECT",
          "invitacion_sucursal:SELECT",
          "marca:SELECT", // 0007
          "membresia:SELECT",
          "membresia_tenant:SELECT",
          "modulo_de_empresa:SELECT", // 0007
          "nivel_de_control:SELECT", // 0007
          "persona:SELECT",
          "provincia:SELECT", // 0006
          "punto_de_venta:SELECT", // 0006
          "regla_emisor:SELECT", // 0006
          "serie_comprobante:SELECT", // 0006
          "jornada_de_sucursal:SELECT", // 0026
          "control_de_jornada_cerrada:SELECT", // 0026
          "servicio_de_sucursal:SELECT", // 0119
          // 0027: caja y cobros y la contribución de caja al cierre del día (solo lectura de tabla; escritura por columna, abajo)
          ...[
            "caja",
            "medio_de_pago",
            "cuenta_de_cobro",
            "sesion_caja",
            "movimiento_caja",
            "cobro",
            "arqueo_caja",
            "arqueo_billete",
            "valor_de_lista",
            "correccion_de_medio",
            "declaracion_de_total",
            "conforme_de_jornada",
            "cierre_de_caja_de_jornada",
            "conciliacion_de_jornada",
            "conciliacion_de_cobro_por_origen",
          ].map((t) => `${t}:SELECT`),
          "movimiento_de_dinero:SELECT", // 0091
          ...[
            "clase_de_asiento",
            "asiento_de_saldo",
            "distribucion_de_asiento",
            "imputacion_de_saldo",
            "saldo_de_asiento",
            "saldo_de_imputacion",
            "saldo_de_parte",
            "saldo_de_parte_por_centro_de_costo",
          ].map((t) => `${t}:SELECT`), // 0092
          ...["salida_de_dinero_con_gasto", "salida_marcada"].map((t) => `${t}:SELECT`), // 0135
          "cuenta_del_cliente:SELECT", // 0106
          "cuenta_consumo:SELECT", // 0028
          "linea_cuenta:SELECT", // 0028
          "linea_cuenta_opcion:SELECT", // 0028
          "documento_de_ticket:SELECT", // 0029
          "numerador_ticket:SELECT", // 0028
          "ticket:SELECT", // 0028
          "ticket_ejemplar:SELECT", // 0028
          "ejemplar_grupo:SELECT", // 0028
          "ejemplar_linea:SELECT", // 0028
          "cobranza_de_ticket:SELECT", // 0028
          "aplicacion_de_cobro:SELECT", // 0028
          "ticket_correccion:SELECT", // 0028
          "mesa:SELECT", // 0038
          "mesa_celda:SELECT", // 0038
          "union_de_mesas:SELECT", // 0038
          "ocupacion_de_mesa:SELECT", // 0128
          "linea_unida:SELECT", // 0038
          "division_de_cuenta:SELECT", // 0038
          "parte_de_division:SELECT", // 0038
          "linea_copiada:SELECT", // 0038
          "contador_de_envios:SELECT", // 0038
          "envio_de_comanda:SELECT", // 0038
          "renglon_de_envio:SELECT", // 0038
          "linea_de_comanda:SELECT", // 0038
          "aviso_de_anulacion:SELECT", // 0038
          "anulacion_posterior:SELECT", // 0260
          "cuenta_mostrada:SELECT", // 0261
          "revision_de_excepcion:SELECT", // 0274
          "precuenta:SELECT", // 0261
          "impresora:SELECT", // 0038
          "trabajo_de_impresion:SELECT", // 0038
          "intento_de_impresion:SELECT", // 0038
          "deposito:SELECT", // 0030
          "articulo_de_stock:SELECT", // 0030
          "motivo_de_movimiento:SELECT", // 0030
          "motivo:SELECT", // 0290
          "motivo_tipo:SELECT", // 0290
          "movimiento_de_stock:SELECT", // 0030
          "renglon_de_movimiento:SELECT", // 0030
          "saldo_de_stock:SELECT", // 0030
          "conteo_fisico:SELECT", // 0030
          "conteo_registro:SELECT", // 0030
          "motivo_de_diferencia:SELECT", // 0042
          "conteo_diferencia:SELECT", // 0042
          "conteo_marca:SELECT", // 0042
          "composicion:SELECT", // 0030
          "componente_de_composicion:SELECT", // 0030
          "costo_de_articulo:SELECT", // 0031
          "costo_de_renglon:SELECT", // 0031
          // 0032 y 0033
          "calidad_de_lote:SELECT",
          "contador_de_ordenes:SELECT",
          "control_de_lote:SELECT",
          "lote:SELECT",
          "orden_de_produccion:SELECT",
          "reasignacion_de_lote:SELECT",
          "renglon_de_lote:SELECT",
          "renglon_de_orden:SELECT",
          "saldo_de_lote:SELECT",
          "conciliacion_de_tanda:SELECT", // 0145
          // 0034 y 0037
          "asignacion_de_conciliacion:SELECT",
          "comprobante_de_la_ficha:SELECT",
          "comprobante_de_proveedor:SELECT",
          "conciliacion:SELECT",
          "configuracion_de_compras:SELECT",
          "confirmacion_fiscal_de_comprobante:SELECT", // 0335
          "correccion_de_compra:SELECT",
          "correccion_de_lo_recibido:SELECT",
          "medio_de_un_pago:SELECT",
          "ficha_de_compra_del_proveedor:SELECT",
          "importe_por_alicuota:SELECT",
          "importe_de_sesion_por_medio:SELECT", // 0267: vista con security_invoker
          "linea_de_comprobante:SELECT",
          "linea_de_recepcion:SELECT",
          "oferta_de_proveedor:SELECT",
          "pago_de_comprobante:SELECT",
          "parte:SELECT",
          "parte_rol:SELECT",
          "parte_vinculo:SELECT",
          "pedido_de_ficha:SELECT",
          "presentacion_de_producto:SELECT",
          "punto_de_venta_de_la_ficha:SELECT",
          "recepcion:SELECT",
          "entrada_de_linea_de_recepcion:SELECT",
          "inspeccion_de_linea_de_recepcion:SELECT",
          "linea_de_orden:SELECT",
          "linea_de_recepcion_de_orden:SELECT",
          "orden_de_compra:SELECT",
          "saldo_de_linea_de_orden:SELECT",
          "diferencia_de_compra:SELECT",
          "diferencia_de_jornada_cerrada:SELECT", // 0152
          "caja_fuerte:SELECT", // 0215
          "movimiento_de_caja_fuerte:SELECT", // 0215
          "punto_de_venta_externo:SELECT", // 0154
          "numero_inicial_de_punto_externo:SELECT", // 0154
          "concepto_de_venta_cargada:SELECT", // 0154
          "importacion_de_comprobantes:SELECT", // 0154
          "comprobante_de_venta_cargado:SELECT", // 0154
          "linea_de_venta_cargada:SELECT", // 0154
          "importe_por_alicuota_de_venta_cargada:SELECT", // 0154
          "lote_de_importacion:SELECT", // 0166
          "categoria_de_recurso:SELECT", // 0168
          "capacidad_de_categoria:SELECT", // 0168
          "recurso:SELECT", // 0168
          "categoria_del_recurso:SELECT", // 0168
          "tarifa:SELECT", // 0191
          "periodo_de_tarifa:SELECT", // 0191
          "valor_de_tarifa:SELECT", // 0191
          "regla_de_tarifa:SELECT", // 0191
          "feriado:SELECT", // 0191
          "concepto_de_tarifa:SELECT", // 0219
          "tipo_de_habitacion_de_empresa:SELECT", // 0234
          "tarifa_compartida:SELECT", // 0237
          "pacto_de_precio:SELECT", // renglones pactados
          "renglon_pactado:SELECT",
          "folio:SELECT", // la cuenta de la estadía
          "vinculo_folio_estadia:SELECT", // la cuenta de la estadía
          "liquidacion:SELECT", // la cuenta de la estadía
          "cargo_de_folio:SELECT", // la cuenta de la estadía
          "facturacion_de_estadia:SELECT", // 0301
          "cargo_facturado:SELECT", // 0301
          "cobro_de_reserva:SELECT", // 0259
          "factura_t_de_estadia:SELECT", // 0302
          "noche_en_factura_t:SELECT", // 0302
          "quita_de_factura_t:SELECT", // 0302
          "anulacion_de_cobro_de_reserva:SELECT", // 0288
          "factura_de_sena:SELECT", // 0303
          "sena_descontada:SELECT", // 0303
          "devolucion_de_cobro_de_reserva:SELECT", // 0310
          "resolucion_de_sena:SELECT", // 0312
          "anulacion_de_resolucion_de_sena:SELECT", // 0312
          "factura_de_retencion:SELECT", // 0323
          "interruptor_de_empresa:SELECT", // 0322
          "politica_de_cancelacion:SELECT", // 0313
          "tramo_de_cancelacion:SELECT", // 0313
          "bloqueo:SELECT", // 0172
          "recurso_de_agenda:SELECT", // 0420
          "turno:SELECT", // 0421
          "ocupacion_de_franja:SELECT", // 0421
          "servicio_de_turno:SELECT", // 0422
          "profesional_de_servicio:SELECT", // 0422
          "reserva_de_mesa:SELECT", // 0430
          "reserva_de_mesa_estado:SELECT", // 0430
          "configuracion_de_reserva_de_mesa:SELECT", // 0431
          "ocupacion_de_agenda:SELECT", // 0172
          "estadia:SELECT", // 0173
          "deshacer_de_estadia:SELECT", // 0315
          "armado:SELECT", // 0175
          "cama:SELECT", // 0175
          "armado_cama:SELECT", // 0175
          "habitacion_armado:SELECT", // 0175
          "reserva:SELECT", // 0176
          "contador_de_reserva:SELECT", // 0176
          "contador_de_presupuesto:SELECT", // 0218
          "presupuesto:SELECT", // 0218
          "presupuesto_renglon:SELECT", // 0218
          "presupuesto_seccion:SELECT", // 0218
          "archivo_de_presupuesto:SELECT", // 0223
          "plantilla_de_presupuesto:SELECT", // 0223
          "emision_de_presupuesto:SELECT", // 0224
          "referencia_de_presupuesto:SELECT", // 0225
          "figura_de_salon:SELECT", // 0171
          "figura_celda:SELECT", // 0171
          "version_de_conjunto:SELECT", // 0181
          "componente_de_conjunto:SELECT", // 0181
          "candidato_de_componente:SELECT", // 0181
          "opcion_predefinida_de_candidato:SELECT", // 0181
          "medida_de_candidato:SELECT", // 0189
          "linea_cuenta_conjunto:SELECT", // 0181
          "linea_cuenta_componente:SELECT", // 0181
          "componente_de_linea_opcion:SELECT", // 0181
          "vinculo_de_cobro_de_venta_cargada:SELECT", // 0157
          "comprobante_cargado_a_cuenta:SELECT", // 0242
          "ticket_de_comprobante_cargado:SELECT", // 0242
          "cuenta_cerrada_sin_consumo:SELECT", // 0249
          "vinculo_de_diferencia:SELECT",
          "cobertura_de_documento:SELECT",
          "devolucion_a_proveedor:SELECT",
          "linea_de_devolucion:SELECT",
          "tolerancia_aplicada_de_conciliacion:SELECT",
          "tolerancia_de_compras:SELECT",
          "rol_de_parte:SELECT",
          "saldo_de_linea_de_comprobante:SELECT",
          "saldo_de_linea_de_recepcion:SELECT",
          "tipo_de_vinculo:SELECT",
          "tributo_de_comprobante:SELECT",
          "sucursal:SELECT",
          "tenant:SELECT",
          "trabajo:SELECT",
          "traspaso_gerencia:SELECT",
          ...[
            "consumo_de_opcion",
            "copia_de_opciones",
            "ficha_de_opcion", // 0126
            "grupo_de_elecciones",
            "opcion",
            "precio_de_venta",
            "producto",
            "seccion_de_vidriera",
            "unidad_de_medida",
            "version_de_opcion",
          ].map((t) => `${t}:SELECT`), // 0025
          "nodo_de_clasificacion:SELECT", // 0045
          "clasificacion_de_producto:SELECT", // 0046
          ...[
            "plantilla_de_rol",
            "version_de_plantilla",
            "piso_de_plataforma",
            "rol_de_empresa",
            "version_de_rol",
          ].map((t) => `${t}:SELECT`), // 0094
          "rubro_de_gasto:SELECT", // 0129
          "imputacion_de_comprobante:SELECT", // 0129 (la accion_introducida no la lee la aplicación)
          "ajuste_de_imputacion:SELECT", // 0132
          "imputacion_de_ajuste:SELECT", // 0132
          "pago_a_proveedor:SELECT", // 0133
          "medio_de_pago_a_proveedor:SELECT", // 0133
          "subida_de_archivo:SELECT", // 0195
          "archivo_adjunto:SELECT", // 0195
          "destinatario_de_pedidos:SELECT", // 0196
          "pedido_de_pago:SELECT", // 0196
          "pedido_de_pago_factura:SELECT", // 0196
          "pedido_de_pago_archivo:SELECT", // 0196
          "envio_de_pedido:SELECT", // 0196
          "envio_por_otro_medio:SELECT", // 0336
          "respuesta_de_pedido:SELECT", // 0206
          "cierre_de_pedido:SELECT", // 0207
          "correo_sin_pedido:SELECT", // 0280
          "adjunto_de_respuesta:SELECT", // 0280
          "revision_de_adjuntos:SELECT", // 0280
          "cuenta_bancaria_del_proveedor:SELECT", // 0281
          "confirmacion_de_cuenta:SELECT", // 0281
          "problema_de_cuenta:SELECT", // 0281
          "contacto_anterior_de_parte:SELECT", // 0281
          "pedido_cuenta:SELECT", // 0281
          "pago_cuenta:SELECT", // 0281
          "rebote_de_pedido:SELECT", // 0281
          "reenvio_de_pedido:SELECT", // 0281
          "envio_de_aviso:SELECT", // 0281
          "respuesta_de_pago_sobre_pedido:SELECT", // 0281
          "respuesta_de_pago_a_cuenta_sobre_pedido:SELECT", // 0281
          "respuesta_de_aplicacion_sobre_pedido:SELECT", // 0282
          "aviso_de_cambio:SELECT", // 0281
          "devolucion_cubierta_por_nota:SELECT", // 0221
          "devolucion_sin_nota_de_credito:SELECT", // 0197
          "nota_de_credito_aplicada_a_cuenta:SELECT", // 0199
          "factura_cargada_a_cuenta:SELECT", // 0209
          "compensacion_de_saldo:SELECT", // 0211
          "saldo_inicial_del_cliente:SELECT", // 0277
          "retencion_de_pago:SELECT", // 0133
          "dato_de_retencion:SELECT", // 0133
          "reintegro_de_proveedor:SELECT", // 0136
          "medio_de_reintegro:SELECT", // 0136
          "vidriera_publica:SELECT", // 0043
          "disponibilidad_de_producto:SELECT", // 0043
          "conjunto_en_la_vidriera:SELECT", // 0212
          "identidad_de_vidriera_de_empresa:SELECT", // 0077
          "cuenta_de_imagen_declarada:SELECT", // 0102
          ...["portal_de_empresa", "portal_tarjeta", "portal_zona"].map(
            (tabla) => `${tabla}:SELECT`,
          ), // 0078
          "familia_de_producto:SELECT", // 0079
          "miembro_de_familia:SELECT", // 0079
          "aplicacion_de_precio_de_familia:SELECT", // 0080
          "lugar_en_vidriera_de_producto:SELECT", // 0081
        ].sort(),
      );
      expect(porRol("pedernal_grupo")).toEqual(
        [
          "empresa:SELECT",
          "membresia_tenant:SELECT",
          "persona:SELECT",
          "sucursal:SELECT",
          "tenant:SELECT",
        ].sort(),
      );
      expect(porRol("pedernal_trabajos")).toEqual(["trabajo:SELECT"]);
      expect(porRol("pedernal_plataforma")).toEqual(
        [
          "admin_plataforma:SELECT",
          "ajuste_de_perilla:SELECT", // 0007
          "perfil_de_rubro:SELECT", // 0450
          "perfil_de_empresa:SELECT", // 0450
          "auditoria_plataforma:SELECT",
          "dominio:SELECT", // 0007
          "emisor:SELECT", // 0006
          "empresa:SELECT",
          "huella_de_email_de_admin:SELECT", // 0138
          "idempotencia_plataforma:SELECT",
          "instalacion:SELECT",
          "invitacion:SELECT",
          "invitacion_empresa:SELECT",
          "marca:SELECT", // 0007
          "membresia_tenant:SELECT",
          "modulo_de_empresa:SELECT", // 0007
          "motivo_tipo:SELECT", // 0290
          "persona:SELECT",
          "plan:SELECT", // 0007
          "plan_de_tenant:SELECT", // 0007
          "politica_de_cambio_de_plan:SELECT", // 0089
          "condiciones_de_cambio_de_plan:SELECT", // 0089
          "arrepentimiento_de_plan:SELECT", // 0089
          "referencia_de_error:SELECT",
          "serie_comprobante:SELECT", // 0006
          "solicitud_de_alta:SELECT", // captación
          ...[
            "plantilla_de_rol",
            "version_de_plantilla",
            "piso_de_plataforma",
            "accion_introducida",
          ].map((t) => `${t}:SELECT`), // 0094
          "tenant:SELECT",
          "tope_de_consumidor_final:SELECT", // 0153
          "trabajo:SELECT",
          "traspaso_gerencia:SELECT",
          "valor_de_lista:SELECT", // 0027: las listas del sistema
          "version_de_marca:SELECT", // 0007
          "version_de_plan:SELECT", // 0007
        ].sort(),
      );
    });

    it("los UPDATE son por columna: nadie puede cambiar tenant_id, empresa_id, id ni los contadores", async () => {
      const columnas = await filas<{ grantee: string; table_name: string; column_name: string }>(
        `select grantee, table_name, column_name from information_schema.column_privileges
         where table_schema = 'public' and grantee = any($1) and privilege_type = 'UPDATE'
         order by 1, 2, 3`,
        [[...ROLES]],
      );
      const permitidas = columnas.map((c) => `${c.grantee}:${c.table_name}.${c.column_name}`);
      expect(permitidas).toEqual(
        [
          // 0009: el acceso a ARCA guarda el ticket cifrado; el certificado se carga, se reemplaza y se descarta;
          // el comprobante solo mueve su estado; el ambiente del punto de venta (QF2).
          // 0490: la consulta cambia de estado, se vincula y se anonimiza; lo que se consultó no se reescribe.
          ...[
            "estado",
            "motivo_de_descarte",
            "parte_id",
            "reserva_id",
            "nombre",
            "telefono",
            "email",
            "mensaje",
            "anonimizada_en",
          ].map((c) => `pedernal_app:consulta.${c}`),
          ...[
            "credencial_cifrada",
            "credencial_nonce",
            "credencial_etiqueta",
            "credencial_kid",
            "generado_en",
            "expira_en",
            "renovando_hasta",
          ].map((c) => `pedernal_app:acceso_arca.${c}`),
          ...[
            "estado",
            "certificado_pem",
            "huella_sha256",
            "vence_en",
            "autorizacion_verificada_en",
          ].map((c) => `pedernal_app:certificado_arca.${c}`),
          ...[
            "estado",
            "envios",
            "numero_reservado",
            "fecha_emision",
            "numero",
            "cae",
            "cae_vence",
            "autorizado_en",
            "resuelto_por",
            "motivo_descarte",
          ].map((c) => `pedernal_app:comprobante.${c}`),
          "pedernal_app:punto_de_venta.ambiente",
          "pedernal_app:asignacion_sucursal.activa",
          // 0006: los datos fiscales y la regla del emisor se editan en borrador y se confirman
          ...[
            "razon_social",
            "condicion_iva",
            "domicilio_fiscal_id",
            "inicio_actividades",
            "iibb_numero",
            "iibb_condicion",
            "estado",
            "numero",
            "vigente_desde",
            "confirmada_en",
            "confirmada_por",
            "motivo",
          ].map((c) => `pedernal_app:datos_fiscales.${c}`),
          "pedernal_app:empresa.estado", // solo para activar el alta del gerente (política acotada)
          "pedernal_app:empresa.motivo_estado",
          "pedernal_app:invitacion.aceptada_en",
          "pedernal_app:invitacion.aceptada_por",
          "pedernal_app:invitacion.estado",
          "pedernal_app:invitacion.motivo_revocacion",
          "pedernal_app:invitacion.reemplazada_por",
          "pedernal_app:invitacion.revocada_en",
          "pedernal_app:membresia.activo",
          "pedernal_app:membresia.nombre_para_mostrar", // 0291
          // `rol` desde 0005: solo cambia al aceptar un traspaso (política + disparador `membresia_cambio`)
          "pedernal_app:membresia.rol",
          "pedernal_app:membresia.rol_propio_id",
          ...["numero", "sucursal_id", "domicilio_id", "estado"].map(
            (c) => `pedernal_app:punto_de_venta.${c}`,
          ),
          ...[
            "permitir_eleccion_manual",
            "estado",
            "numero",
            "vigente_desde",
            "confirmada_en",
            "confirmada_por",
            "motivo",
          ].map((c) => `pedernal_app:regla_emisor.${c}`),
          ...[
            "ultimo_numero",
            "estado",
            "numero_en_curso",
            "solicitud_en_curso",
            "en_curso_hasta",
            "motivo_bloqueo",
          ].map((c) => `pedernal_app:serie_comprobante.${c}`),
          "pedernal_app:nivel_de_control.nivel", // 0007
          // 0025: el catálogo. Quedan afuera id, empresa_id, version, creado_en y los contadores (los fija la base)
          ...[
            "activo",
            "alicuota_iva",
            "clase_de_uso", // 0170: solo VENDIBLE <-> REVENTA y sin nada atado (lo decide el disparador)
            "codigo",
            "codigo_de_barras",
            "descripcion_en_vidriera",
            "falta_completar",
            "foto_cuenta", // 0179 (DEC-CAT-044): la foto de un producto, igual que el logo de la carta
            "foto_extension",
            "foto_id_publico",
            "foto_proveedor",
            "foto_version",
            "foto_visible",
            "nombre",
            "nombre_clave",
            "nombre_de_cocina",
            "paso_minimo",
            "porciones_ofrecidas", // 0051 (A7): se escribe con la forma de venta
            "seccion_de_vidriera_id",
            "unidad_de_venta_id",
            "version_de_opciones",
          ].map((c) => `pedernal_app:producto.${c}`),
          ...[
            "activo",
            "admite_varias",
            "aparece_en_la_guia", // 0127
            "es_obligatorio",
            "es_tamano",
            "nombre",
            "nombre_clave",
            "orden",
            "se_muestra_en_vidriera",
          ].map((c) => `pedernal_app:grupo_de_elecciones.${c}`),
          ...["activa", "ficha_id", "orden"].map((c) => `pedernal_app:opcion.${c}`), // 0126: ficha_id
          ...["activa", "descripcion"].map((c) => `pedernal_app:ficha_de_opcion.${c}`), // 0126
          ...["activa", "nombre", "nombre_clave", "orden"].map(
            (c) => `pedernal_app:seccion_de_vidriera.${c}`,
          ),
          // 0045: la clasificación comercial; el padre solo cambia al mover (el disparador exige las reglas del árbol)
          ...["activo", "nombre", "nombre_clave", "padre_id"].map(
            (c) => `pedernal_app:nodo_de_clasificacion.${c}`,
          ),
          // 0094: el rol propio cambia de nombre y se archiva; la plataforma cambia el tipo de un piso (y quién lo fijó)
          ...["activo", "nombre", "nombre_clave"].map((c) => `pedernal_app:rol_de_empresa.${c}`),
          "pedernal_app:rubro_de_gasto.activo", // 0129: un rubro se desactiva, no se borra
          // 0154: venta sin emisión: el punto externo cambia de estado con su rastro; el número inicial se corrige (solo sin comprobantes); el concepto se desactiva;
          // la importación confirma o descarta; el comprobante completa su desglose, el medio o se anula (las transiciones las impone el disparador)
          ...["estado", "desactivado_por", "desactivado_en", "reactivado_por", "reactivado_en"].map(
            (c) => `pedernal_app:punto_de_venta_externo.${c}`,
          ),
          "pedernal_app:numero_inicial_de_punto_externo.numero",
          "pedernal_app:concepto_de_venta_cargada.activo",
          // 0168: Reservas (tipos de habitación y habitaciones); capacidad y asignación no se cambian, se agrega una vigencia nueva
          ...["nombre", "encuadre", "activa"].map((c) => `pedernal_app:categoria_de_recurso.${c}`),
          ...["nombre", "hora_entrada", "hora_salida", "inactivo_desde"].map(
            (c) => `pedernal_app:recurso.${c}`,
          ),
          // 0191: tarifas; la tarifa cambia de nombre, redondeo y estado (nunca de unidad); el período y el feriado solo se dan de baja; valores y reglas, solo inserción
          ...["nombre", "redondeo", "estado"].map((c) => `pedernal_app:tarifa.${c}`),
          ...["vigente", "dado_de_baja_en", "dado_de_baja_por"].map(
            (c) => `pedernal_app:periodo_de_tarifa.${c}`,
          ),
          ...["vigente", "dado_de_baja_en", "dado_de_baja_por"].map(
            (c) => `pedernal_app:feriado.${c}`,
          ),
          // 0219: el concepto de una tarifa solo se quita (no se edita)
          ...["vigente", "dado_de_baja_en", "dado_de_baja_por"].map(
            (c) => `pedernal_app:concepto_de_tarifa.${c}`,
          ),
          // 0234: la lista de tipos de la empresa (nombre y baja) y la asignación en el tipo de sucursal
          ...["nombre", "activo"].map((c) => `pedernal_app:tipo_de_habitacion_de_empresa.${c}`),
          "pedernal_app:categoria_de_recurso.tipo_de_empresa_id",
          // 0237: la app solo vincula o desvincula la tarifa (la compartida no se edita)
          "pedernal_app:tarifa.compartida_id",
          // 0441: la cuota solo se ajusta; su cobro solo se anula
          ...["importe", "motivo_de_ajuste", "version"].map(
            (c) => `pedernal_app:cuota_de_abono.${c}`,
          ),
          ...["anulado_por", "anulado_en"].map((c) => `pedernal_app:cobro_de_cuota.${c}`),
          // 0440: el abono solo se da de baja (lo demás no cambia)
          ...["hasta_mes", "baja_por", "baja_en", "version"].map((c) => `pedernal_app:abono.${c}`),
          // 0172: Reservas (bloqueos); el bloqueo solo se levanta y su ocupación solo se libera (el resto no se cambia)
          ...["levantado_desde", "levantado_por", "levantado_en"].map(
            (c) => `pedernal_app:bloqueo.${c}`,
          ),
          ...["vigente", "liberada_en", "motivo_de_liberacion"].map(
            (c) => `pedernal_app:ocupacion_de_agenda.${c}`,
          ),
          // 0421: el turno solo se cancela (con quién y cuándo) y su ocupación solo se libera
          ...["estado", "cancelado_por", "cancelado_en", "motivo_de_cancelacion"].map(
            (c) => `pedernal_app:turno.${c}`,
          ),
          ...["vigente", "liberada_en", "motivo_de_liberacion"].map(
            (c) => `pedernal_app:ocupacion_de_franja.${c}`,
          ),
          // 0422: el servicio se edita y se apaga; la asignación, su orden, su estado y el reparto
          ...[
            "nombre",
            "duracion_minutos",
            "sena_fija",
            "sena_porcentaje",
            "activo",
            "cambiado_por",
            "cambiado_en",
          ].map((c) => `pedernal_app:servicio_de_turno.${c}`),
          ...["orden", "ultima_asignacion_en", "activo", "cambiado_por", "cambiado_en"].map(
            (c) => `pedernal_app:profesional_de_servicio.${c}`,
          ),
          "pedernal_app:recurso_de_agenda.persona_id", // 0425: vincular el usuario
          "pedernal_app:servicio_de_turno.producto_id", // 0422
          "pedernal_app:turno.ausente_por", // 0422: «no vino»
          "pedernal_app:turno.ausente_en",
          // 0430 y 0431: la reserva de mesa nunca cambia su identidad; su historial no se cambia
          ...[
            "estado",
            "recurso_id",
            "inicio",
            "fin",
            "comensales",
            "titular",
            "telefono",
            "cuenta_id",
          ].map((c) => `pedernal_app:reserva_de_mesa.${c}`),
          ...["duracion_minutos", "tope_de_comensales", "actualizada_por", "actualizada_en"].map(
            (c) => `pedernal_app:configuracion_de_reserva_de_mesa.${c}`,
          ),
          // 0173: la estadía cambia de estado con su rastro, se corrige y se reprograma; nunca su identidad (empresa, sucursal, quién la cargó, moneda)
          ...[
            "recurso_id",
            "entrada",
            "salida",
            "titular",
            "telefono",
            "email",
            "documento_tipo",
            "documento_numero",
            "adultos",
            "menores",
            "importe_pactado",
            "nota",
            "estado",
            "entrada_registrada_por",
            "entrada_registrada_en",
            "salida_registrada_por",
            "salida_registrada_en",
            "cancelada_por",
            "cancelada_en",
            "motivo_de_cancelacion",
            "no_show_por",
            "no_show_en",
          ].map((c) => `pedernal_app:estadia.${c}`),
          // 0175: armados y camas; el nombre y el estado se editan, las plazas no; la estadía cambia de armado y de cama
          ...["nombre", "orden", "activo"].map((c) => `pedernal_app:armado.${c}`),
          ...["nombre", "descripcion", "orden", "activa"].map((c) => `pedernal_app:cama.${c}`),
          ...["orden", "activa"].map((c) => `pedernal_app:armado_cama.${c}`),
          ...["activa"].map((c) => `pedernal_app:habitacion_armado.${c}`),
          ...["ultimo"].map((c) => `pedernal_app:contador_de_reserva.${c}`),
          // 0218: presupuestos (contador y encabezado; secciones y renglones son solo inserción)
          "pedernal_app:contador_de_presupuesto.ultimo",
          "pedernal_app:presupuesto.aceptado_vencido", // 0220
          "pedernal_app:presupuesto.anulado_en",
          "pedernal_app:presupuesto.anulado_por",
          "pedernal_app:presupuesto.destinatario",
          "pedernal_app:presupuesto.enviado_en",
          "pedernal_app:presupuesto.enviado_por",
          "pedernal_app:presupuesto.estado",
          "pedernal_app:presupuesto.modo_de_precio",
          "pedernal_app:presupuesto.motivo_de_anulacion",
          "pedernal_app:presupuesto.motivo_de_rechazo",
          "pedernal_app:presupuesto.parte_id",
          "pedernal_app:presupuesto.respondido_en",
          "pedernal_app:presupuesto.respondido_por",
          "pedernal_app:presupuesto.revision",
          "pedernal_app:presupuesto.servicio_desde",
          "pedernal_app:presupuesto.servicio_hasta",
          "pedernal_app:presupuesto.subtitulo",
          "pedernal_app:presupuesto.titulo",
          "pedernal_app:presupuesto.total",
          "pedernal_app:presupuesto.validez_hasta",
          "pedernal_app:presupuesto.version",
          ...["armado_id", "cama_id"].map((c) => `pedernal_app:estadia.${c}`),
          // 0178: la estadía se vincula una vez con un cliente y se anonimiza una vez
          ...["parte_id", "anonimizada_en"].map((c) => `pedernal_app:estadia.${c}`),
          // 0254: recepción apaga y quien tiene el permiso vuelve a prender los consumos a la habitación
          "pedernal_app:estadia.permite_consumos",
          // Renglones pactados: lo único que cambia es que se anulan o se marcan como no dormidos
          ...[
            "estado",
            "anulado_por_pacto_id",
            "motivo_de_anulacion",
            "no_dormida_por_pacto_id",
            "liquidacion_id",
          ].map((c) => `pedernal_app:renglon_pactado.${c}`),
          // La cuenta de la estadía: la versión solo para tomar la fila; un cargo solo se marca anulado
          "pedernal_app:folio.version",
          "pedernal_app:cargo_de_folio.anulado_por_id",
          // 0171: figuras del salón; la figura cambia de lugar, de tamaño y de estado (nunca de tipo ni de sucursal); su casilla solo se activa o se desactiva
          ...["columna", "fila", "ancho", "alto", "activa"].map(
            (c) => `pedernal_app:figura_de_salon.${c}`,
          ),
          ...["activa"].map((c) => `pedernal_app:figura_celda.${c}`),
          ...["estado", "clave_de_confirmacion"].map(
            (c) => `pedernal_app:importacion_de_comprobantes.${c}`,
          ),
          ...[
            "estado",
            "neto_gravado",
            "no_gravado",
            "exento",
            "iva",
            "medio_de_pago_id",
            "a_cuenta",
            "completado_por",
            "completado_en",
            "anulado_por",
            "anulado_en",
            "motivo_de_anulacion",
          ].map((c) => `pedernal_app:comprobante_de_venta_cargado.${c}`),
          // 0157: el vínculo con los cobros de caja solo cambia al desvincularse (quién y por qué; cuándo lo fija la base)
          ...["vigente", "desvinculado_por", "motivo_de_desvinculacion"].map(
            (c) => `pedernal_app:vinculo_de_cobro_de_venta_cargada.${c}`,
          ),
          // 0242: un ticket incluido en una factura solo se suelta (quién y cuándo).
          ...["vigente", "soltado_por", "soltado_en"].map(
            (c) => `pedernal_app:ticket_de_comprobante_cargado.${c}`,
          ),
          ...["autor", "tipo"].map((c) => `pedernal_plataforma:piso_de_plataforma.${c}`),
          "pedernal_app:persona.usuario_auth_id", // 0010: solo el vínculo con el usuario, y solo en INVITACION
          // 0026: la jornada del cierre del día cambia de estado y de marcas (la máquina de estados la impone el disparador)
          ...[
            "estado",
            "auditoria_iniciada_en",
            "auditoria_iniciada_por",
            "cerrada_en",
            "cerrada_por",
            "huella_de_cierre",
            "observacion",
          ].map((c) => `pedernal_app:jornada_de_sucursal.${c}`),
          // 0119: el servicio de la sucursal solo se cierra (ABIERTO → CERRADO); la identidad y quién lo abrió no cambian
          ...["estado", "cerrado_en", "cerrado_por"].map(
            (c) => `pedernal_app:servicio_de_sucursal.${c}`,
          ),
          // 0027: configuración de caja (el tipo, la empresa y el sello no se cambian) y la máquina de estados de la sesión
          ...["nombre", "activa"].map((c) => `pedernal_app:caja.${c}`),
          ...[
            "nombre",
            "activo",
            "pide_cupon",
            "pide_ultimos4",
            "pide_marca",
            "pide_cuotas",
            "pide_dni",
            "avisa_si_falta_cupon",
            "avisa_si_falta_ultimos4",
            "avisa_si_falta_marca",
            "avisa_si_falta_cuotas",
            "avisa_si_falta_dni",
          ].map((c) => `pedernal_app:medio_de_pago.${c}`),
          ...["nombre", "identificador_externo", "sucursal_id", "activa"].map(
            (c) => `pedernal_app:cuenta_de_cobro.${c}`,
          ),
          ...[
            "estado",
            "cierre_iniciado_en",
            "cierre_iniciado_por",
            "cerrada_en",
            "cerrada_por",
            "observacion",
          ].map((c) => `pedernal_app:sesion_caja.${c}`),
          // 0028: la cuenta, la línea, el numerador, el ticket y la cobranza cambian solo lo que sus disparadores permiten
          ...[
            "estado",
            "total_provisorio",
            "ultima_posicion",
            "resuelta_por",
            "resuelta_en",
            "motivo",
          ].map((c) => `pedernal_app:cuenta_consumo.${c}`),
          ...["estado", "anulada_por", "anulada_en", "motivo_de_anulacion"].map(
            (c) => `pedernal_app:linea_cuenta.${c}`,
          ),
          // 0038: el ancla de una cuenta abierta se mueve (cambio de mesa, unión, división)
          ...["ancla_tipo", "ancla_id"].map((c) => `pedernal_app:cuenta_consumo.${c}`),
          // 0038: salón y comandas cambian solo lo que sus disparadores permiten (la mesa se edita y se desactiva; la línea de comanda pasa a enviada; el trabajo de impresión mueve su estado)
          ...["ultimo"].map((c) => `pedernal_app:contador_de_envios.${c}`),
          ...["activa", "nombre", "papel_mm", "uso"].map((c) => `pedernal_app:impresora.${c}`),
          ...["envio_id", "nota", "salida"].map((c) => `pedernal_app:linea_de_comanda.${c}`), // 0104: la nota se cambia mientras no se envió
          ...["activa", "columna", "fila", "forma", "numero", "sillas", "tamano"].map(
            (c) => `pedernal_app:mesa.${c}`,
          ),
          // 0128: la ocupación de la cuenta de una mesa se corrige (comensales y sillas) y se mueve de mesa
          ...["actualizada_en", "actualizada_por", "comensales", "mesa_id", "sillas"].map(
            (c) => `pedernal_app:ocupacion_de_mesa.${c}`,
          ),
          ...["activa"].map((c) => `pedernal_app:mesa_celda.${c}`),
          ...["estado", "intentos"].map((c) => `pedernal_app:trabajo_de_impresion.${c}`),
          ...["vigente", "no_vigente_en"].map((c) => `pedernal_app:documento_de_ticket.${c}`),
          ...["ultimo"].map((c) => `pedernal_app:numerador_ticket.${c}`),
          ...["estado", "ejemplar_vigente"].map((c) => `pedernal_app:ticket.${c}`),
          ...["resultado"].map((c) => `pedernal_app:cobranza_de_ticket.${c}`),
          // 0030: el depósito, el artículo y el conteo cambian lo que sus disparadores permiten; el saldo solo lo escribe el libro (disparador)
          ...["nombre", "nombre_clave", "de_venta", "activo"].map(
            (c) => `pedernal_app:deposito.${c}`,
          ),
          "pedernal_app:articulo_de_stock.activo",
          "pedernal_app:saldo_de_stock.existencia",
          // 0092: los cuatro saldos del libro de saldos los escribe solo un disparador (guardia de profundidad); los libros no se actualizan
          "pedernal_app:saldo_de_asiento.importe_imputado",
          "pedernal_app:saldo_de_asiento.anulado",
          "pedernal_app:saldo_de_imputacion.importe",
          "pedernal_app:saldo_de_parte.saldo",
          "pedernal_app:saldo_de_parte_por_centro_de_costo.saldo",
          // 0135: la marca de la salida la escribe solo un disparador (guardia de profundidad); la marca no se actualiza
          "pedernal_app:salida_marcada.marca_id",
          "pedernal_app:salida_marcada.vigente",
          // 0106: la ficha de cuenta corriente cambia plazo, límite, estado y motivo (nada de lo que la identifica)
          // 0277: el saldo inicial solo se anula
          ...[
            "anulado_por",
            "anulado_en",
            "anulacion_asiento_id",
            "anulacion_clave",
            "motivo_de_anulacion",
          ].map((c) => `pedernal_app:saldo_inicial_del_cliente.${c}`),
          ...["plazo_dias", "limite", "estado", "motivo_de_suspension"].map(
            (c) => `pedernal_app:cuenta_del_cliente.${c}`,
          ),
          // 0031: el promedio de costo cambia (el costo congelado de cada renglón no se modifica)
          "pedernal_app:costo_de_articulo.costo_unitario",
          "pedernal_app:costo_de_articulo.cantidad_valorizada",
          // 0032 y 0033: lo que lotes y órdenes cambian (la calidad y el estado de la orden; el saldo de lote por disparador)
          "pedernal_app:contador_de_ordenes.ultimo",
          "pedernal_app:control_de_lote.activo",
          "pedernal_app:control_de_lote.con_calidad",
          "pedernal_app:control_de_lote.modo",
          "pedernal_app:lote.calidad",
          "pedernal_app:lote.fecha_de_elaboracion",
          "pedernal_app:lote.fecha_de_vencimiento",
          "pedernal_app:orden_de_produccion.anulacion_de_consumo_id",
          "pedernal_app:orden_de_produccion.anulacion_de_producto_id",
          "pedernal_app:orden_de_produccion.anulada_en",
          "pedernal_app:orden_de_produccion.anulada_por",
          "pedernal_app:orden_de_produccion.cancelada_en",
          "pedernal_app:orden_de_produccion.cancelada_por",
          "pedernal_app:orden_de_produccion.cantidad_obtenida",
          "pedernal_app:orden_de_produccion.cerrada_en",
          "pedernal_app:orden_de_produccion.cerrada_por",
          "pedernal_app:orden_de_produccion.costo_estado",
          "pedernal_app:orden_de_produccion.costo_unitario",
          "pedernal_app:orden_de_produccion.estado",
          "pedernal_app:orden_de_produccion.lote_id",
          "pedernal_app:orden_de_produccion.motivo",
          "pedernal_app:orden_de_produccion.movimiento_de_consumo_id",
          "pedernal_app:orden_de_produccion.movimiento_de_producto_id",
          "pedernal_app:orden_de_produccion.vence",
          "pedernal_app:renglon_de_orden.cantidad_real",
          "pedernal_app:saldo_de_lote.existencia",
          // 0034 y 0037: lo que cada módulo cambia; el saldo de las líneas solo mueve `cantidad_asignada` (por disparador)
          "pedernal_app:comprobante_de_la_ficha.activo",
          "pedernal_app:comprobante_de_proveedor.anulado_en",
          "pedernal_app:comprobante_de_proveedor.anulado_por",
          "pedernal_app:comprobante_de_proveedor.estado",
          "pedernal_app:comprobante_de_proveedor.motivo_de_anulacion",
          "pedernal_app:configuracion_de_compras.nivel",
          "pedernal_app:ficha_de_compra_del_proveedor.letra_esperada",
          "pedernal_app:oferta_de_proveedor.precio_por_tipo",
          "pedernal_app:oferta_de_proveedor.ultima_compra_en",
          "pedernal_app:oferta_de_proveedor.ultima_compra_id",
          "pedernal_app:oferta_de_proveedor.ultimo_costo_por_unidad_de_stock",
          "pedernal_app:oferta_de_proveedor.ultimo_precio",
          "pedernal_app:oferta_de_proveedor.unidad_de_precio_id",
          "pedernal_app:oferta_de_proveedor.vigente",
          // 0281: anonimizar una parte vacía los contactos que tuvo antes.
          "pedernal_app:contacto_anterior_de_parte.valor_anterior",
          "pedernal_app:pago_de_comprobante.anulado_en",
          "pedernal_app:pago_de_comprobante.anulado_por",
          "pedernal_app:pago_de_comprobante.estado",
          "pedernal_app:pago_de_comprobante.motivo_de_anulacion",
          "pedernal_app:parte.alias",
          "pedernal_app:parte.apellido",
          "pedernal_app:parte.condicion_iva",
          "pedernal_app:parte.documento_numero",
          "pedernal_app:parte.documento_pais",
          "pedernal_app:parte.documento_tipo",
          "pedernal_app:parte.dom_calle",
          "pedernal_app:parte.dom_codigo_postal",
          "pedernal_app:parte.dom_departamento",
          "pedernal_app:parte.dom_localidad",
          "pedernal_app:parte.dom_numero",
          "pedernal_app:parte.dom_pais",
          "pedernal_app:parte.dom_piso",
          "pedernal_app:parte.dom_provincia",
          "pedernal_app:parte.dom_texto",
          "pedernal_app:parte.email",
          "pedernal_app:parte.estado",
          "pedernal_app:parte.naturaleza",
          "pedernal_app:parte.nombre",
          "pedernal_app:parte.nota",
          "pedernal_app:parte.telefono",
          "pedernal_app:parte_rol.activo",
          "pedernal_app:parte_vinculo.activo",
          "pedernal_app:parte_vinculo.cargo",
          "pedernal_app:pedido_de_ficha.estado",
          "pedernal_app:pedido_de_ficha.resuelto_en",
          "pedernal_app:pedido_de_ficha.resuelto_por",
          ...[
            "cara",
            "color_propio",
            "estado",
            "logo_cuenta",
            "logo_extension",
            "logo_id_publico",
            "logo_proveedor",
            "logo_version",
            "lugar",
            "mensaje_de_portada",
            "modelo",
            "nombre",
            "nombre_de_direccion",
            "portada_cuenta",
            "portada_extension",
            "portada_id_publico",
            "portada_proveedor",
            "portada_version",
            "red_facebook",
            "red_instagram",
            "red_ubicacion",
            "red_whatsapp",
            "rubro",
          ].map((c) => `pedernal_app:vidriera_publica.${c}`), // 0043, 0077 y 0123 a 0125
          "pedernal_app:identidad_de_vidriera_de_empresa.color_principal", // 0077
          ...["estado", "motivo_de_retiro", "retirada_por"].map(
            (c) => `pedernal_app:cuenta_de_imagen_declarada.${c}`,
          ), // 0102
          ...[
            "portal_de_empresa.color_detras",
            "portal_de_empresa.color_encabezado",
            "portal_de_empresa.color_pagina",
            "portal_de_empresa.imagen_cuenta",
            "portal_de_empresa.imagen_extension",
            "portal_de_empresa.imagen_id_publico",
            "portal_de_empresa.imagen_proveedor",
            "portal_de_empresa.imagen_version",
            "portal_de_empresa.linea_superior",
            "portal_de_empresa.logo_cuenta",
            "portal_de_empresa.logo_extension",
            "portal_de_empresa.logo_id_publico",
            "portal_de_empresa.logo_proveedor",
            "portal_de_empresa.logo_version",
            "portal_de_empresa.logo_visible",
            "portal_de_empresa.titulo",
            "portal_de_empresa.variante",
            "portal_tarjeta.foto_cuenta",
            "portal_tarjeta.foto_extension",
            "portal_tarjeta.foto_id_publico",
            "portal_tarjeta.foto_proveedor",
            "portal_tarjeta.foto_version",
            "portal_tarjeta.nombre",
            "portal_tarjeta.orden",
            "portal_tarjeta.telefono",
            "portal_tarjeta.visible",
            "portal_zona.alto",
            "portal_zona.ancho",
            "portal_zona.sucursal_id",
            "portal_zona.visible",
            "portal_zona.x",
            "portal_zona.y",
          ].map((c) => `pedernal_app:${c}`), // 0078
          ...["actualizado_en", "actualizado_por", "fuera_de_vidriera", "oculto"].map(
            (c) => `pedernal_app:disponibilidad_de_producto.${c}`,
          ), // 0043 y 0174
          ...["actualizado_en", "actualizado_por", "sale", "seccion_de_vidriera_id"].map(
            (c) => `pedernal_app:conjunto_en_la_vidriera.${c}`,
          ), // 0212
          ...[
            "activa",
            "agrupar_en_vidriera",
            "agrupar_en_pos",
            "destacada",
            "forma_en_la_vidriera",
            "mayor_precio_primero",
            "nombre",
            "nombre_clave",
            "orden",
          ].map((c) => `pedernal_app:familia_de_producto.${c}`), // 0079, 0081, 0163 y 0169
          ...["actualizado_en", "actualizado_por", "destacado", "orden"].map(
            (c) => `pedernal_app:lugar_en_vidriera_de_producto.${c}`,
          ), // 0081
          "pedernal_app:miembro_de_familia.nombre_en_familia", // 0159
          "pedernal_app:miembro_de_familia.nombre_en_familia_clave", // 0159
          "pedernal_app:miembro_de_familia.quitado_en", // 0079
          "pedernal_app:miembro_de_familia.quitado_por", // 0079
          ...["texto", "activo", "orden"].map((c) => `pedernal_app:motivo.${c}`), // 0290
          "pedernal_app:seccion_de_vidriera.orden_de_renglones", // 0081
          "pedernal_app:seccion_de_vidriera.version_del_orden", // 0081
          "pedernal_app:presentacion_de_producto.activa",
          "pedernal_app:presentacion_de_producto.nombre",
          "pedernal_app:presentacion_de_producto.nombre_clave",
          "pedernal_app:punto_de_venta_de_la_ficha.activo",
          "pedernal_app:recepcion.anulada_en",
          "pedernal_app:recepcion.anulada_por",
          "pedernal_app:recepcion.confirmada_en",
          "pedernal_app:recepcion.confirmada_por",
          "pedernal_app:orden_de_compra.proveedor_id",
          "pedernal_app:orden_de_compra.sucursal_destino_id",
          "pedernal_app:orden_de_compra.fecha_de_entrega_prevista",
          "pedernal_app:orden_de_compra.estado",
          "pedernal_app:orden_de_compra.pedida_por",
          "pedernal_app:orden_de_compra.cerrada_por",
          "pedernal_app:orden_de_compra.anulada_por",
          "pedernal_app:orden_de_compra.motivo_de_anulacion",
          "pedernal_app:linea_de_orden.cantidad_pedida",
          "pedernal_app:linea_de_orden.precio_unitario",
          "pedernal_app:linea_de_orden.retirada",
          "pedernal_app:saldo_de_linea_de_orden.cantidad_recibida",
          "pedernal_app:diferencia_de_compra.estado",
          "pedernal_app:diferencia_de_compra.resolucion",
          "pedernal_app:diferencia_de_compra.motivo",
          "pedernal_app:diferencia_de_compra.resuelta_por",
          "pedernal_app:diferencia_de_compra.pedida_por",
          "pedernal_app:vinculo_de_diferencia.deshecho_en",
          "pedernal_app:vinculo_de_diferencia.deshecho_por",
          "pedernal_app:vinculo_de_diferencia.motivo_de_deshecho",
          "pedernal_app:cobertura_de_documento.cubierto_en_centavos",
          "pedernal_app:cobertura_de_documento.cubierta_de_cantidad",
          "pedernal_app:devolucion_a_proveedor.estado",
          "pedernal_app:devolucion_a_proveedor.anulada_por",
          "pedernal_app:devolucion_a_proveedor.motivo_de_anulacion",
          "pedernal_app:tolerancia_de_compras.tolerancia_de_cantidad",
          "pedernal_app:tolerancia_de_compras.tolerancia_de_precio",
          "pedernal_app:tolerancia_de_compras.tolerancia_de_importe",
          "pedernal_app:tolerancia_de_compras.tolerancia_de_recepcion",
          "pedernal_app:saldo_de_linea_de_orden.actualizado_en",
          "pedernal_app:recepcion.estado",
          "pedernal_app:recepcion.motivo_de_anulacion",
          "pedernal_app:saldo_de_linea_de_comprobante.cantidad_asignada",
          "pedernal_app:saldo_de_linea_de_recepcion.cantidad_asignada",
          "pedernal_app:saldo_de_linea_de_recepcion.cantidad_recibida",
          ...["estado", "resuelto_por", "resuelto_en", "motivo"].map(
            (c) => `pedernal_app:conteo_fisico.${c}`,
          ),
          "pedernal_app:sucursal.activa",
          "pedernal_app:sucursal.hora_de_corte", // 0007
          "pedernal_app:sucursal.nombre",
          // 0019: el contacto opcional de la sucursal (nada sobre el contacto congelado del comprobante: lo copia la base)
          ...["telefono", "correo", "web"].map((c) => `pedernal_app:sucursal.${c}`),
          "pedernal_app:traspaso_gerencia.estado",
          "pedernal_app:traspaso_gerencia.motivo",
          "pedernal_app:traspaso_gerencia.resuelto_en",
          "pedernal_app:traspaso_gerencia.saliente_persona_id",
          // 0007: la plataforma (solo un ADMIN, por las restrictivas) escribe marcas, dominios, planes y módulos
          "pedernal_plataforma:dominio.estado",
          "pedernal_plataforma:dominio.motivo",
          "pedernal_plataforma:dominio.verificado_en",
          "pedernal_plataforma:emisor.activo", // 0006
          "pedernal_plataforma:emisor.cuit", // 0006
          "pedernal_plataforma:empresa.cuit",
          "pedernal_plataforma:empresa.estado",
          "pedernal_plataforma:empresa.motivo_estado",
          "pedernal_plataforma:empresa.razon_social",
          "pedernal_plataforma:empresa.zona_horaria",
          "pedernal_plataforma:invitacion.estado",
          "pedernal_plataforma:invitacion.motivo_revocacion",
          "pedernal_plataforma:invitacion.reemplazada_por",
          "pedernal_plataforma:invitacion.revocada_en",
          "pedernal_plataforma:marca.estado", // 0007
          "pedernal_plataforma:membresia_tenant.activo",
          "pedernal_plataforma:modulo_de_empresa.activo", // 0007
          "pedernal_plataforma:persona.activo_global",
          "pedernal_plataforma:plan.estado", // 0007
          // captación: un ADMIN decide, `sistema` vence y anonimiza (los datos personales se anonimizan)
          ...[
            "estado",
            "decidida_por",
            "decidida_en",
            "motivo_de_rechazo",
            "nota_interna",
            "empresa_creada_id",
            "anonimizada_en",
            "email",
            "nombre_contacto",
            "nombre_negocio",
            "telefono",
            "cuit",
            "id_de_medicion",
            "atribucion",
          ].map((c) => `pedernal_plataforma:solicitud_de_alta.${c}`),
          "pedernal_plataforma:tenant.estado",
          "pedernal_plataforma:tenant.motivo_estado",
          "pedernal_plataforma:tenant.nombre",
          // 0027: la plataforma renombra y desactiva valores de las listas (solo un ADMIN, por las restrictivas)
          "pedernal_plataforma:valor_de_lista.nombre",
          "pedernal_plataforma:valor_de_lista.activo",
          "pedernal_plataforma:traspaso_gerencia.estado",
          "pedernal_plataforma:traspaso_gerencia.motivo",
          "pedernal_plataforma:traspaso_gerencia.resuelto_en",
          ...[
            "nombre_comercial",
            "modulos",
            "perillas",
            "estado",
            "numero",
            "motivo",
            "publicada_en",
            "publicada_por",
          ].map((c) => `pedernal_plataforma:version_de_plan.${c}`), // 0007
          ...[
            "nombre_visible",
            "tema",
            "aspecto", // 0014
            "logo",
            "vocabulario",
            "modulos_iniciales",
            "plan_por_defecto_id",
            "estado",
            "numero",
            "vigente_desde",
            "reemplaza_programada",
            "motivo",
            "confirmada_en",
            "confirmada_por",
          ].map((c) => `pedernal_plataforma:version_de_marca.${c}`), // 0007
          "pedernal_trabajos:trabajo.estado",
          "pedernal_trabajos:trabajo.intentos",
          "pedernal_trabajos:trabajo.proximo_intento",
          "pedernal_trabajos:trabajo.tomado_hasta",
          "pedernal_trabajos:trabajo.ultimo_error",
        ].sort(),
      );
    });

    it("los INSERT son por columna, con la lista exacta por rol: nadie da de alta una fila con creado_en, version, estado ni intentos a mano", async () => {
      const columnas = await filas<{ grantee: string; table_name: string; column_name: string }>(
        `select grantee, table_name, column_name from information_schema.column_privileges
         where table_schema = 'public' and grantee = any($1) and privilege_type = 'INSERT'
         order by 1, 2, 3`,
        [[...ROLES]],
      );
      const porRol = (rol: string) =>
        columnas
          .filter((c) => c.grantee === rol)
          .map((c) => `${c.table_name}.${c.column_name}`)
          .sort();
      const auditoriaDeEmpresa = [
        "empresa_id",
        "actor_persona_id",
        "accion",
        "entidad",
        "entidad_id",
        "antes",
        "despues",
      ].map((c) => `auditoria_empresa.${c}`);
      const invitacionEmitida = [
        "id",
        "tenant_id",
        "tipo",
        "email",
        "token_hash",
        "emitida_en",
        "vence_en",
        "emitida_por",
      ].map((c) => `invitacion.${c}`);
      const referenciaDeError = ["referencia", "accion", "motivo", "empresa_id", "persona_id"].map(
        (c) => `referencia_de_error.${c}`,
      );
      const traspasoDeLaEmpresa = [
        "empresa_id",
        "origen",
        "propuesto_por",
        "saliente_persona_id",
        "entrante_persona_id",
        "propuesto_en",
        "vence_en",
      ].map((c) => `traspaso_gerencia.${c}`);
      const traspasoDePlataforma = [
        "empresa_id",
        "origen",
        "entrante_persona_id",
        "propuesto_en",
        "vence_en",
      ].map((c) => `traspaso_gerencia.${c}`);
      const invitacionEmpresa = [
        "invitacion_id",
        "empresa_id",
        "tenant_id",
        "rol",
        "email",
        "token_hash",
        "estado",
        "tipo",
      ].map((c) => `invitacion_empresa.${c}`);
      // 0006 (H7 fiscal): ninguna toma `creado_en`, `version`, `estado` inicial ni los datos de la confirmación.
      const fiscalDeLaEmpresa = [
        ...[
          "id",
          "empresa_id",
          "calle",
          "numero",
          "piso",
          "departamento",
          "localidad",
          "provincia",
          "codigo_postal",
        ].map((c) => `domicilio.${c}`),
        ...[
          "id",
          "empresa_id",
          "emisor_id",
          "razon_social",
          "condicion_iva",
          "domicilio_fiscal_id",
          "inicio_actividades",
          "iibb_numero",
          "iibb_condicion",
          "creado_por",
        ].map((c) => `datos_fiscales.${c}`),
        ...["id", "empresa_id", "permitir_eleccion_manual", "creado_por"].map(
          (c) => `regla_emisor.${c}`,
        ),
        ...["id", "empresa_id", "emisor_id", "sucursal_id", "numero", "domicilio_id"].map(
          (c) => `punto_de_venta.${c}`,
        ),
        ...[
          "empresa_id",
          "punto_de_venta_id",
          "emisor_id",
          "tipo_comprobante",
          "ultimo_numero",
        ].map((c) => `serie_comprobante.${c}`),
      ];
      // 0009 (facturación): el comprobante nace completo (sin estado, envíos, número ni CAE); los renglones, el
      // desglose y los intentos son de solo inserción; el certificado y el ticket de acceso.
      const facturacion = [
        ...[
          "id",
          "empresa_id",
          "emisor_id",
          "punto_de_venta_id",
          "ambiente",
          "origen_tipo",
          "origen_id",
          "clase",
          "tipo_comprobante",
          "concepto",
          "servicio_desde",
          "servicio_hasta",
          "vencimiento_pago",
          "moneda",
          "modo_de_precio",
          "total",
          "neto_gravado",
          "iva",
          "exento",
          "no_gravado",
          "datos_fiscales_id",
          "emisor_cuit",
          "emisor_razon_social",
          "emisor_condicion_iva",
          "emisor_domicilio_fiscal",
          "emisor_inicio_actividades",
          "emisor_iibb_numero",
          "emisor_iibb_condicion",
          "punto_de_venta_numero",
          "punto_de_venta_domicilio",
          "receptor_parte_id",
          "receptor_nombre",
          "receptor_documento_tipo",
          "receptor_documento_numero",
          "receptor_condicion_iva",
          "receptor_domicilio",
          "comprobante_asociado_id",
          "motivo",
          "huella",
          "version_de_representacion",
          "creado_por",
          "condicion_de_venta", // 0188 (DEC-FIS-045): la elige quien emite
          "importe_a_cuenta", // 0276: lo que va a la cuenta cuando es menos que el total
        ].map((c) => `comprobante.${c}`),
        ...[
          "empresa_id",
          "comprobante_id",
          "posicion",
          "descripcion",
          "cantidad",
          "precio_unitario",
          "descuento",
          "alicuota",
          "importe",
          "unidad", // 0029
          "codigo", // 0203
        ].map((c) => `comprobante_linea.${c}`),
        ...["empresa_id", "comprobante_id", "alicuota", "total", "neto", "iva"].map(
          (c) => `comprobante_alicuota.${c}`,
        ),
        ...[
          "id",
          "empresa_id",
          "comprobante_id",
          "operacion",
          "numero",
          "desenlace",
          "mensajes",
          "respuesta",
          "huella_pedido",
          "iniciado_en",
          "duracion_ms",
        ].map((c) => `intento_arca.${c}`),
        ...[
          "id",
          "empresa_id",
          "emisor_id",
          "ambiente",
          "alias",
          "cuit_titular",
          "pedido_pem",
          "clave_cifrada",
          "clave_nonce",
          "clave_etiqueta",
          "clave_kid",
          "creado_por",
        ].map((c) => `certificado_arca.${c}`),
        ...["empresa_id", "certificado_id", "servicio"].map((c) => `acceso_arca.${c}`),
        "serie_comprobante.ambiente",
      ];
      // 0007: la empresa fija el nivel de sus controles; la plataforma escribe lo de marcas y planes.
      const nivelDeControl = ["empresa_id", "sucursal_id", "control", "nivel"].map(
        (c) => `nivel_de_control.${c}`,
      );
      const marcasYPlanes = [
        ...["codigo", "marca_padre_id"].map((c) => `marca.${c}`),
        // 0161: el alta siembra el Efectivo de la empresa (solo insertar, y solo ese medio: lo fija la política).
        ...["id", "empresa_id", "tipo", "nombre"].map((c) => `medio_de_pago.${c}`),
        ...[
          "host",
          "superficie",
          "duenio_marca_id",
          "duenio_empresa_id",
          "titular",
          "es_canonico",
          "registrado_por",
        ].map((c) => `dominio.${c}`),
        // 0094: la plataforma publica versiones de plantilla y fija pisos
        ...["clave", "numero", "acciones", "autor"].map((c) => `version_de_plantilla.${c}`),
        ...["accion", "tipo", "autor"].map((c) => `piso_de_plataforma.${c}`),
        "plan.codigo",
        ...["plan_id", "nombre_comercial", "modulos", "perillas"].map(
          (c) => `version_de_plan.${c}`,
        ),
        ...[
          "marca_id",
          "nombre_visible",
          "tema",
          "aspecto", // 0014
          "logo",
          "vocabulario",
          "modulos_iniciales",
          "plan_por_defecto_id",
        ].map((c) => `version_de_marca.${c}`),
        ...[
          "tenant_id",
          "numero",
          "version_de_plan_id",
          "vigente_desde",
          "origen",
          "reemplaza_programada",
          "motivo",
          "asignado_por",
        ].map((c) => `plan_de_tenant.${c}`),
        // 0089 (política de cambio de plan)
        ...[
          "version",
          "dias_de_anticipacion_de_suba",
          "dias_de_anticipacion_de_baja",
          "dias_de_arrepentimiento",
          "motivo",
          "definida_por",
        ].map((c) => `politica_de_cambio_de_plan.${c}`),
        ...["tenant_id", "numero", "sentido", "politica_version", "arrepentimiento_hasta"].map(
          (c) => `condiciones_de_cambio_de_plan.${c}`,
        ),
        // 0153: el tope de consumidor final (la plataforma inserta por columna; `id` y `cargado_en` los pone la base)
        ...[
          "numero",
          "importe_en_centavos",
          "moneda",
          "vigente_desde",
          "norma",
          "cargado_por",
          "motivo",
          "anula_a",
        ].map((c) => `tope_de_consumidor_final.${c}`),
        ...["tenant_id", "numero_arrepentido", "numero_nuevo", "motivo", "registrado_por"].map(
          (c) => `arrepentimiento_de_plan.${c}`,
        ),
        ...[
          "tenant_id",
          "empresa_id",
          "perilla",
          "numero",
          "valor",
          "vigente_desde",
          "reemplaza_programada",
          "motivo",
          "asignado_por",
        ].map((c) => `ajuste_de_perilla.${c}`),
        // 0450: perfil por empresa (solo la plataforma lo escribe)
        ...[
          "id",
          "codigo",
          "numero",
          "nombre",
          "vocabulario",
          "modulos",
          "motivo",
          "creado_por",
        ].map((c) => `perfil_de_rubro.${c}`),
        ...["id", "empresa_id", "numero", "perfiles", "motivo", "asignado_por"].map(
          (c) => `perfil_de_empresa.${c}`,
        ),
        ...["empresa_id", "modulo"].map((c) => `modulo_de_empresa.${c}`),
        "tenant.marca_id",
      ];
      const catalogo = [
        // 0025: el catálogo (la base fija version, creado_en, y el resto de los contadores)
        ...[
          "cantidad",
          "empresa_id",
          "escala_con_tamano",
          "insumo_id",
          "numero",
          "version_de_opcion_id",
        ].map((c) => `consumo_de_opcion.${c}`),
        ...["creado_por", "empresa_id", "id", "producto_destino_id", "producto_origen_id"].map(
          (c) => `copia_de_opciones.${c}`,
        ),
        // 0043: la carta pública y el botón «Ocultar»
        ...[
          "cara",
          "codigo",
          "color_propio",
          "creado_por",
          "empresa_id",
          "estado",
          "id",
          "logo_cuenta",
          "logo_extension",
          "logo_id_publico",
          "logo_proveedor",
          "logo_version",
          "lugar",
          "mensaje_de_portada",
          "modelo",
          "nombre",
          "nombre_de_direccion",
          "portada_cuenta",
          "portada_extension",
          "portada_id_publico",
          "portada_proveedor",
          "portada_version",
          "red_facebook",
          "red_instagram",
          "red_ubicacion",
          "red_whatsapp",
          "rubro",
          "sucursal_id",
        ].map((c) => `vidriera_publica.${c}`), // 0043, 0077 y 0123 a 0125
        // 0102: las cuentas de imagen declaradas (lo que escribe la aplicación al declarar; el retiro va por UPDATE)
        ...[
          "id",
          "empresa_id",
          "proveedor",
          "cuenta",
          "clave_idempotencia",
          "huella",
          "declarada_por",
        ].map((c) => `cuenta_de_imagen_declarada.${c}`),
        // 0077: el color de la empresa para sus cartas (una fila por empresa)
        ...["color_principal", "creado_por", "empresa_id"].map(
          (c) => `identidad_de_vidriera_de_empresa.${c}`,
        ),
        // 0078: el portal de la vidriera, sus tarjetas (variante A) y sus zonas (variante B)
        ...[
          "portal_de_empresa.codigo",
          "portal_de_empresa.color_detras",
          "portal_de_empresa.color_encabezado",
          "portal_de_empresa.color_pagina",
          "portal_de_empresa.creado_por",
          "portal_de_empresa.empresa_id",
          "portal_de_empresa.id",
          "portal_de_empresa.imagen_cuenta",
          "portal_de_empresa.imagen_extension",
          "portal_de_empresa.imagen_id_publico",
          "portal_de_empresa.imagen_proveedor",
          "portal_de_empresa.imagen_version",
          "portal_de_empresa.linea_superior",
          "portal_de_empresa.logo_cuenta",
          "portal_de_empresa.logo_extension",
          "portal_de_empresa.logo_id_publico",
          "portal_de_empresa.logo_proveedor",
          "portal_de_empresa.logo_version",
          "portal_de_empresa.logo_visible",
          "portal_de_empresa.titulo",
          "portal_de_empresa.variante",
          "portal_tarjeta.empresa_id",
          "portal_tarjeta.foto_cuenta",
          "portal_tarjeta.foto_extension",
          "portal_tarjeta.foto_id_publico",
          "portal_tarjeta.foto_proveedor",
          "portal_tarjeta.foto_version",
          "portal_tarjeta.nombre",
          "portal_tarjeta.orden",
          "portal_tarjeta.portal_id",
          "portal_tarjeta.sucursal_id",
          "portal_tarjeta.telefono",
          "portal_tarjeta.visible",
          "portal_zona.alto",
          "portal_zona.ancho",
          "portal_zona.empresa_id",
          "portal_zona.id",
          "portal_zona.portal_id",
          "portal_zona.sucursal_id",
          "portal_zona.visible",
          "portal_zona.x",
          "portal_zona.y",
        ],
        ...[
          "actualizado_en",
          "actualizado_por",
          "empresa_id",
          "fuera_de_vidriera",
          "oculto",
          "producto_id",
          "sucursal_id",
        ].map((c) => `disponibilidad_de_producto.${c}`),
        ...[
          "actualizado_en",
          "actualizado_por",
          "empresa_id",
          "producto_id",
          "sale",
          "seccion_de_vidriera_id",
          "sucursal_id",
        ].map((c) => `conjunto_en_la_vidriera.${c}`), // 0212
        ...[
          "aplicada_en",
          "aplicada_por",
          "empresa_id",
          "familia_id",
          "huella",
          "id",
          "precios_escritos",
          "precios_sin_cambio",
        ].map((c) => `aplicacion_de_precio_de_familia.${c}`),
        ...[
          "activa",
          "agrupar_en_vidriera",
          "agrupar_en_pos",
          "creado_por",
          "destacada",
          "empresa_id",
          // Sin `forma_en_la_vidriera` (0163): la familia nace sin forma elegida y esa columna solo se cambia con UPDATE (el INSERT no la otorga).
          "id",
          "nombre",
          "nombre_clave",
          "orden",
        ].map((c) => `familia_de_producto.${c}`),
        ...[
          "actualizado_en",
          "actualizado_por",
          "destacado",
          "empresa_id",
          "orden",
          "producto_id",
        ].map((c) => `lugar_en_vidriera_de_producto.${c}`),
        ...[
          "agregado_en",
          "agregado_por",
          "empresa_id",
          "familia_id",
          "id",
          "nombre_en_familia",
          "nombre_en_familia_clave",
          "posicion",
          "producto_id",
        ].map((c) => `miembro_de_familia.${c}`),
        ...[
          "activo",
          "admite_varias",
          "aparece_en_la_guia", // 0127
          "clase",
          "empresa_id",
          "es_obligatorio",
          "es_tamano",
          "id",
          "nombre",
          "nombre_clave",
          "orden",
          "producto_id",
          "se_muestra_en_vidriera",
        ].map((c) => `grupo_de_elecciones.${c}`),
        ...["empresa_id", "ficha_id", "grupo_id", "id", "nombre_clave", "orden", "producto_id"].map(
          (c) => `opcion.${c}`,
        ), // 0126: ficha_id
        // 0126: la ficha de la opción (la base fija version, creado_en y actualizado_en)
        ...[
          "activa",
          "creado_por",
          "descripcion",
          "empresa_id",
          "grupo_clave",
          "id",
          "nombre",
          "nombre_clave",
        ].map((c) => `ficha_de_opcion.${c}`),
        ...[
          "cargado_por",
          "empresa_id",
          "id",
          "iva_incluido",
          "moneda",
          "opcion_id",
          "paso_minimo",
          "precio",
          "producto_id",
          "sucursal_id",
          "unidad_id",
          "vigente_desde",
        ].map((c) => `precio_de_venta.${c}`),
        ...[
          "alicuota_iva",
          "clase_de_uso",
          "codigo",
          "codigo_de_barras",
          "creado_por",
          "descripcion_en_vidriera",
          "dimension",
          "empresa_id",
          "falta_completar",
          "foto_cuenta", // 0179 (DEC-CAT-044)
          "foto_extension",
          "foto_id_publico",
          "foto_proveedor",
          "foto_version",
          "foto_visible",
          "id",
          "nombre",
          "nombre_clave",
          "nombre_de_cocina",
          "paso_minimo",
          "seccion_de_vidriera_id",
          "tipo",
          "unidad_base_id",
          "unidad_de_venta_id",
        ].map((c) => `producto.${c}`),
        ...["empresa_id", "id", "nombre", "nombre_clave", "orden"].map(
          (c) => `seccion_de_vidriera.${c}`,
        ),
        // 0045: la clasificación comercial
        ...["empresa_id", "id", "nombre", "nombre_clave", "padre_id"].map(
          (c) => `nodo_de_clasificacion.${c}`,
        ),
        // 0094: los roles propios y sus versiones (solo inserción)
        ...["empresa_id", "id", "nombre", "nombre_clave", "plantilla_origen"].map(
          (c) => `rol_de_empresa.${c}`,
        ),
        ...["acciones", "creado_en", "creado_por", "empresa_id", "numero", "rol_id"].map(
          (c) => `version_de_rol.${c}`,
        ),
        // 0130: la imputación del gasto por sucursal (solo inserción; la fecha de registro la pone la base)
        ...["comprobante_id", "empresa_id", "numero", "porcentaje", "sucursal_id"].map(
          (c) => `imputacion_de_comprobante.${c}`,
        ),
        // 0132: el ajuste de imputación de un gasto y su reparto (solo inserción; la fecha de registro la pone la base)
        ...[
          "clave_idempotencia",
          "comprobante_id",
          "empresa_id",
          "huella",
          "motivo",
          "numero",
          "registrado_por",
          "regla_de_reparto", // 0235
        ].map((c) => `ajuste_de_imputacion.${c}`),
        ...[
          "ajuste_numero",
          "comprobante_id",
          "empresa_id",
          "numero",
          "porcentaje",
          "sucursal_id",
        ].map((c) => `imputacion_de_ajuste.${c}`),
        // 0133: el pago a cuenta, sus medios, sus retenciones y los datos de sus certificados (solo inserción; `archivo_id` de la retención NO se escribe: nace cerrado)
        ...[
          "anula_a",
          "caja_id",
          "clave_idempotencia",
          "empresa_id",
          "fecha_de_pago",
          "huella",
          "id",
          "importe",
          "motivo_de_anulacion",
          "motivo_de_caja",
          "proveedor_id",
          "registrado_por",
          "tipo",
        ].map((c) => `pago_a_proveedor.${c}`),
        ...["empresa_id", "importe", "medio", "numero", "pago_id"].map(
          (c) => `medio_de_pago_a_proveedor.${c}`,
        ),
        // 0195: los adjuntos de Compras (la subida pedida y el adjunto confirmado; solo inserción: anular es una fila espejo)
        ...[
          "clave_idempotencia",
          "clave_pendiente",
          "comprobante_id",
          "creada_por",
          "empresa_id",
          "huella_sha256",
          "id",
          "nombre_original",
          "pago_id",
          "tamano_declarado",
          "tipo_de_contenido",
        ].map((c) => `subida_de_archivo.${c}`),
        ...[
          "anula_a",
          "clave_del_objeto",
          "comprobante_id",
          "empresa_id",
          "huella_sha256",
          "id",
          "motivo_de_anulacion",
          "nombre_original",
          "pago_id",
          "registrado_por",
          "subida_id",
          "tamano_en_bytes",
          "tipo_de_contenido",
        ].map((c) => `archivo_adjunto.${c}`),
        // 0196: el pedido de pago a Administración (solo inserción; `numero` lo pone la base)
        ...["cargado_por", "direccion", "empresa_id", "version"].map(
          (c) => `destinatario_de_pedidos.${c}`,
        ),
        ...[
          "anula_a",
          "clave_idempotencia",
          "destinatario",
          "empresa_id",
          "huella",
          "id",
          "moneda",
          "motivo_de_anulacion",
          "nota",
          "proveedor_id",
          "registrado_por",
          "token_de_respuesta",
          "total",
        ].map((c) => `pedido_de_pago.${c}`),
        ...["comprobante_id", "empresa_id", "importe_pedido", "numero", "pedido_id"].map(
          (c) => `pedido_de_pago_factura.${c}`,
        ),
        ...["adjunto_id", "empresa_id", "pedido_id", "tamano_en_bytes"].map(
          (c) => `pedido_de_pago_archivo.${c}`,
        ),
        ...[
          "empresa_id",
          "id",
          "id_del_proveedor",
          "intento",
          "message_id",
          "motivo",
          "pedido_id",
          "resultado",
        ].map((c) => `envio_de_pedido.${c}`),
        // 0206: las respuestas por correo a un pedido (solo inserción)
        ...[
          "asunto",
          "autenticidad", // 0208
          "cuerpo",
          "empresa_id",
          "estado",
          "id",
          "mensaje_externo",
          "pedido_id",
          "recibida_en",
          "remitente",
        ].map((c) => `respuesta_de_pedido.${c}`),
        // 0207: el cierre de un pedido de pago (solo inserción)
        ...["cerrado_por", "empresa_id", "id", "pedido_id"].map((c) => `cierre_de_pedido.${c}`),
        // 0280: el correo sin pedido, los adjuntos recibidos y su marca de revisión (solo inserción)
        ...[
          "asunto",
          "autenticidad",
          "cuerpo",
          "empresa_id",
          "id",
          "mensaje_externo",
          "recibida_en",
          "remitente",
        ].map((c) => `correo_sin_pedido.${c}`),
        ...[
          "clave_del_objeto",
          "correo_id",
          "empresa_id",
          "huella_sha256",
          "id",
          "id_externo",
          "incrustado",
          "motivo_de_rechazo",
          "nombre",
          "respuesta_id",
          "resultado",
          "tamano_en_bytes",
          "tipo_de_contenido",
        ].map((c) => `adjunto_de_respuesta.${c}`),
        // 0281: la cuenta bancaria del proveedor, el candado, los rebotes y los reenvíos
        "contacto_anterior_de_parte.id",
        "contacto_anterior_de_parte.empresa_id",
        "contacto_anterior_de_parte.parte_id",
        "contacto_anterior_de_parte.medio",
        "contacto_anterior_de_parte.valor_anterior",
        "cuenta_bancaria_del_proveedor.id",
        "cuenta_bancaria_del_proveedor.empresa_id",
        "cuenta_bancaria_del_proveedor.proveedor_id",
        "cuenta_bancaria_del_proveedor.moneda",
        "cuenta_bancaria_del_proveedor.version",
        "cuenta_bancaria_del_proveedor.titular",
        "cuenta_bancaria_del_proveedor.cuit_titular",
        "cuenta_bancaria_del_proveedor.banco",
        "cuenta_bancaria_del_proveedor.cbu",
        "cuenta_bancaria_del_proveedor.alias",
        "cuenta_bancaria_del_proveedor.cargado_por",
        "confirmacion_fiscal_de_comprobante.empresa_id", // 0335
        "confirmacion_fiscal_de_comprobante.comprobante_id", // 0335
        "confirmacion_fiscal_de_comprobante.condicion_de_iva", // 0335
        "confirmacion_fiscal_de_comprobante.credito_fiscal", // 0335
        "confirmacion_fiscal_de_comprobante.confirmado_por", // 0335
        "confirmacion_fiscal_de_comprobante.clave_idempotencia", // 0335
        "confirmacion_fiscal_de_comprobante.huella", // 0335
        "confirmacion_de_cuenta.empresa_id",
        "confirmacion_de_cuenta.cuenta_id",
        "confirmacion_de_cuenta.medio",
        "confirmacion_de_cuenta.contacto",
        "confirmacion_de_cuenta.como",
        "confirmacion_de_cuenta.atendio",
        "confirmacion_de_cuenta.hablado_el",
        "confirmacion_de_cuenta.origen_del_contacto",
        "confirmacion_de_cuenta.contacto_anterior",
        "confirmacion_de_cuenta.confirmado_por",
        "problema_de_cuenta.empresa_id",
        "problema_de_cuenta.cuenta_id",
        "problema_de_cuenta.avisado_por",
        "problema_de_cuenta.detalle",
        "problema_de_cuenta.registrado_por",
        "pedido_cuenta.empresa_id",
        "pedido_cuenta.pedido_id",
        "pedido_cuenta.numero_de_envio",
        "pedido_cuenta.cuenta_id",
        "pago_cuenta.empresa_id",
        "pago_cuenta.pago_id",
        "pago_cuenta.cuenta_id",
        "rebote_de_pedido.empresa_id",
        "rebote_de_pedido.pedido_id",
        "rebote_de_pedido.numero_de_envio",
        "reenvio_de_pedido.empresa_id",
        "reenvio_de_pedido.pedido_id",
        "reenvio_de_pedido.numero_de_envio",
        "reenvio_de_pedido.motivo",
        "reenvio_de_pedido.destinatario",
        "reenvio_de_pedido.pedido_por",
        "envio_por_otro_medio.empresa_id", // 0336
        "envio_por_otro_medio.pedido_id", // 0336
        "envio_por_otro_medio.registrado_por", // 0336
        "envio_de_pedido.numero_de_envio",
        "aviso_de_cambio.empresa_id",
        "aviso_de_cambio.pedido_id",
        "aviso_de_cambio.comprobante_id",
        "aviso_de_cambio.tipo",
        "aviso_de_cambio.firma",
        "aviso_de_cambio.importe",
        "aviso_de_cambio.nuevo",
        "aviso_de_cambio.total",
        "aviso_de_cambio.con_respuesta",
        "envio_de_aviso.empresa_id",
        "envio_de_aviso.aviso_id",
        "envio_de_aviso.intento",
        "envio_de_aviso.resultado",
        "envio_de_pedido.asunto",
        "respuesta_de_pago_a_cuenta_sobre_pedido.empresa_id",
        "respuesta_de_pago_a_cuenta_sobre_pedido.pago_id",
        "respuesta_de_pago_a_cuenta_sobre_pedido.comprobante_id",
        "respuesta_de_pago_a_cuenta_sobre_pedido.pedido_id",
        "respuesta_de_pago_a_cuenta_sobre_pedido.es_del_pedido",
        "respuesta_de_pago_a_cuenta_sobre_pedido.respondido_por",
        "respuesta_de_aplicacion_sobre_pedido.empresa_id",
        "respuesta_de_aplicacion_sobre_pedido.clave",
        "respuesta_de_aplicacion_sobre_pedido.pago_id",
        "respuesta_de_aplicacion_sobre_pedido.comprobante_id",
        "respuesta_de_aplicacion_sobre_pedido.pedido_id",
        "respuesta_de_aplicacion_sobre_pedido.es_del_pedido",
        "respuesta_de_aplicacion_sobre_pedido.respondido_por",
        "respuesta_de_pago_sobre_pedido.empresa_id",
        "respuesta_de_pago_sobre_pedido.pago_id",
        "respuesta_de_pago_sobre_pedido.pedido_id",
        "respuesta_de_pago_sobre_pedido.es_del_pedido",
        "respuesta_de_pago_sobre_pedido.respondido_por",
        "confirmacion_de_cuenta.detalle_del_origen",
        ...["cantidad", "correo_id", "empresa_id", "respuesta_id"].map(
          (c) => `revision_de_adjuntos.${c}`,
        ),
        // 0221: la marca de «Nota de crédito pendiente» y el vínculo devolución-nota (solo inserción)
        "devolucion_a_proveedor.nota_pendiente",
        ...["devolucion_id", "empresa_id", "nota_id", "registrado_por"].map(
          (c) => `devolucion_cubierta_por_nota.${c}`,
        ),
        // 0197: la devolución hecha sin la nota de crédito de un ticket facturado (solo inserción; sin UPDATE ni DELETE)
        ...[
          "autorizada_en",
          "autorizada_por",
          "cobranza_id",
          "devolucion_id",
          "empresa_id",
          "importe",
          "moneda",
          "motivo",
        ].map((c) => `devolucion_sin_nota_de_credito.${c}`),
        // 0199: la marca de que una nota de crédito de venta ya se aplicó a la cuenta del cliente (solo inserción; sin UPDATE ni DELETE)
        ...[
          "aplicada_en",
          "aplicada_por",
          "asiento_id",
          "asignado",
          "comprobante_id",
          "empresa_id",
          "excedente",
          "excedente_asiento_id",
          "factura_id", // 0210
          "imputado",
          "moneda",
          "motivo_sin_efecto",
          "resultado",
          "ticket_id",
        ].map((c) => `nota_de_credito_aplicada_a_cuenta.${c}`),
        // 0209: la marca de que una factura emitida a mano ya se cargó a la cuenta del cliente (solo inserción; sin UPDATE ni DELETE)
        ...[
          "asiento_id",
          "cargada_en",
          "cargada_por",
          "comprobante_id",
          "empresa_id",
          "importe",
          "moneda",
          "motivo_sin_efecto",
          "resultado",
        ].map((c) => `factura_cargada_a_cuenta.${c}`),
        // 0277: el saldo inicial de un cliente (alta)
        ...[
          "empresa_id",
          "parte_id",
          "sucursal_id",
          "importe",
          "asiento_id",
          "clave_idempotencia",
          "cargado_por",
          "cargado_en",
        ].map((c) => `saldo_inicial_del_cliente.${c}`),
        // 0211: la compensación entre las dos cuentas de una parte (solo inserción; sin UPDATE ni DELETE)
        ...[
          "asiento_a_cobrar_id",
          "asiento_a_pagar_id",
          "clave",
          "empresa_id",
          "huella",
          "importe",
          "moneda",
          "parte_id",
          "referencia",
          "registrada_en",
          "registrada_por",
        ].map((c) => `compensacion_de_saldo.${c}`),
        ...[
          "alicuota",
          "anula_a",
          "base",
          "descripcion",
          "empresa_id",
          "fecha_del_certificado",
          "id",
          "importe",
          "motivo_de_anulacion",
          "numero",
          "numero_de_certificado",
          "pago_id",
          "referencia",
          "regimen_o_codigo",
          "registrado_por",
          "tipo",
        ].map((c) => `retencion_de_pago.${c}`),
        ...[
          "alicuota",
          "base",
          "clave_idempotencia",
          "empresa_id",
          "fecha_del_certificado",
          "huella",
          "motivo",
          "numero",
          "numero_de_certificado",
          "referencia",
          "regimen_o_codigo",
          "registrado_por",
          "retencion_id",
        ].map((c) => `dato_de_retencion.${c}`),
        // 0136: el reintegro de un proveedor y sus medios (solo inserción)
        ...[
          "anula_a",
          "clave_idempotencia",
          "empresa_id",
          "fecha_de_cobro",
          "huella",
          "id",
          "importe",
          "motivo",
          "motivo_de_anulacion",
          "proveedor_id",
          "registrado_por",
        ].map((c) => `reintegro_de_proveedor.${c}`),
        ...["empresa_id", "importe", "medio", "numero", "reintegro_id"].map(
          (c) => `medio_de_reintegro.${c}`,
        ),
        // 0129: los rubros de gasto (la versión, la fecha y el activo no se escriben a mano)
        ...["codigo_contable", "creado_por", "empresa_id", "id", "nombre", "nombre_clave"].map(
          (c) => `rubro_de_gasto.${c}`,
        ),
        // 0046: el vínculo del producto con vigencia (solo inserción: sin UPDATE por columna)
        ...["cargado_por", "empresa_id", "id", "nodo_id", "producto_id", "vigente_desde"].map(
          (c) => `clasificacion_de_producto.${c}`,
        ),
        ...[
          "cargada_por",
          "creado_en",
          "empresa_id",
          "factor_de_tamano",
          "id",
          "iva_incluido",
          "moneda",
          "nombre",
          "numero",
          "opcion_id",
          "recargo",
        ].map((c) => `version_de_opcion.${c}`),
      ];
      expect(porRol("pedernal_app")).toEqual(
        [
          ...auditoriaDeEmpresa,
          // 0290: motivos por empresa (ni `activo` ni `fijo` ni `version` se cargan a mano)
          // 0490: la consulta nace NUEVA (ni `estado` ni `version` se cargan a mano; `para_revisar` es del formulario)
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "origen",
            "nombre",
            "telefono",
            "email",
            "entrada",
            "salida",
            "adultos",
            "menores",
            "mensaje",
            "creada_por",
            "recibida_en",
          ].map((c) => `consulta.${c}`),
          "ocupacion_de_agenda.consulta_id", // 0491
          "ocupacion_de_agenda.vence_en",
          ...["id", "empresa_id", "lista", "tipo", "texto", "orden", "creado_por"].map(
            (c) => `motivo.${c}`,
          ),
          // 0225: orden de compra y expediente
          "referencia_de_presupuesto.id",
          "referencia_de_presupuesto.empresa_id",
          "referencia_de_presupuesto.sucursal_id",
          "referencia_de_presupuesto.presupuesto_id",
          "referencia_de_presupuesto.clase",
          "referencia_de_presupuesto.numero",
          "referencia_de_presupuesto.situacion",
          "referencia_de_presupuesto.revision",
          "referencia_de_presupuesto.tipo_de_contenido",
          "referencia_de_presupuesto.tamano_en_bytes",
          "referencia_de_presupuesto.huella_sha256",
          "referencia_de_presupuesto.clave_del_objeto",
          "referencia_de_presupuesto.registrada_por",
          "referencia_de_presupuesto.registrada_en",
          // 0224: el PDF firmado
          "emision_de_presupuesto.id",
          "emision_de_presupuesto.empresa_id",
          "emision_de_presupuesto.sucursal_id",
          "emision_de_presupuesto.presupuesto_id",
          "emision_de_presupuesto.revision",
          "emision_de_presupuesto.plantilla_id",
          "emision_de_presupuesto.razon_social",
          "emision_de_presupuesto.cuit",
          "emision_de_presupuesto.domicilio",
          "emision_de_presupuesto.telefono",
          "emision_de_presupuesto.correo",
          "emision_de_presupuesto.web",
          "emision_de_presupuesto.logo_url",
          "emision_de_presupuesto.tamano_en_bytes",
          "emision_de_presupuesto.huella_sha256",
          "emision_de_presupuesto.clave_del_objeto",
          "emision_de_presupuesto.firmada_por",
          "emision_de_presupuesto.firmada_en",
          // 0223: la plantilla del documento y la imagen de la firma
          "archivo_de_presupuesto.id",
          "archivo_de_presupuesto.empresa_id",
          "archivo_de_presupuesto.tipo_de_contenido",
          "archivo_de_presupuesto.tamano_en_bytes",
          "archivo_de_presupuesto.huella_sha256",
          "archivo_de_presupuesto.clave_del_objeto",
          "archivo_de_presupuesto.cargado_por",
          "plantilla_de_presupuesto.id",
          "plantilla_de_presupuesto.empresa_id",
          "plantilla_de_presupuesto.version",
          "plantilla_de_presupuesto.banco",
          "plantilla_de_presupuesto.tipo_de_cuenta",
          "plantilla_de_presupuesto.cbu",
          "plantilla_de_presupuesto.alias",
          "plantilla_de_presupuesto.firmante",
          "plantilla_de_presupuesto.cargo",
          "plantilla_de_presupuesto.firma_id",
          "plantilla_de_presupuesto.huella",
          "plantilla_de_presupuesto.creada_por",
          "plantilla_de_presupuesto.titular",
          // 0218: presupuestos
          "contador_de_presupuesto.empresa_id",
          "contador_de_presupuesto.ultimo",
          "presupuesto.creado_por",
          "presupuesto.dado_de_alta_en",
          "presupuesto.destinatario",
          "presupuesto.empresa_id",
          "presupuesto.huella",
          "presupuesto.id",
          "presupuesto.modo_de_precio",
          "presupuesto.numero",
          "presupuesto.parte_id",
          "presupuesto.reemplaza_a",
          "presupuesto.servicio_desde",
          "presupuesto.servicio_hasta",
          "presupuesto.subtitulo",
          "presupuesto.sucursal_id",
          "presupuesto.titulo",
          "presupuesto.total",
          "presupuesto.validez_hasta",
          "presupuesto_renglon.adultos",
          "presupuesto_renglon.alicuota",
          "presupuesto_renglon.cantidad",
          "presupuesto_renglon.categoria_id",
          "presupuesto_renglon.codigo",
          "presupuesto_renglon.descripcion",
          "presupuesto_renglon.descuento",
          "presupuesto_renglon.empresa_id",
          "presupuesto_renglon.entrada",
          "presupuesto_renglon.fecha",
          "presupuesto_renglon.importe",
          "presupuesto_renglon.menores",
          "presupuesto_renglon.opcion_ids",
          "presupuesto_renglon.origen",
          "presupuesto_renglon.posicion",
          "presupuesto_renglon.precio_id",
          "presupuesto_renglon.precio_unitario",
          "presupuesto_renglon.presupuesto_id",
          "presupuesto_renglon.producto_id",
          "presupuesto_renglon.revision",
          "presupuesto_renglon.salida",
          "presupuesto_renglon.seccion_posicion",
          "presupuesto_renglon.sucursal_id",
          "presupuesto_renglon.tarifa_id",
          "presupuesto_renglon.unidad",
          "presupuesto_seccion.descripcion",
          "presupuesto_seccion.empresa_id",
          "presupuesto_seccion.posicion",
          "presupuesto_seccion.presupuesto_id",
          "presupuesto_seccion.revision",
          "presupuesto_seccion.titulo",
          ...nivelDeControl,
          ...["empresa_id", "persona_id", "sucursal_id"].map((c) => `asignacion_sucursal.${c}`),
          ...invitacionEmitida,
          ...invitacionEmpresa,
          ...["invitacion_id", "empresa_id", "sucursal_id"].map((c) => `invitacion_sucursal.${c}`),
          ...["empresa_id", "persona_id", "rol", "invitacion_id"].map((c) => `membresia.${c}`),
          ...referenciaDeError,
          "persona.email",
          "sucursal.empresa_id",
          "sucursal.nombre",
          ...["telefono", "correo", "web"].map((c) => `sucursal.${c}`), // 0019
          // 0026: la jornada nace ABIERTA y sin marcas; la foto de controles entra completa al cerrar
          ...["empresa_id", "sucursal_id", "fecha_negocio"].map((c) => `jornada_de_sucursal.${c}`),
          // 0119: el servicio nace ABIERTO (quién lo abre lo fija un disparador desde el contexto firmado)
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "fecha_negocio",
            "numero",
            "abierto_en",
            "abierto_por",
          ].map((c) => `servicio_de_sucursal.${c}`),
          ...[
            "empresa_id",
            "sucursal_id",
            "fecha_negocio",
            "modulo",
            "clave",
            "severidad",
            "cantidad",
            "reconocido",
            "reconocido_en",
            "reconocido_por",
            "texto",
          ].map((c) => `control_de_jornada_cerrada.${c}`),
          // 0027: lo que escribe la aplicación en caja (los `pide_*`, el sello y `diferencia` nunca se dan de alta a mano)
          ...["empresa_id", "sucursal_id", "nombre"].map((c) => `caja.${c}`),
          ...["empresa_id", "tipo", "nombre"].map((c) => `medio_de_pago.${c}`),
          ...["empresa_id", "tipo", "nombre", "identificador_externo", "sucursal_id"].map(
            (c) => `cuenta_de_cobro.${c}`,
          ),
          ...[
            "empresa_id",
            "caja_id",
            "fecha_negocio",
            "hora_de_corte",
            "zona_horaria",
            "abierta_en",
            "abierta_por",
            "clave_idempotencia",
            "huella",
          ].map((c) => `sesion_caja.${c}`),
          ...[
            "empresa_id",
            "sesion_id",
            "clase",
            "medio_de_pago_id",
            "cuenta_de_cobro_id",
            "moneda",
            "importe",
            "motivo",
            "anula_a",
            "corrige_jornada",
            "registrado_en",
            "registrado_por",
            "clave_idempotencia",
            "huella",
          ].map((c) => `movimiento_caja.${c}`),
          // 0091: el acto «movimiento de dinero» (la aplicación inserta por columna; `id` y `creado_en` los pone la base)
          ...[
            "empresa_id",
            "sucursal_id",
            "sesion_id",
            "sentido",
            "importe",
            "moneda",
            "categoria",
            "concepto",
            "motivo",
            "tercero_nombre",
            "tercero_persona_id",
            "referencia",
            "devuelve_a",
            "devuelve_origen_tipo", // 0114
            "devuelve_origen_id", // 0114
            "devolucion_id", // 0114
            "movimiento_id",
            "rubro_id", // 0134
            "sucursal_imputada_id", // 0134
            "clave",
            "huella",
            "registrado_por",
            "registrado_en",
          ].map((c) => `movimiento_de_dinero.${c}`),
          // 0152: la diferencia de jornada cerrada (la aplicación inserta por columna; `id` y `creado_en` los pone la base)
          ...[
            "empresa_id",
            "sucursal_id",
            "jornada_corregida",
            "sesion_corregida_id",
            "medio_de_pago_id",
            "cuenta_de_cobro_id",
            "importe",
            "moneda",
            "motivo",
            "fecha_de_registro",
            "registrado_por",
            "registrado_en",
            "clave",
            "huella",
          ].map((c) => `diferencia_de_jornada_cerrada.${c}`),
          ...["empresa_id", "sucursal_id", "nombre"].map((c) => `caja_fuerte.${c}`), // 0215
          ...[
            "empresa_id",
            "sucursal_id",
            "caja_fuerte_id",
            "clase",
            "importe",
            "contado",
            "motivo",
            "sesion_id",
            "movimiento_caja_id",
            "anula_a",
            "clave",
            "huella",
            "registrado_por",
            "registrado_en",
          ].map((c) => `movimiento_de_caja_fuerte.${c}`),
          // 0154: venta sin emisión (la aplicación inserta por columna; `id`, las horas, la versión y la fecha de negocio los pone la base)
          ...[
            "id",
            "empresa_id",
            "emisor_id",
            "sucursal_id",
            "numero",
            "clave_idempotencia",
            "creado_por",
          ].map((c) => `punto_de_venta_externo.${c}`),
          ...["empresa_id", "punto_id", "tipo", "numero"].map(
            (c) => `numero_inicial_de_punto_externo.${c}`,
          ),
          ...[
            "id",
            "empresa_id",
            "nombre",
            "nombre_clave",
            "alicuota_por_defecto",
            "clave_idempotencia",
            "creado_por",
          ].map((c) => `concepto_de_venta_cargada.${c}`),
          ...[
            "id",
            "empresa_id",
            "sha256",
            "cantidad_nuevas",
            "cantidad_ya_cargadas",
            "cantidad_con_problemas",
            "subida_por",
          ].map((c) => `importacion_de_comprobantes.${c}`),
          ...[
            "id",
            "empresa_id",
            "punto_de_venta_externo_id",
            "sucursal_id",
            "clase",
            "tipo",
            "numero",
            "fecha_del_comprobante",
            "fecha_de_servicio_desde",
            "fecha_de_servicio_hasta",
            "fecha_de_vencimiento_de_pago",
            "cliente_id",
            "receptor_documento",
            "receptor_nombre",
            "factura_asociada_id",
            "reemplaza_a",
            "neto_gravado",
            "no_gravado",
            "exento",
            "iva",
            "total",
            "medio_de_pago_id",
            "a_cuenta",
            "referencia",
            "cae",
            "cae_vencimiento",
            "origen",
            "importacion_id",
            "fila_de_importacion",
            "estado",
            "clave_idempotencia",
            "huella",
            "registrado_por",
            // 0166: lo importado de ARCA (nulo en lo cargado a mano)
            "otros_tributos",
            "iva_calculado",
            "diferencia_de_cierre",
            "diferencia_de_iva",
            "diferencia_con_arca",
            "reintegro",
            "receptor_tipo_documento",
          ].map((c) => `comprobante_de_venta_cargado.${c}`),
          ...[
            "empresa_id",
            "comprobante_id",
            "numero",
            "concepto_id",
            "concepto_nombre",
            "alicuota",
            "neto",
            "iva",
          ].map((c) => `linea_de_venta_cargada.${c}`),
          ...["empresa_id", "comprobante_id", "alicuota", "neto", "iva", "iva_calculado"].map(
            (c) => `importe_por_alicuota_de_venta_cargada.${c}`,
          ),
          // 0166: el lote de una importación (solo inserción)
          ...[
            "empresa_id",
            "importacion_id",
            "punto_de_venta_externo_id",
            "sucursal_id",
            "cantidad_nuevas",
            "cantidad_ya_cargadas",
            "confirmado_por",
          ].map((c) => `lote_de_importacion.${c}`),
          // 0168: Reservas (tipos de habitación y habitaciones)
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "nombre",
            "encuadre",
            "creada_en",
            "creada_por",
          ].map((c) => `categoria_de_recurso.${c}`),
          ...[
            "id",
            "empresa_id",
            "categoria_id",
            "vigente_desde",
            "maximo_adultos",
            "maximo_menores",
            "plazas",
            "plazas_en_cama_compartida",
            "maximo_camas_extra",
            "maximo_cunas",
            "cargada_en",
            "cargada_por",
          ].map((c) => `capacidad_de_categoria.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "nombre",
            "hora_entrada",
            "hora_salida",
            "activo_desde",
            "creado_por",
            "dado_de_alta_en",
          ].map((c) => `recurso.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "recurso_id",
            "categoria_id",
            "vigente_desde",
            "asignada_en",
            "asignada_por",
          ].map((c) => `categoria_del_recurso.${c}`),
          // 0191: tarifas (vigente_desde de valores y reglas lo pone la base: no está)
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "nombre",
            "unidad_de_cobro",
            "redondeo",
            "creada_en",
            "creada_por",
          ].map((c) => `tarifa.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "tarifa_id",
            "noches",
            "cargado_en",
            "cargado_por",
          ].map((c) => `periodo_de_tarifa.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "tarifa_id",
            "periodo_id",
            "categoria_id",
            "producto_id",
            "clave_de_ocupacion",
            "adultos",
            "importe",
            "cargado_por",
            "armado_id", // 0219
          ].map((c) => `valor_de_tarifa.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "tarifa_id",
            "periodo_id",
            "cuando",
            "dia_de_semana",
            "producto_id",
            "categoria_id",
            "clave_de_ocupacion",
            "adultos",
            "tipo_de_regla",
            "valor",
            "cargada_por",
            "armado_id", // 0219
          ].map((c) => `regla_de_tarifa.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "fecha",
            "nombre",
            "cargado_en",
            "cargado_por",
          ].map((c) => `feriado.${c}`),
          // 0219: ni vigente ni la baja al nacer
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "tarifa_id",
            "producto_id",
            "rol",
            "cobro",
            "incluido",
            "cargado_en",
            "cargado_por",
          ].map((c) => `concepto_de_tarifa.${c}`),
          // 0234: ni activo ni version al nacer
          ...["id", "empresa_id", "nombre", "dado_de_alta_en", "creado_por"].map(
            (c) => `tipo_de_habitacion_de_empresa.${c}`,
          ),
          // 0237
          ...["id", "empresa_id", "creada_en", "creada_por"].map((c) => `tarifa_compartida.${c}`),
          // Renglones pactados: ni estado, ni anulación, ni la marca de cuenta al nacer
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "estadia_id",
            "tipo",
            "huella",
            "motivo",
            "hecho_por",
            "hecho_en",
          ].map((c) => `pacto_de_precio.${c}`),
          ...[
            "empresa_id",
            "sucursal_id",
            "estadia_id",
            "pacto_id",
            "noche",
            "producto_id",
            "clave_de_ocupacion",
            "cantidad",
            "importe",
            "origen",
            "tarifa_id",
            "valor_id",
            "origen_del_precio",
            "motivo_de_cortesia",
            "no_dormida_por_pacto_id",
            "tipo_vendido_id", // 0289
          ].map((c) => `renglon_pactado.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "responsable_parte_id",
            "abierto_por",
            "abierto_en",
          ].map((c) => `folio.${c}`),
          ...["empresa_id", "sucursal_id", "folio_id", "estadia_id", "principal"].map(
            (c) => `vinculo_folio_estadia.${c}`,
          ),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "folio_id",
            "estadia_id",
            "huella",
            "hecha_por",
            "hecha_en",
          ].map((c) => `liquidacion.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "folio_id",
            "origen",
            "estadia_id",
            "renglon_id",
            "producto_id",
            "importe",
            "cargado_por",
            "cargado_en",
            "anula_cargo_id",
          ].map((c) => `cargo_de_folio.${c}`),
          "cargo_de_folio.ticket_id", // 0254
          // 0301
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "folio_id",
            "estadia_id",
            "comprobante_id",
            "huella",
            "hecha_por",
            "hecha_en",
          ].map((c) => `facturacion_de_estadia.${c}`),
          ...[
            "empresa_id",
            "sucursal_id",
            "facturacion_id",
            "folio_id",
            "estadia_id",
            "cargo_id",
            "origen_del_tipo",
          ].map((c) => `cargo_facturado.${c}`),
          // 0259: el cobro de la seña de una estadía
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "estadia_id",
            "cliente_parte_id",
            "ingreso_id",
            "asiento_id",
            "huella",
            "cobrado_por",
            "cobrado_en",
          ].map((c) => `cobro_de_reserva.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "folio_id",
            "estadia_id",
            "comprobante_cargado_id",
            "huella",
            "hecha_por",
            "hecha_en",
          ].map((c) => `factura_t_de_estadia.${c}`), // 0302
          ...["empresa_id", "sucursal_id", "vinculo_id", "folio_id", "estadia_id", "cargo_id"].map(
            (c) => `noche_en_factura_t.${c}`,
          ), // 0302
          ...[
            "empresa_id",
            "vinculo_id",
            "folio_id",
            "estadia_id",
            "motivo",
            "quitada_por",
            "quitada_en",
          ].map((c) => `quita_de_factura_t.${c}`), // 0302
          // 0288: la anulación de un cobro de seña
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "estadia_id",
            "cobro_id",
            "motivo",
            "anulado_por",
            "anulado_en",
          ].map((c) => `anulacion_de_cobro_de_reserva.${c}`),
          // 0303: la factura de la seña y lo que cada factura final le descontó (`vuelta` la pone la base).
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "estadia_id",
            "cobro_id",
            "comprobante_id",
            "alicuota",
            "huella",
            "hecha_por",
            "hecha_en",
          ].map((c) => `factura_de_sena.${c}`),
          // 0323: la factura de lo retenido
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "estadia_id",
            "cobro_id",
            "resolucion_id",
            "comprobante_id",
            "alicuota",
            "huella",
            "hecha_por",
            "hecha_en",
          ].map((c) => `factura_de_retencion.${c}`),
          ...[
            "empresa_id",
            "facturacion_id",
            "folio_id",
            "estadia_id",
            "cobro_id",
            "posicion",
            "importe",
          ].map((c) => `sena_descontada.${c}`),
          // 0310: la devolución de un cobro de seña
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "estadia_id",
            "cobro_id",
            "movimiento_de_dinero_id",
            "asiento_id",
            "motivo",
            "huella",
            "devuelto_por",
            "devuelto_en",
          ].map((c) => `devolucion_de_cobro_de_reserva.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "estadia_id",
            "cobro_id",
            "tipo",
            "importe",
            "propuesto",
            "motivo",
            "asiento_id",
            "huella",
            "resuelto_por",
            "resuelto_en",
          ].map((c) => `resolucion_de_sena.${c}`),
          ...[
            "id",
            "empresa_id",
            "resolucion_id",
            "asiento_id",
            "motivo",
            "anulado_por",
            "anulado_en",
          ].map((c) => `anulacion_de_resolucion_de_sena.${c}`),
          // 0322: lo que el negocio enciende o apaga
          ...["id", "empresa_id", "clave", "numero", "encendido", "cambiado_por"].map(
            (c) => `interruptor_de_empresa.${c}`,
          ),
          ...["id", "empresa_id", "sucursal_id", "texto", "creada_por"].map(
            (c) => `politica_de_cancelacion.${c}`,
          ),
          ...[
            "empresa_id",
            "politica_id",
            "horas_antes",
            "porcentaje_que_devuelve",
            "destino_de_lo_no_devuelto",
          ].map((c) => `tramo_de_cancelacion.${c}`),
          // 0441: cuotas (nacen sin ajuste) y sus cobros (nacen vigentes)
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "abono_id",
            "mes",
            "importe",
            "generada_por",
            "generada_en",
          ].map((c) => `cuota_de_abono.${c}`),
          ...["id", "empresa_id", "cuota_id", "ticket_id", "cobrado_por", "cobrado_en"].map(
            (c) => `cobro_de_cuota.${c}`,
          ),
          // 0440: abonos (nacen vigentes: sin baja ni versión)
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "parte_id",
            "producto_id",
            "desde_mes",
            "creado_por",
            "dado_de_alta_en",
          ].map((c) => `abono.${c}`),
          // 0172: Reservas (bloqueos y su ocupación de agenda)
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "recurso_id",
            "desde",
            "hasta",
            "motivo",
            "creado_por",
            "dado_de_alta_en",
            "hora_desde", // 0367
            "hora_hasta",
            "sin_fin",
          ].map((c) => `bloqueo.${c}`),
          // 0430 y 0431: la reserva de mesa, su historial y su configuración; y el alta de la mesa como recurso por franja
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "recurso_id",
            "inicio",
            "fin",
            "comensales",
            "titular",
            "telefono",
            "creado_por",
            "dado_de_alta_en",
          ].map((c) => `reserva_de_mesa.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "reserva_de_mesa_id",
            "version_de_reserva",
            "estado",
            "motivo",
            "hecho_por",
            "hecho_en",
          ].map((c) => `reserva_de_mesa_estado.${c}`),
          ...[
            "empresa_id",
            "sucursal_id",
            "duracion_minutos",
            "tope_de_comensales",
            "actualizada_por",
            "actualizada_en",
          ].map((c) => `configuracion_de_reserva_de_mesa.${c}`),
          "recurso_de_agenda.mesa_id", // 0431
          "ocupacion_de_franja.reserva_de_mesa_id",
          // 0421: turnos y su ocupación de franja
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "recurso_id",
            "inicio",
            "fin",
            "cliente",
            "telefono",
            "creado_por",
            "dado_de_alta_en",
            "servicio_id", // 0422
          ].map((c) => `turno.${c}`),
          // 0422: servicios de turno y quién los atiende
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "nombre",
            "duracion_minutos",
            "sena_fija",
            "sena_porcentaje",
            "moneda",
            "creado_por",
            "dado_de_alta_en",
            "producto_id",
          ].map((c) => `servicio_de_turno.${c}`),
          ...[
            "empresa_id",
            "sucursal_id",
            "servicio_id",
            "recurso_id",
            "orden",
            "ultima_asignacion_en",
            "creado_por",
            "dado_de_alta_en",
          ].map((c) => `profesional_de_servicio.${c}`),
          // 0425: alta de profesionales (las habitaciones siguen sin nombrar `modelo`)
          "recurso.modelo",
          ...[
            "recurso_id",
            "empresa_id",
            "sucursal_id",
            "clase",
            "persona_id",
            "creado_por",
            "dado_de_alta_en",
          ].map((c) => `recurso_de_agenda.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "recurso_id",
            "tramo",
            "tipo",
            "turno_id",
            "vence_en",
            "creada_en",
          ].map((c) => `ocupacion_de_franja.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "recurso_id",
            "noches",
            "bloqueo_id",
            "estadia_id",
            "creada_en",
            "bajo_bloqueo_id", // 0314
          ].map((c) => `ocupacion_de_agenda.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "recurso_id",
            "entrada",
            "salida",
            "titular",
            "telefono",
            "email",
            "documento_tipo",
            "documento_numero",
            "adultos",
            "menores",
            "importe_pactado",
            "nota",
            "creada_por",
            "dado_de_alta_en",
          ].map((c) => `estadia.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "estadia_id",
            "accion",
            "accion_hecha_por",
            "accion_hecha_en",
            "motivo_anterior",
            "salida_anterior",
            "recurso_anterior",
            "motivo",
            "huella",
            "hecho_por",
            "hecho_en",
          ].map((c) => `deshacer_de_estadia.${c}`), // 0315
          ...["id", "empresa_id", "nombre", "plazas", "orden", "creado_por", "dado_de_alta_en"].map(
            (c) => `armado.${c}`,
          ),
          ...[
            "id",
            "empresa_id",
            "nombre",
            "descripcion",
            "orden",
            "creada_por",
            "dada_de_alta_en",
          ].map((c) => `cama.${c}`),
          ...[
            "id",
            "empresa_id",
            "armado_id",
            "cama_id",
            "orden",
            "creada_por",
            "dada_de_alta_en",
          ].map((c) => `armado_cama.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "recurso_id",
            "armado_id",
            "creada_por",
            "dada_de_alta_en",
          ].map((c) => `habitacion_armado.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "numero",
            "nota",
            "creada_por",
            "dada_de_alta_en",
          ].map((c) => `reserva.${c}`),
          ...["empresa_id", "sucursal_id", "ultimo"].map((c) => `contador_de_reserva.${c}`),
          "estadia.reserva_id",
          ...["armado_id", "cama_id"].map((c) => `estadia.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "tipo",
            "columna",
            "fila",
            "ancho",
            "alto",
            "creada_en",
            "creada_por",
          ].map((c) => `figura_de_salon.${c}`),
          ...["empresa_id", "sucursal_id", "figura_id", "columna", "fila"].map(
            (c) => `figura_celda.${c}`,
          ),
          // 0181: combos (contenido versionado y sellos de la línea), solo inserción y por columna
          ...[
            "id",
            "empresa_id",
            "producto_id",
            "numero",
            "componentes",
            "creada_por",
            "creada_en",
          ].map((c) => `version_de_conjunto.${c}`),
          ...[
            "empresa_id",
            "version_id",
            "posicion",
            "tipo",
            "cantidad",
            "producto_id",
            "variante_opcion_id",
            "seccion_de_vidriera_id",
            "candidatos",
          ].map((c) => `componente_de_conjunto.${c}`),
          ...[
            "empresa_id",
            "version_id",
            "posicion",
            "producto_id",
            "orden",
            "variante_opcion_id",
            "opciones_predefinidas",
            "medidas", // 0189
          ].map((c) => `candidato_de_componente.${c}`),
          ...["empresa_id", "version_id", "posicion", "producto_id", "grupo_id", "opcion_id"].map(
            (c) => `opcion_predefinida_de_candidato.${c}`,
          ),
          ...[
            "empresa_id",
            "version_id",
            "posicion",
            "producto_id",
            "variante_opcion_id",
            "orden",
          ].map((c) => `medida_de_candidato.${c}`), // 0189
          ...["empresa_id", "linea_id", "producto_id", "version_id"].map(
            (c) => `linea_cuenta_conjunto.${c}`,
          ),
          ...[
            "empresa_id",
            "linea_id",
            "version_id",
            "posicion",
            "unidad",
            "producto_id",
            "descripcion",
            "nombre_de_cocina",
            "variante_opcion_id",
            "variante_version_de_opcion_id",
            "variante_nombre",
            "precio_id",
            "precio_de_lista",
            "moneda",
            "alicuota",
            "opciones",
          ].map((c) => `linea_cuenta_componente.${c}`),
          ...[
            "empresa_id",
            "linea_id",
            "posicion",
            "unidad",
            "orden",
            "opcion_id",
            "version_de_opcion_id",
            "grupo_id",
            "nombre_de_grupo",
            "nombre",
            "clase",
          ].map((c) => `componente_de_linea_opcion.${c}`),
          ...[
            "id",
            "empresa_id",
            "comprobante_id",
            "cobro_id",
            "importe_cubierto",
            "vinculado_por",
          ].map((c) => `vinculo_de_cobro_de_venta_cargada.${c}`),
          // 0249: el registro de una cuenta cerrada sin consumo (la jornada la pone la base).
          ...[
            "empresa_id",
            "sucursal_id",
            "cuenta_id",
            "moneda",
            "importe",
            "motivo",
            "cerrada_por",
            "cerrada_en",
          ].map((c) => `cuenta_cerrada_sin_consumo.${c}`),
          // 0242: el cargo en cuenta corriente de un comprobante cargado
          ...[
            "empresa_id",
            "comprobante_id",
            "importe",
            "asiento_id",
            "eleccion",
            "tickets_pendientes",
            "cargado_por",
            "cargado_en",
          ].map((c) => `comprobante_cargado_a_cuenta.${c}`),
          ...[
            "empresa_id",
            "comprobante_id",
            "ticket_id",
            "importe",
            "vinculado_por",
            "vinculado_en",
          ].map((c) => `ticket_de_comprobante_cargado.${c}`),
          // 0092: el libro de saldos (la aplicación inserta por columna; `id`, `registrado_en` y `fecha_negocio` los pone la base)
          ...[
            "empresa_id",
            "parte_id",
            "sentido",
            "clase",
            "naturaleza",
            "importe",
            "moneda",
            "origen_tipo",
            "origen_id",
            "origen_orden",
            "referencia_tipo",
            "referencia_id",
            "vence_el",
            "detalle",
            "anula_a",
            "clave_idempotencia",
            "huella",
            "hecho_en",
            "registrado_por",
          ].map((c) => `asiento_de_saldo.${c}`),
          ...["empresa_id", "asiento_id", "sucursal_id", "importe", "moneda"].map(
            (c) => `distribucion_de_asiento.${c}`,
          ),
          ...[
            "empresa_id",
            "numero",
            "saldante_id",
            "saldado_id",
            "parte_id",
            "sentido",
            "importe",
            "moneda",
            "clave_idempotencia",
            "huella",
            "registrado_por",
          ].map((c) => `imputacion_de_saldo.${c}`),
          ...["empresa_id", "asiento_id", "tope"].map((c) => `saldo_de_asiento.${c}`),
          ...["empresa_id", "saldante_id", "saldado_id", "importe"].map(
            (c) => `saldo_de_imputacion.${c}`,
          ),
          ...["empresa_id", "parte_id", "sentido", "moneda", "saldo"].map(
            (c) => `saldo_de_parte.${c}`,
          ),
          ...["empresa_id", "parte_id", "sentido", "moneda", "sucursal_id", "saldo"].map(
            (c) => `saldo_de_parte_por_centro_de_costo.${c}`,
          ),
          // 0135: la marca de una salida con su gasto (solo inserción) y su derivada
          ...[
            "empresa_id",
            "salida_id",
            "comprobante_id",
            "acto",
            "anula_a",
            "motivo",
            "clave_idempotencia",
            "huella",
            "registrado_por",
          ].map((c) => `salida_de_dinero_con_gasto.${c}`),
          ...["empresa_id", "salida_id", "marca_id", "vigente"].map((c) => `salida_marcada.${c}`),
          // 0106: la ficha de cuenta corriente (la base fija `id`, `moneda`, `estado`, las fechas y la versión)
          ...[
            "empresa_id",
            "parte_id",
            "plazo_dias",
            "limite",
            "clave_idempotencia",
            "huella",
            "habilitada_por",
          ].map((c) => `cuenta_del_cliente.${c}`),
          ...[
            "movimiento_id",
            "empresa_id",
            "origen_tipo",
            "origen_id",
            "origen_orden",
            "cupon",
            "ultimos4",
            "marca_de_tarjeta_id",
            "cuotas",
            "dni",
            "con_que_se_pago", // 0205
          ].map((c) => `cobro.${c}`),
          ...[
            "empresa_id",
            "sesion_id",
            "medio_de_pago_id",
            "cuenta_de_cobro_id",
            "moneda",
            "esperado",
            "contado",
            "contado_monedas",
            "conforme",
            "conforme_por",
            "conforme_en",
          ].map((c) => `arqueo_caja.${c}`),
          ...["empresa_id", "sesion_id", "denominacion", "cantidad"].map(
            (c) => `arqueo_billete.${c}`,
          ),
          ...[
            "empresa_id",
            "cobro_id",
            "secuencia",
            "sucursal_id",
            "fecha_negocio",
            "medio_antes_id",
            "cuenta_antes_id",
            "medio_despues_id",
            "cuenta_despues_id",
            "motivo",
            "corregido_en",
            "corregido_por",
            "clave_idempotencia",
            "huella",
          ].map((c) => `correccion_de_medio.${c}`),
          ...[
            "empresa_id",
            "sucursal_id",
            "fecha_negocio",
            "medio_de_pago_id",
            "cuenta_de_cobro_id",
            "secuencia",
            "moneda",
            "importe",
            "declarado_en",
            "declarado_por",
            "clave_idempotencia",
            "huella",
          ].map((c) => `declaracion_de_total.${c}`),
          ...[
            "empresa_id",
            "sucursal_id",
            "fecha_negocio",
            "conforme_por",
            "conforme_en",
            "clave_idempotencia",
            "huella",
          ].map((c) => `conforme_de_jornada.${c}`),
          ...["empresa_id", "sucursal_id", "fecha_negocio", "congelado_en", "congelado_por"].map(
            (c) => `cierre_de_caja_de_jornada.${c}`,
          ),
          ...[
            "empresa_id",
            "sucursal_id",
            "fecha_negocio",
            "medio_de_pago_id",
            "cuenta_de_cobro_id",
            "moneda",
            "registrado",
            "correcciones",
            "declarado",
            "estado_de_conteo",
            "conforme_por",
            "conforme_en",
            "explicacion",
          ].map((c) => `conciliacion_de_jornada.${c}`),
          ...[
            "empresa_id",
            "sucursal_id",
            "fecha_negocio",
            "origen_tipo",
            "origen_id",
            "ticket_id",
            "moneda",
            "cobrado",
            "total_del_ticket",
            "explicacion",
          ].map((c) => `conciliacion_de_cobro_por_origen.${c}`),
          // 0028: ventas nace sin valores a mano (`fecha_negocio` la fija un disparador; `version`, `creado_en` y los contadores, la base)
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "ancla_tipo",
            "ancla_id",
            "etiqueta",
            "abierta_por",
            "abierta_en",
          ].map((c) => `cuenta_consumo.${c}`),
          // 0048: el departamento con el que se abre la cuenta se fija al insertar (ningún UPDATE de esa columna)
          ...["departamento_id", "servicio_id"].map((c) => `cuenta_consumo.${c}`), // 0119: el servicio se fija al insertar
          ...[
            "id",
            "empresa_id",
            "cuenta_id",
            "posicion",
            "producto_id",
            "descripcion",
            "variante_opcion_id",
            "variante_nombre",
            "precio_id",
            "origen_del_precio",
            "precio_base",
            "precio_unitario",
            "cantidad",
            "unidad_de_venta",
            "paso_de_cantidad",
            "alicuota",
            "controla_stock",
            "creada_por",
            "creada_en",
            // 0036: la versión de la variante se sella al insertar
            "variante_version_de_opcion_id",
            // 0047: el camino de clasificación se sella al insertar
            "departamento_id",
            "camino_de_clasificacion",
          ].map((c) => `linea_cuenta.${c}`),
          ...[
            "empresa_id",
            "linea_id",
            "orden",
            "opcion_id",
            "version_de_opcion_id",
            "grupo_id",
            "nombre_de_grupo",
            "nombre",
            "clase",
            "recargo",
            "origen_del_recargo",
          ].map((c) => `linea_cuenta_opcion.${c}`),
          // 0038: salón y comandas nacen sin valores a mano (los contadores y `creado_en` de lo que se mueve los pone la base)
          "linea_cuenta.importe_fijo",
          "linea_cuenta.nombre_de_cocina",
          // 0165: el período de servicio y el encuadre los escribe solo el caso de uso de reservas, al agregar el renglón.
          "linea_cuenta.encuadre",
          "linea_cuenta.periodo_desde",
          "linea_cuenta.periodo_hasta",
          ...[
            "anulado_en",
            "anulado_por",
            "cantidad",
            "cuenta_id",
            "detalle_de_cocina",
            "empresa_id",
            "envio_id",
            "id",
            "linea_origen_id",
            "motivo",
            "nombre_de_cocina",
            "quedan",
            "rotulo",
          ].map((c) => `aviso_de_anulacion.${c}`),
          ...[
            "anulada_en",
            "anulada_por",
            "aviso_id",
            "cantidad",
            "cuenta_id",
            "destino",
            "empresa_id",
            "id",
            "importe",
            "linea_id",
            "moneda",
            "motivo",
            "movimiento_de_stock_id",
            "sucursal_id",
          ].map((c) => `anulacion_posterior.${c}`), // 0260
          ...[
            "cuenta_id",
            "empresa_id",
            "heredada_de",
            "mostrada_en",
            "mostrada_por",
            "origen",
            "sucursal_id",
          ].map((c) => `cuenta_mostrada.${c}`), // 0261
          ...[
            "auditoria_id",
            "clave_idempotencia",
            "empresa_id",
            "hecha_por",
            "huella",
            "numero",
            "revisada",
          ].map((c) => `revision_de_excepcion.${c}`), // 0274
          ...[
            "clave",
            "cuenta_id",
            "empresa_id",
            "foto",
            "huella",
            "id",
            "moneda",
            "numero",
            "pagado",
            "solicitada_en",
            "solicitada_por",
            "sucursal_id",
            "total",
          ].map((c) => `precuenta.${c}`), // 0261
          ...["cuenta_id", "empresa_id"].map((c) => `contador_de_envios.${c}`),
          ...[
            "cuenta_madre_id",
            "dividida_en",
            "dividida_por",
            "empresa_id",
            "huella",
            "id",
            "mesa_id",
            "partes",
            "sucursal_id",
          ].map((c) => `division_de_cuenta.${c}`),
          ...[
            "clave",
            "cuenta_id",
            "empresa_id",
            "enviado_en",
            "enviado_por",
            "huella",
            "id",
            "numero",
            "rotulo",
            "sucursal_id",
            "tipo",
          ].map((c) => `envio_de_comanda.${c}`),
          ...[
            "creada_en",
            "creada_por",
            "empresa_id",
            "id",
            "nombre",
            "papel_mm",
            "sucursal_id",
            "uso",
          ].map((c) => `impresora.${c}`),
          ...[
            "declarado_en",
            "declarado_por",
            "empresa_id",
            "numero",
            "resultado",
            "trabajo_id",
          ].map((c) => `intento_de_impresion.${c}`),
          ...["empresa_id", "linea_nueva_id", "linea_origen_id", "modo"].map(
            (c) => `linea_copiada.${c}`,
          ),
          ...["cuenta_id", "empresa_id", "envio_id", "linea_id", "nota", "salida"].map(
            (c) => `linea_de_comanda.${c}`,
          ),
          ...["empresa_id", "linea_id", "mesa_origen_id", "union_id"].map(
            (c) => `linea_unida.${c}`,
          ),
          ...[
            "columna",
            "creada_en",
            "creada_por",
            "empresa_id",
            "fila",
            "forma",
            "id",
            "numero",
            "sillas", // 0128
            "sucursal_id",
            "tamano",
          ].map((c) => `mesa.${c}`),
          // 0128: la ocupación de la cuenta de una mesa (la columna `excede` es generada: no se da de alta a mano)
          ...[
            "actualizada_en",
            "actualizada_por",
            "comensales",
            "cuenta_id",
            "empresa_id",
            "mesa_id",
            "registrada_en",
            "registrada_por",
            "sillas",
            "sucursal_id",
          ].map((c) => `ocupacion_de_mesa.${c}`),
          ...["columna", "empresa_id", "fila", "mesa_id", "sucursal_id"].map(
            (c) => `mesa_celda.${c}`,
          ),
          ...["cuenta_id", "division_id", "empresa_id", "numero"].map(
            (c) => `parte_de_division.${c}`,
          ),
          ...[
            "cantidad",
            "detalle_de_cocina",
            "empresa_id",
            "envio_id",
            "linea_id",
            "nombre_de_cocina",
            "nota",
            "orden",
            "rol",
          ].map((c) => `renglon_de_envio.${c}`),
          ...[
            "clave",
            "documento_id",
            "documento_tipo",
            "empresa_id",
            "es_copia",
            "huella",
            "id",
            "impresora_id",
            "solicitado_en",
            "solicitado_por",
            "sucursal_id",
          ].map((c) => `trabajo_de_impresion.${c}`),
          ...[
            "clave",
            "cuenta_destino_id",
            "cuenta_origen_id",
            "empresa_id",
            "id",
            "mesa_destino_id",
            "mesa_origen_id",
            "sucursal_id",
            "unida_en",
            "unida_por",
            // 0128: lo que se sumó y lo que quedó al unir
            "sillas_sumadas",
            "comensales_sumados",
            "sillas_resultantes",
            "comensales_resultantes",
          ].map((c) => `union_de_mesas.${c}`),
          ...[
            "id",
            "empresa_id",
            "ticket_id",
            "ejemplar_id",
            "intento",
            "clave",
            "comprobante_id",
            "creado_por",
            "creado_en",
          ].map((c) => `documento_de_ticket.${c}`),
          ...["empresa_id", "sucursal_id"].map((c) => `numerador_ticket.${c}`),
          ...[
            "id",
            "empresa_id",
            "sucursal_id",
            "cuenta_id",
            "numero",
            "estado",
            "total",
            "sesion_de_caja_id",
            "emitido_por",
            "emitido_en",
            "cargado_a_parte_id", // 0107
            "cargado_a_renglon_de_reserva_id", // 0254
            "servicio_id", // 0119
          ].map((c) => `ticket.${c}`),
          ...[
            "id",
            "empresa_id",
            "ticket_id",
            "numero_de_ejemplar",
            "tipo",
            "total",
            "ejemplar_base_id",
            "creado_por",
            "creado_en",
          ].map((c) => `ticket_ejemplar.${c}`),
          ...["empresa_id", "ejemplar_id", "orden", "total", "emisor_id"].map(
            (c) => `ejemplar_grupo.${c}`,
          ),
          ...[
            "empresa_id",
            "ejemplar_id",
            "grupo_orden",
            "linea_cuenta_id",
            "cantidad",
            "importe",
          ].map((c) => `ejemplar_linea.${c}`),
          ...[
            "id",
            "empresa_id",
            "ticket_id",
            "ejemplar_id",
            "caja_id",
            "clave",
            "huella",
            "destino",
            "creada_por",
            "creada_en",
          ].map((c) => `cobranza_de_ticket.${c}`),
          ...[
            "empresa_id",
            "cobranza_id",
            "orden",
            "cobro_id",
            "cuenta_de_cobro_id",
            "importe",
          ].map((c) => `aplicacion_de_cobro.${c}`),
          ...[
            "id",
            "empresa_id",
            "ticket_id",
            "ejemplar_base_id",
            "ejemplar_nuevo_id",
            "tipo",
            "motivo",
            "clave",
            "huella",
            "resultado",
            "hecha_por",
            "hecha_en",
          ].map((c) => `ticket_correccion.${c}`),
          // 0030: stock nace sin valores a mano (`registrado_en`, `hecho_en` y `fecha_negocio` de los renglones, `existencia_al_registrar`,
          // `registrada_en` y `orden` los fija la base; `fecha_negocio` del movimiento solo la manda la salida por venta)
          ...["id", "empresa_id", "sucursal_id", "nombre", "nombre_clave", "uso", "de_venta"].map(
            (c) => `deposito.${c}`,
          ),
          ...["id", "empresa_id", "producto_id", "unidad_de_stock_id", "dimension"].map(
            (c) => `articulo_de_stock.${c}`,
          ),
          ...[
            "id",
            "empresa_id",
            "clase",
            "motivo",
            "detalle",
            "origen_tipo",
            "origen_id",
            "deposito_id",
            "accion",
            "anula_a",
            "conteo_id",
            "clave_idempotencia",
            "huella",
            "hecho_en",
            "fecha_negocio",
            "registrado_por",
          ].map((c) => `movimiento_de_stock.${c}`),
          ...[
            "empresa_id",
            "movimiento_id",
            "numero",
            "deposito_id",
            "articulo_id",
            "cantidad",
            "composicion_id",
            "confirmo_negativo",
          ].map((c) => `renglon_de_movimiento.${c}`),
          ...["empresa_id", "deposito_id", "articulo_id", "existencia"].map(
            (c) => `saldo_de_stock.${c}`,
          ),
          // 0032 y 0033: lotes y órdenes nacen sin valores a mano (estado, costo, cierre y anulación los fija el caso de uso por UPDATE)
          ...["empresa_id", "en", "estado", "lote_id", "motivo", "por"].map(
            (c) => `calidad_de_lote.${c}`,
          ),
          ...["compuesto_id"].map((c) => `componente_de_composicion.${c}`),
          // 0117: una receta propia por sucursal escribe su sucursal y la versión de la central de la que nació
          ...["pasos", "sucursal_id", "origen_numero"].map((c) => `composicion.${c}`),
          // 0145: la conciliación de una tanda se inserta entera (solo inserción: sin UPDATE por columna)
          ...[
            "articulo_id",
            "cantidad_contada",
            "composicion_id",
            "deposito_id",
            "diferencia",
            "empresa_id",
            "estado",
            "id",
            "movimiento_id",
            "orden_id",
            "producto_id",
            "registrada_en",
            "registrada_por",
            "respuesta",
            "saldo_teorico",
            "unidad_id",
          ].map((c) => `conciliacion_de_tanda.${c}`),
          ...["empresa_id", "ultimo"].map((c) => `contador_de_ordenes.${c}`),
          ...["articulo_id", "con_calidad", "empresa_id", "modo"].map(
            (c) => `control_de_lote.${c}`,
          ),
          ...[
            "articulo_id",
            "codigo",
            "creado_en",
            "creado_por",
            "empresa_id",
            "es_sin_asignar",
            "fecha_de_elaboracion",
            "fecha_de_primer_ingreso",
            "fecha_de_vencimiento",
            "id",
            "referencia_de_origen",
          ].map((c) => `lote.${c}`),
          ...[
            "abierta_en",
            "abierta_por",
            "articulo_id",
            "cantidad_esperada",
            "composicion_id",
            "deposito_destino_id",
            "deposito_id",
            "empresa_id",
            "id",
            "producto_id",
          ].map((c) => `orden_de_produccion.${c}`),
          ...[
            "articulo_id",
            "cantidad",
            "clave_idempotencia",
            "deposito_id",
            "empresa_id",
            "en",
            "id",
            "lote_destino_id",
            "lote_origen_id",
            "motivo",
            "por",
          ].map((c) => `reasignacion_de_lote.${c}`),
          ...["cantidad", "empresa_id", "lote_id", "movimiento_id", "renglon_numero"].map(
            (c) => `renglon_de_lote.${c}`,
          ),
          ...[
            "articulo_id",
            "cantidad_esperada",
            "composicion_id",
            "empresa_id",
            "numero",
            "orden_id",
          ].map((c) => `renglon_de_orden.${c}`),
          ...[
            "articulo_id",
            "deposito_id",
            "empresa_id",
            "es_sin_asignar",
            "existencia",
            "lote_id",
          ].map((c) => `saldo_de_lote.${c}`),
          ...["id", "empresa_id", "deposito_id", "abierto_por", "abierto_en"].map(
            (c) => `conteo_fisico.${c}`,
          ),
          ...[
            "id",
            "empresa_id",
            "conteo_id",
            "articulo_id",
            "cantidad_contada",
            "registrado_por",
            "registrado_en",
            "contado_en", // 0042
          ].map((c) => `conteo_registro.${c}`),
          // 0042: la explicación de cada artículo de un conteo aplicado y las marcas (solo inserción, sin `UPDATE`)
          ...[
            "empresa_id",
            "conteo_id",
            "articulo_id",
            "registro_id",
            "contada",
            "contado_en",
            "existencia_a_la_hora",
            "diferencia_bruta",
            "marcado",
            "diferencia_final",
            "motivo",
            "detalle",
            "explicada_por",
            "explicada_en",
          ].map((c) => `conteo_diferencia.${c}`),
          ...[
            "empresa_id",
            "conteo_id",
            "articulo_id",
            "movimiento_id",
            "numero",
            "cantidad",
            "marcada_por",
            "marcada_en",
          ].map((c) => `conteo_marca.${c}`),
          ...["id", "empresa_id", "producto_id", "numero", "rinde", "creada_por", "creada_en"].map(
            (c) => `composicion.${c}`,
          ),
          ...[
            "empresa_id",
            "composicion_id",
            "numero",
            "articulo_id",
            "cantidad",
            "unidad_id",
            "dimension",
            "perdida",
          ].map((c) => `componente_de_composicion.${c}`),
          // 0031: el costo no manda `moneda` (la fija la base)
          ...[
            "empresa_id",
            "deposito_id",
            "articulo_id",
            "costo_unitario",
            "cantidad_valorizada",
          ].map((c) => `costo_de_articulo.${c}`),
          ...["empresa_id", "movimiento_id", "numero", "estado", "costo_unitario"].map(
            (c) => `costo_de_renglon.${c}`,
          ),
          // 0034 y 0037: clientes y compras nacen sin valores a mano (versión, fechas, estado, saldos y numeración los fija la base)
          "asignacion_de_conciliacion.acto",
          "asignacion_de_conciliacion.cantidad",
          "asignacion_de_conciliacion.comprobante_id",
          "asignacion_de_conciliacion.conciliacion_id",
          "asignacion_de_conciliacion.empresa_id",
          "asignacion_de_conciliacion.linea_de_comprobante",
          "asignacion_de_conciliacion.linea_de_recepcion",
          "asignacion_de_conciliacion.numero",
          "asignacion_de_conciliacion.recepcion_id",
          "comprobante_de_la_ficha.empresa_id",
          "comprobante_de_la_ficha.parte_id",
          "comprobante_de_la_ficha.tipo",
          "comprobante_de_proveedor.clase",
          "comprobante_de_proveedor.clave_idempotencia",
          "comprobante_de_proveedor.comprobante_asociado_id",
          "comprobante_de_proveedor.condicion_de_iva_a_la_fecha", // 0137
          "comprobante_de_proveedor.credito_fiscal_computable",
          "comprobante_de_proveedor.empresa_id",
          "comprobante_de_proveedor.es_atajo",
          "comprobante_de_proveedor.exento",
          "comprobante_de_proveedor.fecha_de_vencimiento_de_pago",
          "comprobante_de_proveedor.fecha_del_comprobante",
          "comprobante_de_proveedor.huella",
          "comprobante_de_proveedor.id",
          "comprobante_de_proveedor.iva",
          "comprobante_de_proveedor.letra_no_esperada",
          "comprobante_de_proveedor.motivo_de_condicion_distinta", // 0137
          "comprobante_de_proveedor.motivo_de_diferencia_de_total", // 0142
          "comprobante_de_proveedor.motivo_de_iva_impreso", // 0332
          "comprobante_de_proveedor.moneda_original", // 0334
          "comprobante_de_proveedor.total_original", // 0334
          "comprobante_de_proveedor.cotizacion", // 0334
          "comprobante_de_proveedor.periodo_del_gasto", // 0334
          "comprobante_de_proveedor.datos_fiscales_sin_confirmar", // 0333
          "comprobante_de_proveedor.neto_gravado",
          "comprobante_de_proveedor.nivel",
          "comprobante_de_proveedor.naturaleza", // 0130
          "comprobante_de_proveedor.periodo", // 0130
          "comprobante_de_proveedor.no_gravado",
          "comprobante_de_proveedor.numero",
          "comprobante_de_proveedor.proveedor_cuit",
          "comprobante_de_proveedor.proveedor_id",
          "comprobante_de_proveedor.proveedor_razon_social",
          "comprobante_de_proveedor.punto_de_venta",
          "comprobante_de_proveedor.reemplaza_a_id",
          "comprobante_de_proveedor.registrado_por",
          "comprobante_de_proveedor.regla_de_reparto", // 0235
          "comprobante_de_proveedor.sucursal_de_carga_id",
          "comprobante_de_proveedor.tipo",
          "comprobante_de_proveedor.total_calculado",
          "comprobante_de_proveedor.total_segun_factura",
          "comprobante_de_proveedor.tributos_total",
          "conciliacion.acto",
          "conciliacion.anula_a",
          "conciliacion.clave_idempotencia",
          "conciliacion.comprobante_id",
          "conciliacion.empresa_id",
          "conciliacion.es_atajo",
          "conciliacion.id",
          "conciliacion.nivel",
          "conciliacion.registrado_por",
          "configuracion_de_compras.empresa_id",
          "configuracion_de_compras.nivel",
          "correccion_de_compra.cantidad_anterior",
          "correccion_de_compra.cantidad_nueva",
          "correccion_de_compra.clave_idempotencia",
          "correccion_de_compra.empresa_id",
          "correccion_de_compra.huella",
          "correccion_de_compra.linea",
          "correccion_de_compra.motivo",
          "correccion_de_compra.numero",
          "correccion_de_compra.peso_real_anterior",
          "correccion_de_compra.peso_real_nuevo",
          "correccion_de_compra.precio_anterior",
          "correccion_de_compra.precio_nuevo",
          "correccion_de_compra.precio_por_tipo",
          "correccion_de_compra.recepcion_id",
          "correccion_de_compra.registrado_por",
          "correccion_de_lo_recibido.cantidad_anterior",
          "correccion_de_lo_recibido.cantidad_nueva",
          "correccion_de_lo_recibido.causa",
          "correccion_de_lo_recibido.clave_idempotencia",
          "correccion_de_lo_recibido.empresa_id",
          "correccion_de_lo_recibido.huella",
          "correccion_de_lo_recibido.id",
          "correccion_de_lo_recibido.linea",
          "correccion_de_lo_recibido.movimiento_id",
          "correccion_de_lo_recibido.nota",
          "correccion_de_lo_recibido.numero",
          "correccion_de_lo_recibido.recepcion_id",
          "correccion_de_lo_recibido.registrado_por",
          "medio_de_un_pago.empresa_id",
          "medio_de_un_pago.importe",
          "medio_de_un_pago.medio",
          "medio_de_un_pago.numero",
          "medio_de_un_pago.pago_id",
          "entrada_de_linea_de_recepcion.cantidad",
          "entrada_de_linea_de_recepcion.deposito_id",
          "entrada_de_linea_de_recepcion.empresa_id",
          "entrada_de_linea_de_recepcion.linea",
          "entrada_de_linea_de_recepcion.movimiento_id",
          "entrada_de_linea_de_recepcion.recepcion_id",
          "inspeccion_de_linea_de_recepcion.cantidad_segun_remito",
          "inspeccion_de_linea_de_recepcion.condicion",
          "inspeccion_de_linea_de_recepcion.empresa_id",
          "inspeccion_de_linea_de_recepcion.linea",
          "inspeccion_de_linea_de_recepcion.observacion",
          "inspeccion_de_linea_de_recepcion.recepcion_id",
          "inspeccion_de_linea_de_recepcion.temperatura_en_c",
          "orden_de_compra.id",
          "orden_de_compra.empresa_id",
          "orden_de_compra.proveedor_id",
          "orden_de_compra.sucursal_destino_id",
          "orden_de_compra.fecha_de_entrega_prevista",
          "orden_de_compra.clave_idempotencia",
          "orden_de_compra.huella",
          "orden_de_compra.creado_por",
          "linea_de_orden.empresa_id",
          "linea_de_orden.orden_id",
          "linea_de_orden.numero",
          "linea_de_orden.producto_id",
          "linea_de_orden.cantidad_pedida",
          "linea_de_orden.precio_unitario",
          "saldo_de_linea_de_orden.empresa_id",
          "saldo_de_linea_de_orden.orden_id",
          "saldo_de_linea_de_orden.linea",
          "saldo_de_linea_de_orden.cantidad_pedida",
          "linea_de_recepcion_de_orden.empresa_id",
          "linea_de_recepcion_de_orden.recepcion_id",
          "linea_de_recepcion_de_orden.linea",
          "linea_de_recepcion_de_orden.orden_id",
          "linea_de_recepcion_de_orden.linea_de_orden",
          "linea_de_recepcion_de_orden.confirmo_exceso",
          "cobertura_de_documento.base_de_comparacion",
          "cobertura_de_documento.capacidad_de_cantidad",
          "cobertura_de_documento.capacidad_en_centavos",
          "cobertura_de_documento.comprobante_id",
          "cobertura_de_documento.cubierta_de_cantidad",
          "cobertura_de_documento.cubierto_en_centavos",
          "cobertura_de_documento.devolucion_id",
          "cobertura_de_documento.empresa_id",
          "cobertura_de_documento.linea_de_devolucion",
          "vinculo_de_diferencia.cantidad_cubierta",
          "vinculo_de_diferencia.clave_idempotencia",
          "vinculo_de_diferencia.comprobante_id",
          "vinculo_de_diferencia.devolucion_id",
          "vinculo_de_diferencia.diferencia_id",
          "vinculo_de_diferencia.empresa_id",
          "vinculo_de_diferencia.huella",
          "vinculo_de_diferencia.id",
          "vinculo_de_diferencia.importe_cubierto",
          "vinculo_de_diferencia.linea_de_devolucion",
          "vinculo_de_diferencia.vinculado_por",
          "diferencia_de_compra.id",
          "diferencia_de_compra.empresa_id",
          "diferencia_de_compra.conciliacion_id",
          "diferencia_de_compra.tipo",
          "diferencia_de_compra.comprobante_id",
          "diferencia_de_compra.linea_de_comprobante",
          "diferencia_de_compra.recepcion_id",
          "diferencia_de_compra.linea_de_recepcion",
          "diferencia_de_compra.cantidad_de_diferencia",
          "diferencia_de_compra.importe_de_diferencia",
          "diferencia_de_compra.precio_facturado",
          "diferencia_de_compra.precio_de_referencia",
          "diferencia_de_compra.origen_del_precio_de_referencia",
          "diferencia_de_compra.dentro_de_tolerancia",
          "diferencia_de_compra.tolerancia_de_cantidad",
          "diferencia_de_compra.tolerancia_de_precio",
          "diferencia_de_compra.tolerancia_de_importe",
          "diferencia_de_compra.estado",
          "diferencia_de_compra.resolucion",
          "diferencia_de_compra.motivo",
          "diferencia_de_compra.resuelta_por",
          "devolucion_a_proveedor.id",
          "devolucion_a_proveedor.empresa_id",
          "devolucion_a_proveedor.sucursal_id",
          "devolucion_a_proveedor.proveedor_id",
          "devolucion_a_proveedor.motivo_id",
          "devolucion_a_proveedor.remito_de_devolucion_numero",
          "devolucion_a_proveedor.remito_de_devolucion_fecha",
          "devolucion_a_proveedor.clave_idempotencia",
          "devolucion_a_proveedor.huella",
          "devolucion_a_proveedor.hecho_en",
          "devolucion_a_proveedor.registrado_por",
          "linea_de_devolucion.empresa_id",
          "linea_de_devolucion.devolucion_id",
          "linea_de_devolucion.numero",
          "linea_de_devolucion.deposito_id",
          "linea_de_devolucion.articulo_id",
          "linea_de_devolucion.cantidad",
          "linea_de_devolucion.recepcion_id",
          "linea_de_devolucion.linea_de_recepcion",
          "linea_de_devolucion.movimiento_id",
          "linea_de_devolucion.renglon_numero",
          "tolerancia_aplicada_de_conciliacion.empresa_id",
          "tolerancia_aplicada_de_conciliacion.conciliacion_id",
          "tolerancia_aplicada_de_conciliacion.tolerancia_de_cantidad",
          "tolerancia_aplicada_de_conciliacion.tolerancia_de_precio",
          "tolerancia_aplicada_de_conciliacion.tolerancia_de_importe",
          "tolerancia_de_compras.empresa_id",
          "tolerancia_de_compras.tolerancia_de_cantidad",
          "tolerancia_de_compras.tolerancia_de_precio",
          "tolerancia_de_compras.tolerancia_de_importe",
          "tolerancia_de_compras.tolerancia_de_recepcion",
          "correccion_de_compra.unidad_de_precio_id",
          "ficha_de_compra_del_proveedor.empresa_id",
          "ficha_de_compra_del_proveedor.letra_esperada",
          "ficha_de_compra_del_proveedor.parte_id",
          "importe_por_alicuota.alicuota",
          "importe_por_alicuota.comprobante_id",
          "importe_por_alicuota.empresa_id",
          "importe_por_alicuota.iva",
          "importe_por_alicuota.iva_computable", // 0332
          "importe_por_alicuota.neto",
          "linea_de_comprobante.alicuota",
          "linea_de_comprobante.cantidad_facturada",
          "linea_de_comprobante.comprobante_id",
          "linea_de_comprobante.descripcion",
          "linea_de_comprobante.empresa_id",
          "linea_de_comprobante.iva_de_linea",
          "linea_de_comprobante.linea_de_recepcion",
          "linea_de_comprobante.neto_de_linea",
          "linea_de_comprobante.numero",
          "linea_de_comprobante.precio_neto",
          "linea_de_comprobante.producto_id",
          "linea_de_comprobante.concepto_id", // 0130
          "linea_de_comprobante.recepcion_id",
          "linea_de_comprobante.unidad",
          "linea_de_recepcion.cantidad_de_compra",
          "linea_de_recepcion.cantidad_en_stock",
          "linea_de_recepcion.costo_por_unidad_de_stock",
          "linea_de_recepcion.de_peso_variable",
          "linea_de_recepcion.deposito_id",
          "linea_de_recepcion.empresa_id",
          "linea_de_recepcion.importe",
          "linea_de_recepcion.movimiento_id",
          "linea_de_recepcion.numero",
          "linea_de_recepcion.peso_real",
          "linea_de_recepcion.precio",
          "linea_de_recepcion.precio_por_tipo",
          "linea_de_recepcion.presentacion_id",
          "linea_de_recepcion.producto_id",
          "linea_de_recepcion.recepcion_id",
          "linea_de_recepcion.unidad_de_compra_id",
          "linea_de_recepcion.unidad_de_precio_id",
          "oferta_de_proveedor.empresa_id",
          "oferta_de_proveedor.precio_por_tipo",
          "oferta_de_proveedor.presentacion_id",
          "oferta_de_proveedor.producto_id",
          "oferta_de_proveedor.proveedor_id",
          "oferta_de_proveedor.ultima_compra_en",
          "oferta_de_proveedor.ultima_compra_id",
          "oferta_de_proveedor.ultimo_costo_por_unidad_de_stock",
          "oferta_de_proveedor.ultimo_precio",
          "oferta_de_proveedor.unidad_de_precio_id",
          "pago_de_comprobante.clave_idempotencia",
          "pago_de_comprobante.comprobante_id",
          "pago_de_comprobante.empresa_id",
          "pago_de_comprobante.fecha_de_pago",
          "pago_de_comprobante.huella",
          "pago_de_comprobante.id",
          "pago_de_comprobante.importe",
          "pago_de_comprobante.medio",
          "pago_de_comprobante.registrado_por",
          "parte.alias",
          "parte.apellido",
          "parte.condicion_iva",
          "parte.creado_por",
          "parte.documento_numero",
          "parte.documento_pais",
          "parte.documento_tipo",
          "parte.dom_calle",
          "parte.dom_codigo_postal",
          "parte.dom_departamento",
          "parte.dom_localidad",
          "parte.dom_numero",
          "parte.dom_pais",
          "parte.dom_piso",
          "parte.dom_provincia",
          "parte.dom_texto",
          "parte.email",
          "parte.empresa_id",
          "parte.es_atajo",
          "parte.idempotencia_alta",
          "parte.naturaleza",
          "parte.nombre",
          "parte.nota",
          "parte.telefono",
          "parte_rol.empresa_id",
          "parte_rol.parte_id",
          "parte_rol.rol",
          "parte_vinculo.cargo",
          "parte_vinculo.de_parte_id",
          "parte_vinculo.empresa_id",
          "parte_vinculo.parte_id",
          "parte_vinculo.tipo",
          "pedido_de_ficha.empresa_id",
          "pedido_de_ficha.id",
          "pedido_de_ficha.objeto",
          "pedido_de_ficha.parte_id",
          "pedido_de_ficha.pedido_por",
          "pedido_de_ficha.valor",
          "presentacion_de_producto.cantidad",
          "presentacion_de_producto.de_peso_variable",
          "presentacion_de_producto.empresa_id",
          "presentacion_de_producto.id",
          "presentacion_de_producto.nombre",
          "presentacion_de_producto.nombre_clave",
          "presentacion_de_producto.producto_id",
          "punto_de_venta_de_la_ficha.empresa_id",
          "punto_de_venta_de_la_ficha.numero",
          "punto_de_venta_de_la_ficha.parte_id",
          "recepcion.clave_idempotencia",
          "recepcion.empresa_id",
          "recepcion.es_atajo",
          "recepcion.estado",
          "recepcion.hecho_en",
          "recepcion.huella",
          "recepcion.id",
          "recepcion.nivel",
          "recepcion.proveedor_id",
          "recepcion.registrado_por",
          "recepcion.remito_fecha",
          "recepcion.remito_numero",
          "recepcion.remito_punto_de_venta",
          "recepcion.sucursal_id",
          "saldo_de_linea_de_comprobante.cantidad_facturada",
          "saldo_de_linea_de_comprobante.comprobante_id",
          "saldo_de_linea_de_comprobante.empresa_id",
          "saldo_de_linea_de_comprobante.numero",
          "saldo_de_linea_de_recepcion.cantidad_recibida",
          "saldo_de_linea_de_recepcion.empresa_id",
          "saldo_de_linea_de_recepcion.numero",
          "saldo_de_linea_de_recepcion.recepcion_id",
          "tributo_de_comprobante.alicuota",
          "tributo_de_comprobante.base_imponible",
          "tributo_de_comprobante.comprobante_id",
          "tributo_de_comprobante.descripcion",
          "tributo_de_comprobante.empresa_id",
          "tributo_de_comprobante.importe",
          "tributo_de_comprobante.numero",
          "tributo_de_comprobante.tipo",
          "trabajo.empresa_id",
          "trabajo.tipo",
          "trabajo.datos",
          "trabajo.clave_idempotencia",
          ...traspasoDeLaEmpresa,
          ...fiscalDeLaEmpresa,
          ...facturacion,
          ...catalogo,
        ].sort(),
      );
      expect(porRol("pedernal_grupo")).toEqual(
        [
          // `resultado` desde 0007: PERMITIDO (propietario) o DENEGADO (intento de quien no lo es)
          ...["tenant_id", "persona_id", "empresa_id", "resultado"].map(
            (c) => `auditoria_acceso_grupo.${c}`,
          ),
          ...referenciaDeError,
        ].sort(),
      );
      expect(porRol("pedernal_trabajos")).toEqual([]);
      expect(porRol("pedernal_plataforma")).toEqual(
        [
          ...auditoriaDeEmpresa,
          ...["empresa_id", "lista", "tipo", "texto", "fijo"].map((c) => `motivo.${c}`), // 0290: solo siembra «Otro»
          ...["actor", "accion", "entidad", "entidad_id", "antes", "despues"].map(
            (c) => `auditoria_plataforma.${c}`,
          ),
          ...["admin_id", "clave", "operacion", "huella", "resultado"].map(
            (c) => `idempotencia_plataforma.${c}`,
          ),
          ...referenciaDeError,
          ...["tenant_id", "cuit", "razon_social", "zona_horaria"].map((c) => `empresa.${c}`),
          ...["empresa_id", "es_principal", "cuit"].map((c) => `emisor.${c}`), // 0006
          ...invitacionEmitida,
          ...invitacionEmpresa,
          ...["persona_id", "tenant_id", "rol", "activo"].map((c) => `membresia_tenant.${c}`),
          "persona.email",
          "sucursal.empresa_id",
          "sucursal.nombre",
          "tenant.nombre",
          "trabajo.empresa_id",
          "trabajo.tipo",
          "trabajo.datos",
          "trabajo.clave_idempotencia",
          // 0027: la plataforma agrega valores a las listas (nunca «fija»)
          "valor_de_lista.lista",
          "valor_de_lista.nombre",
          ...traspasoDePlataforma,
          ...marcasYPlanes,
        ].sort(),
      );
    });

    it("PUBLIC no tiene privilegios sobre las tablas", async () => {
      const publicos = await filas(
        `select 1 from information_schema.table_privileges where table_schema = 'public' and grantee = 'PUBLIC'`,
      );
      expect(publicos).toEqual([]);
    });
  });

  describe("endurecimiento del esquema", () => {
    const MIGRACION = readFileSync(
      join(import.meta.dirname, "../../migraciones/0001_base.sql"),
      "utf8",
    );
    const SEARCH_PATH_FIJO = "search_path=pg_catalog, public, pg_temp";

    it("toda función del esquema public fija su search_path (con pg_temp al final)", async () => {
      const funciones = await filas<{ firma: string; proconfig: string[] | null }>(
        `select p.oid::regprocedure::text as firma, p.proconfig
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public'
           and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
         order by 1`,
      );
      expect(funciones.length, "hay funciones que revisar").toBeGreaterThan(10);
      const sinFijar = funciones
        .filter((f) => !(f.proconfig ?? []).includes(SEARCH_PATH_FIJO))
        .map((f) => f.firma);
      expect(sinFijar, "funciones sin search_path fijo").toEqual([]);
    });

    it("la ÚNICA función SECURITY DEFINER del esquema public es contexto_firmado, con search_path fijo y dueña ajena a los roles limitados", async () => {
      const definer = await filas<{
        proname: string;
        proconfig: string[] | null;
        dueno: string;
      }>(
        `select p.proname, p.proconfig, r.rolname as dueno
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
         join pg_roles r on r.oid = p.proowner
         where n.nspname = 'public' and p.prosecdef
         order by 1`,
      );
      expect(definer.map((f) => f.proname)).toEqual(["contexto_firmado"]);
      expect(definer[0]?.proconfig).toContain(SEARCH_PATH_FIJO);
      expect(ROLES).not.toContain(definer[0]?.dueno);
    });

    it("los cuatro roles pueden ejecutar contexto_firmado y las app_*, y PUBLIC no", async () => {
      for (const funcion of [
        "contexto_firmado()",
        "app_empresa_id()",
        "app_tenant_id()",
        "app_persona_id()",
        "app_token_invitacion()",
      ]) {
        for (const rol of ROLES) {
          const { rows } = await dueno.query<{ puede: boolean }>(
            `select has_function_privilege($1, $2::regprocedure, 'EXECUTE') as puede`,
            [rol, `public.${funcion}`],
          );
          expect(rows[0]?.puede, `${rol} ejecuta ${funcion}`).toBe(true);
        }
      }
    });

    it("ninguna función del esquema public es ejecutable por PUBLIC", async () => {
      const abiertas = await filas<{ firma: string }>(
        `select p.oid::regprocedure::text as firma
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public'
           and (
             p.proacl is null
             or exists (
               select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE'
             )
           )
         order by 1`,
      );
      expect(abiertas, "funciones con EXECUTE para PUBLIC").toEqual([]);
    });

    it("las funciones que se creen después también nacen cerradas (privilegios por defecto)", async () => {
      if (base === null) return;
      const aparte = await crearBaseAparte(base);
      const cliente = new pg.Client({ connectionString: aparte.base.dueno });
      await cliente.connect();
      try {
        await cliente.query(
          "create function funcion_futura() returns int language sql as 'select 1'",
        );
        const { rows } = await cliente.query<{ abierta: boolean }>(
          `select (p.proacl is null or exists (
                     select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE'
                   )) as abierta
           from pg_proc p where p.proname = 'funcion_futura'`,
        );
        expect(rows).toEqual([{ abierta: false }]);
      } finally {
        await cliente.end();
        await aparte.destruir();
      }
    });

    // `security_invoker` solo existe en las vistas comunes ('v'): Postgres lo rechaza en las vistas
    // materializadas ("unrecognized parameter") y en las tablas particionadas ("cannot specify
    // storage parameters"). Por eso cada clase tiene su propia regla.
    const vistasSinSecurityInvoker = async (cliente: pg.Client) =>
      (
        await cliente.query<{ relname: string; relkind: string }>(
          `select c.relname, c.relkind
           from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'v'
             and not ('security_invoker=true' = any (coalesce(c.reloptions, '{}')))
           order by 1`,
        )
      ).rows;

    // Una vista materializada no admite RLS y se llena con los permisos de su dueño (en Neon, un rol
    // que evade RLS): mezclaría clientes. Las alternativas son una tabla de resumen común, con RLS.
    const vistasMaterializadas = async (cliente: pg.Client) =>
      (
        await cliente.query<{ relname: string; relkind: string }>(
          `select c.relname, c.relkind
           from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'm'
           order by 1`,
        )
      ).rows;

    it("no hay vistas comunes sin security_invoker", async () => {
      expect(await vistasSinSecurityInvoker(dueno)).toEqual([]);
    });

    it("no hay vistas materializadas (no admiten RLS: se usa una tabla de resumen con RLS)", async () => {
      expect(await vistasMaterializadas(dueno)).toEqual([]);
    });

    it("los chequeos de vistas y de tablas particionadas muerden", async () => {
      if (base === null) return;
      const aparte = await crearBaseAparte(base);
      const cliente = new pg.Client({ connectionString: aparte.base.dueno });
      await cliente.connect();
      try {
        await cliente.query("create view vista_abierta as select id from tenant");
        await cliente.query(
          "create view vista_cerrada with (security_invoker = true) as select id from tenant",
        );
        await cliente.query(
          "create materialized view vista_materializada as select id from tenant",
        );
        await cliente.query("create table madre (id int not null, v int) partition by range (id)");
        // Una tabla con empresa_id, sin clave ni política y con permiso: la ven los dos chequeos. Una vista igual, no.
        await cliente.query("create table suelta (empresa_id uuid)");
        await cliente.query(
          "create view vista_con_empresa with (security_invoker = true) as select empresa_id from suelta",
        );
        await cliente.query("grant select on suelta, vista_con_empresa to pedernal_app");
        expect(await tablasSinClaveAEmpresa(cliente)).toEqual([{ tabla: "suelta" }]);
        expect(await tablasSinPolitica(cliente)).toEqual([
          { tabla: "suelta", rol: "pedernal_app" },
        ]);
        expect(await vistasSinSecurityInvoker(cliente)).toEqual([
          { relname: "vista_abierta", relkind: "v" },
        ]);
        expect(await vistasMaterializadas(cliente)).toEqual([
          { relname: "vista_materializada", relkind: "m" },
        ]);
        // La tabla madre particionada aparece en el control de RLS, sin RLS: ese test fallaría.
        const madre = (await tablasDeNegocio(cliente)).find((t) => t.relname === "madre");
        expect(madre).toMatchObject({
          relkind: "p",
          relrowsecurity: false,
          relforcerowsecurity: false,
        });
      } finally {
        await cliente.end();
        await aparte.destruir();
      }
    });

    it("toda política de alta o cambio de la aplicación sobre sucursal, trabajo y auditoria_empresa exige empresa_operable", async () => {
      const sinEmpresaOperable = await filas<{ tablename: string; policyname: string }>(
        `select tablename, policyname from pg_policies
         where schemaname = 'public' and 'pedernal_app' = any (roles)
           and tablename in ('sucursal', 'trabajo', 'auditoria_empresa')
           and cmd in ('INSERT', 'UPDATE', 'ALL')
           and coalesce(with_check, qual, '') not like '%empresa_operable(%'
         order by 1, 2`,
      );
      expect(sinEmpresaOperable, "políticas sin empresa_operable").toEqual([]);
      // Y existen todas las que tienen que existir (el test anterior no pasa por vacío).
      const existentes = await filas<{ tablename: string; cmd: string }>(
        `select tablename, cmd from pg_policies
         where schemaname = 'public' and 'pedernal_app' = any (roles)
           and tablename in ('sucursal', 'trabajo', 'auditoria_empresa')
           and cmd in ('INSERT', 'UPDATE', 'ALL')
         order by 1, 2`,
      );
      expect(existentes).toEqual([
        { tablename: "auditoria_empresa", cmd: "INSERT" },
        // La del contexto de invitación (H3): también exige empresa_operable, o la empresa en alta.
        { tablename: "auditoria_empresa", cmd: "INSERT" },
        { tablename: "sucursal", cmd: "INSERT" },
        { tablename: "sucursal", cmd: "UPDATE" },
        { tablename: "trabajo", cmd: "INSERT" },
      ]);
    });

    it("la auditoría de la aplicación exige que el actor sea la persona del contexto", async () => {
      const { rows } = await dueno.query<{ with_check: string }>(
        `select with_check from pg_policies
         where schemaname = 'public' and policyname = 'auditoria_empresa_app_alta'`,
      );
      expect(rows[0]?.with_check).toMatch(
        /NOT \(actor_persona_id IS DISTINCT FROM \(\s*SELECT app_persona_id\(\)/,
      );
    });

    it("la zona horaria se valida con un disparador y no con un CHECK que cambiaría con tzdata", async () => {
      const { rows } = await dueno.query<{ conname: string }>(
        `select conname from pg_constraint where conrelid = 'public.empresa'::regclass and contype = 'c'`,
      );
      expect(rows.map((r) => r.conname)).not.toContain("empresa_zona_horaria_ck");
    });

    it("ningún rol limitado tiene TEMP sobre la base, ni PUBLIC", async () => {
      const { rows } = await dueno.query<{ rol: string; temp: boolean }>(
        `select r as rol, has_database_privilege(r, current_database(), 'TEMP') as temp
         from unnest($1::text[]) as r order by 1`,
        [[...ROLES]],
      );
      expect(rows).toEqual([...ROLES].sort().map((rol) => ({ rol, temp: false })));
      const { rows: publico } = await dueno.query(
        `select 1 from pg_database d, aclexplode(d.datacl) a
         where d.datname = current_database() and a.grantee = 0 and a.privilege_type = 'TEMPORARY'`,
      );
      expect(publico).toEqual([]);
    });

    it("cada rol tiene fijados statement_timeout, idle_in_transaction_session_timeout y lock_timeout", async () => {
      const { rows } = await dueno.query<{ rolname: string; setconfig: string[] }>(
        `select r.rolname, s.setconfig
         from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
         where s.setdatabase = 0 and r.rolname = any($1) order by 1`,
        [[...ROLES]],
      );
      expect(rows.map((r) => r.rolname)).toEqual([...ROLES].sort());
      for (const fila of rows) {
        expect([...fila.setconfig].sort(), fila.rolname).toEqual([
          "idle_in_transaction_session_timeout=60s",
          "lock_timeout=15s",
          "statement_timeout=30s",
        ]);
      }
    });

    describe("la migración frena a un rol que es miembro de otro", () => {
      // El primer bloque DO del archivo crea y revisa los roles. Se corre en una transacción que
      // se deshace: ni la pertenencia de prueba ni nada de lo que haga queda en el servidor.
      const bloqueDeRoles = /^DO \$\$[\s\S]*?^\$\$;/m.exec(MIGRACION)?.[0] ?? "";

      it("el bloque de roles se localiza y, sin pertenencias ajenas, corre sin errores", async () => {
        expect(bloqueDeRoles).toContain("CREATE ROLE");
        await dueno.query("begin");
        try {
          await expect(dueno.query(bloqueDeRoles)).resolves.toBeDefined();
        } finally {
          await dueno.query("rollback");
        }
      });

      it("falla con un mensaje claro si uno de los cuatro roles es miembro de otro rol", async () => {
        await dueno.query("begin");
        try {
          await dueno.query("grant pg_monitor to pedernal_app");
          await expect(dueno.query(bloqueDeRoles)).rejects.toThrow(
            /pedernal_app es miembro de pg_monitor/,
          );
        } finally {
          await dueno.query("rollback");
        }
      });
    });

    describe("las funciones no se dejan suplantar con tablas temporales", () => {
      // Lo que prueban estos tests no depende de REVOKE TEMPORARY: el dueño de la base (que sí
      // puede crear temporales) arma tablas falsas y las funciones deben ignorarlas. Se hace todo
      // en una transacción que se deshace.
      const enTransaccion = async (cuerpo: () => Promise<void>) => {
        await dueno.query("begin");
        try {
          await cuerpo();
        } finally {
          await dueno.query("rollback");
        }
      };
      const escalar = async <T>(texto: string, parametros: unknown[] = []) =>
        (await dueno.query<{ v: T }>(`select ${texto} as v`, parametros)).rows[0]?.v;

      /** Un tenant suspendido con una empresa ACTIVE, y copias temporales "falsas" donde todo opera. */
      const armarSuplantacion = async () => {
        const { rows: t } = await dueno.query<{ id: string }>(
          "insert into public.tenant (nombre) values ('suplantacion') returning id",
        );
        const tenant = t[0]?.id as string;
        const { rows: e } = await dueno.query<{ id: string }>(
          `insert into public.empresa (tenant_id, cuit, razon_social, estado)
           values ($1, '30500010912', 'suplantacion', 'ACTIVE') returning id`,
          [tenant],
        );
        const empresa = e[0]?.id as string;
        const { rows: o } = await dueno.query<{ id: string }>(
          `insert into public.empresa (tenant_id, cuit, razon_social, estado)
           values ($1, $2, 'suplantacion 2', 'ACTIVE') returning id`,
          [tenant, cuitUnico()],
        );
        const otraEmpresa = o[0]?.id as string;
        await dueno.query(
          "update public.tenant set estado = 'SUSPENDED', motivo_estado = 'prueba' where id = $1",
          [tenant],
        );
        const { rows: p } = await dueno.query<{ id: string }>(
          "insert into public.persona (email) values ('suplantacion@prueba.test') returning id",
        );
        const persona = p[0]?.id as string;
        // Las copias falsas: el tenant figura ACTIVE (y `empresa` cuelga de él, así que parece
        // operable), `otraEmpresa` cuelga de un tenant inventado, y la persona es propietaria.
        await dueno.query("create temp table tenant as select * from public.tenant");
        await dueno.query("update pg_temp.tenant set estado = 'ACTIVE', motivo_estado = null");
        await dueno.query("create temp table empresa as select * from public.empresa");
        await dueno.query(
          "update pg_temp.empresa set tenant_id = gen_random_uuid() where id = $1",
          [otraEmpresa],
        );
        await dueno.query("create temp table persona as select * from public.persona");
        await dueno.query(
          "create temp table membresia_tenant (like public.membresia_tenant including defaults)",
        );
        await dueno.query(
          "insert into pg_temp.membresia_tenant (persona_id, tenant_id, rol, activo) values ($1, $2, 'PROPIETARIO', true)",
          [persona, tenant],
        );
        // El dueño también pasa por el contexto firmado: token de SU rol de sesión y de esa persona.
        const { rows: sesion } = await dueno.query<{ u: string }>("select session_user::text as u");
        const token = firmarCarga(base!.clave, {
          u: sesion[0]?.u as string,
          e: null,
          t: null,
          p: persona,
          i: null,
          x: Math.floor(Date.now() / 1000) + 300,
          a: null,
          s: null,
        });
        await dueno.query("select set_config('app.ctx', $1, true)", [token]);
        return { tenant, empresa, otraEmpresa, persona };
      };

      it("empresa_operable, tenant_activo, tenant_de_empresa y es_propietario_activo miran las tablas reales", async () => {
        await enTransaccion(async () => {
          const { tenant, empresa, otraEmpresa } = await armarSuplantacion();
          expect(await escalar<boolean>("public.empresa_operable($1)", [empresa])).toBe(false);
          expect(await escalar<boolean>("public.tenant_activo($1)", [tenant])).toBe(false);
          expect(await escalar<string>("public.tenant_de_empresa($1)", [otraEmpresa])).toBe(tenant);
          expect(await escalar<boolean>("public.es_propietario_activo($1)", [tenant])).toBe(false);
        });
      });

      it("los disparadores de alta de tenant y de empresa tampoco leen tablas temporales", async () => {
        await enTransaccion(async () => {
          const { tenant } = await armarSuplantacion();
          // Instalación SINGLE de verdad, con un "MULTI" falso en una temporal.
          await dueno.query("create temp table instalacion as select * from public.instalacion");
          await dueno.query("update public.instalacion set modo = 'SINGLE'");
          await dueno.query("savepoint s1");
          await expect(
            dueno.query("insert into public.tenant (nombre) values ('segundo')"),
          ).rejects.toMatchObject({ code: "23514", constraint: "tenant_instalacion_single" });
          await dueno.query("rollback to savepoint s1");
          // El tenant real está suspendido (el falso, ACTIVE): la empresa nueva se rechaza igual.
          await dueno.query("update public.instalacion set modo = 'MULTI'");
          await expect(
            dueno.query(
              `insert into public.empresa (tenant_id, cuit, razon_social) values ($1, $2, 'nueva')`,
              [tenant, cuitUnico()],
            ),
          ).rejects.toMatchObject({ code: "23514", constraint: "empresa_tenant_no_activo" });
        });
      });
    });

    it("sin la fila de instalación el alta de tenant falla cerrado, no asume MULTI", async () => {
      await dueno.query("begin");
      try {
        await dueno.query("delete from public.instalacion");
        await expect(
          dueno.query("insert into public.tenant (nombre) values ('sin instalacion')"),
        ).rejects.toThrow(/falta su fila/);
      } finally {
        await dueno.query("rollback");
      }
    });

    it("los nombres no aceptan espacios en blanco al inicio ni al final (tampoco tabulaciones ni saltos)", async () => {
      for (const nombre of [" a", "a ", "\ta", "a\n", "", " "]) {
        await dueno.query("begin");
        try {
          await expect(
            dueno.query("insert into public.tenant (nombre) values ($1)", [nombre]),
            JSON.stringify(nombre),
          ).rejects.toMatchObject({ code: "23514", constraint: "tenant_nombre_ck" });
        } finally {
          await dueno.query("rollback");
        }
      }
      await dueno.query("begin");
      try {
        await dueno.query("insert into public.tenant (nombre) values ('Grupo Uno  Sur')");
      } finally {
        await dueno.query("rollback");
      }
    });

    it("lo mismo vale para la razón social de la empresa y el nombre de la sucursal", async () => {
      await dueno.query("begin");
      try {
        const { rows } = await dueno.query<{ id: string }>(
          "insert into public.tenant (nombre) values ('espacios') returning id",
        );
        const tenant = rows[0]?.id as string;
        const alta = (razonSocial: string) =>
          dueno.query(
            "insert into public.empresa (tenant_id, cuit, razon_social) values ($1, '30500010912', $2)",
            [tenant, razonSocial],
          );
        for (const razonSocial of [
          " Mi Empresa",
          "Mi Empresa ",
          "\tMi Empresa",
          "Mi Empresa\n",
          "",
        ]) {
          await dueno.query("savepoint s");
          await expect(alta(razonSocial), JSON.stringify(razonSocial)).rejects.toMatchObject({
            code: "23514",
            constraint: "empresa_razon_social_ck",
          });
          await dueno.query("rollback to savepoint s");
        }
        await alta("Mi Empresa");
        const { rows: e } = await dueno.query<{ id: string }>(
          "select id from public.empresa where tenant_id = $1",
          [tenant],
        );
        for (const nombre of [" Central", "Central ", "\tCentral", "Central\n", ""]) {
          await dueno.query("savepoint s");
          await expect(
            dueno.query("insert into public.sucursal (empresa_id, nombre) values ($1, $2)", [
              e[0]?.id,
              nombre,
            ]),
            JSON.stringify(nombre),
          ).rejects.toMatchObject({ code: "23514", constraint: "sucursal_nombre_ck" });
          await dueno.query("rollback to savepoint s");
        }
      } finally {
        await dueno.query("rollback");
      }
    });

    it("la zona horaria se valida al dar de alta y al cambiarla, con el nombre de restricción que el módulo traduce", async () => {
      await dueno.query("begin");
      try {
        const { rows } = await dueno.query<{ id: string }>(
          "insert into public.tenant (nombre) values ('zonas') returning id",
        );
        const tenant = rows[0]?.id as string;
        const alta = (zona: string | null) =>
          dueno.query(
            "insert into public.empresa (tenant_id, cuit, razon_social, zona_horaria) values ($1, '30500010912', 'zonas', $2)",
            [tenant, zona],
          );
        await dueno.query("savepoint s");
        await expect(alta("Marte/Olympus")).rejects.toMatchObject({
          code: "23514",
          constraint: "empresa_zona_horaria_ck",
        });
        await dueno.query("rollback to savepoint s");
        // Un NULL lo rechaza NOT NULL, no el disparador.
        await expect(alta(null)).rejects.toMatchObject({ code: "23502" });
        await dueno.query("rollback to savepoint s");
        await alta("America/Argentina/Cordoba");
        await dueno.query("savepoint s");
        await expect(
          dueno.query(
            "update public.empresa set zona_horaria = 'Marte/Olympus' where tenant_id = $1",
            [tenant],
          ),
        ).rejects.toMatchObject({ code: "23514", constraint: "empresa_zona_horaria_ck" });
        await dueno.query("rollback to savepoint s");
        await dueno.query("update public.empresa set zona_horaria = 'UTC' where tenant_id = $1", [
          tenant,
        ]);
      } finally {
        await dueno.query("rollback");
      }
    });
  });

  describe("restricciones y tipos", () => {
    it("toda restricción de las tablas de un módulo tiene su traducción declarada, y no sobra ninguna", async () => {
      const restricciones = await filas<{ nombre: string }>(
        `select conname as nombre from pg_constraint
         where conrelid = any(array['public.tenant','public.empresa','public.sucursal','public.interruptor_de_empresa']::regclass[])
           and contype in ('p', 'u', 'c', 'f', 'x')
         union
         select indexname as nombre from pg_indexes
         where schemaname = 'public' and tablename in ('tenant', 'empresa', 'sucursal', 'interruptor_de_empresa')
           and indexdef like 'CREATE UNIQUE INDEX%' and indexname not like '%pkey' and indexname not like '%_key'`,
      );
      const declaradas = new Set([
        ...Object.keys(ERRORES_DE_TENANT_POR_RESTRICCION),
        ...Object.keys(ERRORES_DE_EMPRESAS_POR_RESTRICCION),
      ]);
      const existentes = new Set(restricciones.map((r) => r.nombre));
      const sinTraduccion = [...existentes].filter((n) => !declaradas.has(n)).sort();
      expect(sinTraduccion, "restricciones sin traducción declarada").toEqual([]);
      const sobrantes = [...declaradas].filter(
        (n) => !existentes.has(n) && !RESTRICCIONES_DE_DISPARADORES.includes(n),
      );
      expect(sobrantes, "traducciones de restricciones que no existen").toEqual([]);
    });

    // Una restricción única que NO incluye `empresa_id` deja que un cliente detecte, por el error de
    // duplicado (o por un `ON CONFLICT DO NOTHING` que no inserta nada), que un valor existe en OTRO
    // cliente. Se exceptúan las columnas que el cliente no elige (identidad o valor por defecto: ids
    // generados por la base). La unicidad global es una decisión de negocio explícita (por ejemplo el
    // CUIT), y vive en tablas que no tienen `empresa_id`.
    const unicasSinEmpresa = async (cliente: pg.Client) =>
      (
        await cliente.query<{ tabla: string; indice: string }>(
          `select c.relname as tabla, ic.relname as indice
           from pg_index i
           join pg_class c on c.oid = i.indrelid
           join pg_class ic on ic.oid = i.indexrelid
           join pg_namespace n on n.oid = c.relnamespace
           join pg_attribute e on e.attrelid = c.oid and e.attname = 'empresa_id' and not e.attisdropped
           where n.nspname = 'public' and i.indisunique
             and not (e.attnum = any (i.indkey::int2[]))
             and exists (
               select 1
               from unnest(i.indkey::int2[]) as k(attnum)
               join pg_attribute a on a.attrelid = c.oid and a.attnum = k.attnum
               where a.attidentity = ''
                 and not exists (select 1 from pg_attrdef d where d.adrelid = c.oid and d.adnum = a.attnum)
             )
           order by 1, 2`,
        )
      ).rows;

    it("toda restricción única de una tabla con empresa_id la incluye (nada de detectar datos de otro cliente), salvo las excepciones explícitas vidriera_publica_codigo_uk, vidriera_publica_nombre_de_direccion_uk, emisor_cuit_uk, pedido_de_pago_token_uk, portal_de_empresa_codigo_uk y referencia_de_error_referencia_uk", async () => {
      expect(await unicasSinEmpresa(dueno)).toEqual([
        { tabla: "emisor", indice: "emisor_cuit_uk" }, // el CUIT del secundario es único en toda la instalación
        // El token de respuesta del pedido de pago es la llave con la que se reconoce el mail de respuesta: único en toda la plataforma, de 128 bits al azar (0196).
        { tabla: "pedido_de_pago", indice: "pedido_de_pago_token_uk" },
        // El código del portal es la llave pública del QR de la empresa, única en toda la plataforma, como vidriera_publica_codigo_uk (0078).
        { tabla: "portal_de_empresa", indice: "portal_de_empresa_codigo_uk" },
        // La referencia de error la sortea el servidor y quien la escribe no puede leer la tabla (0007, P5).
        { tabla: "referencia_de_error", indice: "referencia_de_error_referencia_uk" },
        // El código de una carta es la llave pública del QR: único en TODA la plataforma, o dos empresas tendrían el mismo QR (0043, carta real §3.2).
        { tabla: "vidriera_publica", indice: "vidriera_publica_codigo_uk" },
        // El nombre de la dirección de la carta es único por MARCA (la dueña del host compartido), no por empresa: dos empresas de la misma marca no pueden tener la misma dirección `https://<host>/<nombre>`
        // (0123). Lo que revela un choque es que ese nombre ya está tomado, y un nombre tomado es una dirección pública: ver «la premisa de vidriera_publica_nombre_de_direccion_uk».
        { tabla: "vidriera_publica", indice: "vidriera_publica_nombre_de_direccion_uk" },
      ]);
    });

    it("la premisa de referencia_de_error_referencia_uk: solo la plataforma lee la tabla, así que un choque de referencias no deja ver nada de otra empresa", async () => {
      const leen = await filas<{ grantee: string }>(
        `select distinct grantee from information_schema.column_privileges
         where table_schema = 'public' and table_name = 'referencia_de_error' and privilege_type = 'SELECT'
           and (grantee = any($1) or grantee = 'PUBLIC' or grantee in ('pedernal_autenticacion', 'pedernal_publico'))
         order by 1`,
        [[...ROLES]],
      );
      expect(leen).toEqual([{ grantee: "pedernal_plataforma" }]);
    });

    it("la premisa de vidriera_publica_nombre_de_direccion_uk: lo escribe solo la aplicación, lo lee el rol público únicamente con la política por nombre (y su alcance: marca y empresa del host), y la marca de la carta no la escribe nadie", async () => {
      const privilegios = async (columna: string) =>
        filas<{ grantee: string; privilege_type: string }>(
          `select grantee, privilege_type from information_schema.column_privileges
           where table_schema = 'public' and table_name = 'vidriera_publica' and column_name = $2
             and (grantee = any($1) or grantee = 'PUBLIC' or grantee in ('pedernal_autenticacion', 'pedernal_publico'))
           order by 1, 2`,
          [[...ROLES], columna],
        );
      const delNombre = await privilegios("nombre_de_direccion");
      expect(delNombre.filter((p) => p.privilege_type !== "SELECT")).toEqual([
        { grantee: "pedernal_app", privilege_type: "INSERT" },
        { grantee: "pedernal_app", privilege_type: "UPDATE" },
      ]);
      expect(delNombre.filter((p) => p.privilege_type === "SELECT").map((p) => p.grantee)).toEqual([
        "pedernal_app",
        "pedernal_publico",
      ]);
      // `marca_id` la fija un disparador desde la empresa: nadie tiene permiso para escribirla ni el rol público para leerla.
      expect(
        (await privilegios("marca_id")).filter(
          (p) => p.grantee !== "pedernal_app" || p.privilege_type !== "SELECT",
        ),
      ).toEqual([]);
      const porNombre = (
        await filas<{ qual: string }>(
          `select qual from pg_policies where tablename = 'vidriera_publica' and 'pedernal_publico' = any(roles) and qual like '%app.nombre_de_carta%'`,
        )
      ).map((p) => p.qual);
      expect(porNombre).toHaveLength(1);
      expect(porNombre[0]).toContain("EN_LINEA");
      expect(porNombre[0]).toContain("app.marca_del_host");
      expect(porNombre[0]).toContain("app.empresa_del_nombre");
      // Y NO la de la raíz del host: no activa la política de 0096 (cartas de una empresa por su variable).
      expect(porNombre[0]).not.toContain("app.empresa_del_host");
      expect(porNombre[0]).not.toContain("app.codigo_de_carta");
      expect(porNombre[0]).not.toContain("SELECT");
    });

    it("la premisa de vidriera_publica_codigo_uk: el código nace en el alta y nadie lo cambia, y el rol público solo ve el de la carta que pide por su código", async () => {
      // Quién puede ESCRIBIR el código: la aplicación en el alta (lo genera un puerto de azar de 128 bits, no lo elige quien opera) y nadie en un cambio.
      const escriben = await filas<{ grantee: string; privilege_type: string }>(
        `select grantee, privilege_type from information_schema.column_privileges
         where table_schema = 'public' and table_name = 'vidriera_publica' and column_name = 'codigo'
           and privilege_type in ('INSERT', 'UPDATE')
           and (grantee = any($1) or grantee = 'PUBLIC' or grantee in ('pedernal_autenticacion', 'pedernal_publico'))
         order by 1, 2`,
        [[...ROLES]],
      );
      expect(escriben).toEqual([{ grantee: "pedernal_app", privilege_type: "INSERT" }]);
      // Quién puede LEERLO fuera de su empresa: solo el rol público y solo con la política por código (sin `app.codigo_de_carta` no ve ninguna fila).
      const leen = await filas<{ grantee: string }>(
        `select distinct grantee from information_schema.column_privileges
         where table_schema = 'public' and table_name = 'vidriera_publica' and column_name = 'codigo' and privilege_type = 'SELECT'
           and (grantee = any($1) or grantee = 'PUBLIC' or grantee in ('pedernal_autenticacion', 'pedernal_publico'))
         order by 1`,
        [[...ROLES]],
      );
      expect(leen).toEqual([{ grantee: "pedernal_app" }, { grantee: "pedernal_publico" }]);
      const politicasPublicas = await filas<{ policyname: string; qual: string }>(
        `select policyname, qual from pg_policies where tablename = 'vidriera_publica' and 'pedernal_publico' = any(roles)`,
      );
      // Tres políticas públicas: la de siempre por `app.codigo_de_carta` (UNA carta), la del portal (0078), por `app.empresa_del_portal`, que solo deja ver las cartas EN LÍNEA
      // de sucursales con una tarjeta o una zona del portal (ver `portal-lectura.test.ts`, «variante B»), y la de la raíz del host dedicado (0096), por `app.empresa_del_host`, que
      // deja ver las cartas EN LÍNEA de UNA empresa (ver `carta-publica-raiz*.test.ts`). Cada una mira solo SU variable.
      // Y la cuarta (0123), por `app.nombre_de_carta`, `app.marca_del_host` y `app.empresa_del_nombre`: UNA carta EN LÍNEA por su nombre de dirección dentro de la marca del host (ver `carta-nombre-de-direccion.test.ts`).
      expect(politicasPublicas).toHaveLength(4);
      const porCarta = politicasPublicas.find((p) => p.qual.includes("app.codigo_de_carta"));
      const porPortal = politicasPublicas.find((p) => p.qual.includes("app.empresa_del_portal"));
      expect(porCarta?.qual).not.toContain("app.empresa_del_portal");
      expect(porPortal?.qual).not.toContain("app.codigo_de_carta");
      expect(porPortal?.qual).toContain("portal_tarjeta");
      expect(porPortal?.qual).toContain("portal_zona");
      expect(porPortal?.qual).toContain("EN_LINEA");
      const porHost = politicasPublicas.find((p) => p.qual.includes("app.empresa_del_host"));
      expect(porHost?.qual).not.toContain("app.codigo_de_carta");
      expect(porHost?.qual).not.toContain("app.empresa_del_portal");
      expect(porHost?.qual).toContain("EN_LINEA");
      expect(porCarta?.qual).not.toContain("app.empresa_del_host");
      expect(porPortal?.qual).not.toContain("app.empresa_del_host");
    });

    it("la premisa de emisor_cuit_uk: solo la plataforma escribe emisor.cuit (si el cliente lo escribiera, el error de duplicado le mostraría los CUIT ajenos)", async () => {
      const escriben = await filas<{ grantee: string; privilege_type: string }>(
        `select grantee, privilege_type from information_schema.column_privileges
         where table_schema = 'public' and table_name = 'emisor' and column_name = 'cuit'
           and privilege_type in ('INSERT', 'UPDATE')
           and (grantee = any($1) or grantee = 'PUBLIC' or grantee = 'pedernal_autenticacion')
         order by 1, 2`,
        [[...ROLES]],
      );
      expect(escriben).toEqual([
        { grantee: "pedernal_plataforma", privilege_type: "INSERT" },
        { grantee: "pedernal_plataforma", privilege_type: "UPDATE" },
      ]);
    });

    it("el chequeo de unicidad muerde: detecta una única sin empresa_id y acepta las que corresponden", async () => {
      if (base === null) return;
      const aparte = await crearBaseAparte(base);
      const cliente = new pg.Client({ connectionString: aparte.base.dueno });
      await cliente.connect();
      try {
        await cliente.query(`create table producto_mala (
          id uuid primary key default gen_random_uuid(), empresa_id uuid not null, sku text not null,
          unique (sku))`);
        await cliente.query(`create table producto_buena (
          id uuid primary key default gen_random_uuid(), empresa_id uuid not null, sku text not null,
          unique (empresa_id, sku))`);
        await cliente.query(`create table producto_clave_propia (
          codigo text primary key, empresa_id uuid not null)`);
        await cliente.query(`create table producto_global (id uuid primary key, sku text unique)`);
        expect(await unicasSinEmpresa(cliente)).toEqual([
          { tabla: "emisor", indice: "emisor_cuit_uk" }, // la excepción explícita de 0006
          { tabla: "pedido_de_pago", indice: "pedido_de_pago_token_uk" }, // la excepción explícita de 0196
          { tabla: "portal_de_empresa", indice: "portal_de_empresa_codigo_uk" }, // la excepción explícita de 0078
          { tabla: "producto_clave_propia", indice: "producto_clave_propia_pkey" },
          { tabla: "producto_mala", indice: "producto_mala_sku_key" },
          { tabla: "referencia_de_error", indice: "referencia_de_error_referencia_uk" }, // la de 0007
          { tabla: "vidriera_publica", indice: "vidriera_publica_codigo_uk" }, // la excepción explícita de 0043
          { tabla: "vidriera_publica", indice: "vidriera_publica_nombre_de_direccion_uk" }, // la excepción explícita de 0123
        ]);
      } finally {
        await cliente.end();
        await aparte.destruir();
      }
    });

    it("las columnas de cada tabla coinciden con los tipos del módulo", async () => {
      const columnasDe = async (tabla: string) =>
        (
          await filas<{ column_name: string }>(
            `select column_name from information_schema.columns
             where table_schema = 'public' and table_name = $1 order by ordinal_position`,
            [tabla],
          )
        ).map((c) => c.column_name);
      expect(await columnasDe("tenant")).toEqual([...COLUMNAS_DE_TENANT]);
      expect(await columnasDe("empresa")).toEqual([...COLUMNAS_DE_EMPRESAS.empresa]);
      expect(await columnasDe("sucursal")).toEqual([...COLUMNAS_DE_EMPRESAS.sucursal]);
    });

    it("el CUIT se valida igual en SQL y en TypeScript (miles de casos al azar)", async () => {
      const candidatos = new Set<string>([
        "20123456786",
        "33693450239",
        "20123456787",
        "0000000000" + "0",
        "00000000060",
        "2012345678",
        "abcdefghijk",
        "",
      ]);
      while (candidatos.size < 3000) {
        let texto = "";
        const largo = randomInt(0, 10) === 0 ? randomInt(1, 14) : 11;
        for (let i = 0; i < largo; i++) texto += String(randomInt(0, 10));
        candidatos.add(texto);
      }
      // Entre los aleatorios casi ninguno es válido: se agregan válidos construidos a propósito.
      for (let i = 0; i < 500; i++) {
        let diez = "";
        for (let j = 0; j < 10; j++) diez += String(randomInt(0, 10));
        for (let d = 0; d <= 9; d++) candidatos.add(`${diez}${d}`);
      }
      const lista = [...candidatos];
      const { rows } = await dueno.query<{ texto: string; valido: boolean }>(
        `select t as texto, cuit_valido(t) as valido from unnest($1::text[]) as t`,
        [lista],
      );
      expect(rows).toHaveLength(lista.length);
      const distintos = rows.filter(
        (r) => r.valido !== (/^\d{11}$/.test(r.texto) && cuitDesdeTexto(r.texto).ok),
      );
      expect(distintos).toEqual([]);
      expect(rows.some((r) => r.valido)).toBe(true);
      expect(rows.some((r) => !r.valido)).toBe(true);
    });
  });

  describe("máquina de estados de la empresa", () => {
    const ESTADOS: readonly EstadoDeEmpresa[] = [
      "PROVISIONING",
      "ACTIVE",
      "SUSPENDED",
      "CANCELLED",
      "DELETING",
    ];

    it("la base permite exactamente las transiciones que el dominio permite", async () => {
      await dueno.query("begin");
      try {
        const { rows: t } = await dueno.query<{ id: string }>(
          "insert into tenant (nombre) values ('transiciones') returning id",
        );
        const tenant = t[0]?.id;
        let cuit = 30000000000;
        for (const desde of ESTADOS) {
          for (const hacia of ESTADOS) {
            if (desde === hacia) continue;
            const digitos = String(cuit++);
            const valido = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
              .map((d) => `${digitos.slice(0, 10)}${d}`)
              .find((c) => cuitDesdeTexto(c).ok);
            if (valido === undefined) continue;
            await dueno.query("savepoint s");
            const motivo = (e: string) =>
              e === "SUSPENDED" || e === "CANCELLED" ? "motivo" : null;
            const { rows } = await dueno.query<{ id: string }>(
              `insert into empresa (tenant_id, cuit, razon_social, estado, motivo_estado)
               values ($1, $2, 'transicion', $3, $4) returning id`,
              [tenant, valido, desde, motivo(desde)],
            );
            let permitida = true;
            try {
              await dueno.query(
                "update empresa set estado = $2, motivo_estado = $3 where id = $1",
                [rows[0]?.id, hacia, motivo(hacia)],
              );
            } catch (error) {
              expect(error).toMatchObject({
                code: "23514",
                constraint: "empresa_transicion_invalida",
              });
              permitida = false;
            }
            await dueno.query("rollback to savepoint s");
            expect(permitida, `${desde} → ${hacia}`).toBe(
              TRANSICIONES_DE_EMPRESA[desde].includes(hacia),
            );
          }
        }
      } finally {
        await dueno.query("rollback");
      }
    });
  });
});
