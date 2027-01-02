import { describe, expect, expectTypeOf, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { seOfrece } from "../../src/capacidades/integracion/ofrecer";
import {
  AREAS_DEL_MENU,
  FILAS_DEL_MENU,
  GRUPOS_DEL_MENU,
  armarElMenu,
  type ClaveDeFila,
  type FilaDeAccion,
  type FilaDelMenu,
  type FilaDePantalla,
} from "../../apps/web/ui/navegacion/menu";
import { problemasDelMenu } from "../../apps/web/ui/navegacion/problemas-del-menu";

const fila = (clave: FilaDePantalla["clave"]): FilaDePantalla => {
  const f = FILAS_DEL_MENU.find((x) => x.clave === clave);
  if (f === undefined || f.tipo !== "pantalla") throw new Error(clave);
  return f;
};
const comprobantes = fila("comprobantes");
const ventaRapida = fila("venta-rapida");
const productos = fila("productos");
const secciones = fila("secciones");
const fiscal = fila("configuracion-fiscal");
const medios = fila("medios-de-pago");
const cajasDeConfiguracion = fila("cajas");
const cuentasDeCobro = fila("cuentas-de-cobro");
const contacto = fila("contacto");
const salir = FILAS_DEL_MENU.find((x) => x.tipo === "accion") as FilaDeAccion;

const permisos = (
  acciones: readonly string[],
  activos: readonly string[] = [],
  enSoloLectura: readonly string[] = [],
) => ({ acciones, modulos: { activos, enSoloLectura } });

const claves = (areas: ReturnType<typeof armarElMenu>) =>
  areas.map((a) => [a.clave, a.grupos.map((g) => g.items.map((i) => i.clave))]);

/**
 * La configuración de caja en Cuenta (PR-CAJ-2, F-05): una fila por pantalla (Cajas, Medios de pago, Cuentas de cobro), cada una con SU acción y con el título que la pantalla ya usa. Previene: que las tres
 * cuelguen de la acción de «Medios de pago» (quien administra una cosa vería la otra) y que un operador, que no tiene ninguna de las tres acciones, vea alguna.
 */
describe("la configuración de caja en el menú de Cuenta", () => {
  const TRES = [cajasDeConfiguracion, medios, cuentasDeCobro];
  const visibles = (acciones: readonly string[]) =>
    claves(armarElMenu(TRES, permisos(acciones, ["caja"]), null)).flatMap(([, grupos]) =>
      (grupos as string[][]).flat(),
    );

  it("cada fila pide su propia acción y lleva el título de su pantalla", () => {
    expect(TRES.map((f) => [f.clave, f.accion, f.href, f.etiqueta])).toEqual([
      ["cajas", "cajas.editar", "/caja/cajas", "caja.cajas.titulo"],
      ["medios-de-pago", "medios_de_pago.editar", "/caja/medios-de-pago", "caja.medios.titulo"],
      [
        "cuentas-de-cobro",
        "cuentas_de_cobro.crear",
        "/caja/cuentas-de-cobro",
        "caja.cuentas.titulo",
      ],
    ]);
  });

  it("con una sola acción aparece solo su fila", () => {
    expect(visibles(["cajas.editar"])).toEqual(["cajas"]);
    expect(visibles(["medios_de_pago.editar"])).toEqual(["medios-de-pago"]);
    expect(visibles(["cuentas_de_cobro.crear"])).toEqual(["cuentas-de-cobro"]);
  });

  it("con las tres acciones aparecen las tres, en el orden de las pestañas", () => {
    expect(visibles(["cuentas_de_cobro.crear", "cajas.editar", "medios_de_pago.editar"])).toEqual([
      "cajas",
      "medios-de-pago",
      "cuentas-de-cobro",
    ]);
  });

  it("un operador (ver la caja y operarla, sin las acciones de configuración) no ve ninguna; sin el módulo, tampoco nadie", () => {
    expect(
      visibles(["cajas.ver", "sesiones_caja.abrir", "movimientos_caja.registrar_manual"]),
    ).toEqual([]);
    expect(
      armarElMenu(
        TRES,
        permisos(["cajas.editar", "medios_de_pago.editar", "cuentas_de_cobro.crear"]),
        null,
      ),
    ).toEqual([]);
  });
});

describe("armarElMenu: todo nace cerrado", () => {
  it("sin permisos leídos no se muestra nada, ni siquiera las acciones", () => {
    expect(armarElMenu(FILAS_DEL_MENU, null, null)).toEqual([]);
  });

  it("una pantalla aparece solo con su módulo disponible y activo, y con su acción", () => {
    const a = permisos(["comprobantes.ver"], ["facturacion"]);
    expect(claves(armarElMenu([comprobantes], a, null))).toEqual([["ventas", [["comprobantes"]]]]);
    // sin la acción
    expect(armarElMenu([comprobantes], permisos([], ["facturacion"]), null)).toEqual([]);
    // sin el módulo, ni activo ni en solo lectura
    expect(armarElMenu([comprobantes], permisos(["comprobantes.ver"]), null)).toEqual([]);
    // con otra acción que no es la suya
    expect(
      armarElMenu([comprobantes], permisos(["comprobantes.emitir_manual"], ["facturacion"]), null),
    ).toEqual([]);
  });

  it("SUPUESTO (DEC-0059): con el módulo en solo lectura también aparece", () => {
    const a = permisos(["comprobantes.ver"], [], ["facturacion"]);
    expect(claves(armarElMenu([comprobantes], a, null))).toEqual([["ventas", [["comprobantes"]]]]);
  });

  it("catálogo y caja son disponibles (DEC-0463): aparecen solo con el módulo activo y la acción; sin cualquiera de las dos, nada", () => {
    const a = permisos(["productos.ver", "medios_de_pago.editar"], ["catalogo", "caja"]);
    const conTodo = claves(armarElMenu([productos, medios], a, null)).flatMap(([, grupos]) =>
      (grupos as string[][]).flat(),
    );
    expect(conTodo.sort()).toEqual(["medios-de-pago", "productos"]);
    const sinModulos = permisos(["productos.ver", "medios_de_pago.editar"]);
    expect(armarElMenu([productos, medios], sinModulos, null)).toEqual([]);
    const sinAcciones = permisos([], ["catalogo", "caja"]);
    expect(armarElMenu([productos, medios], sinAcciones, null)).toEqual([]);
  });

  it("las acciones («Cerrar sesión») aparecen siempre que se leyeron los permisos, sin ruta", () => {
    const areas = armarElMenu([salir], permisos([]), null);
    expect(areas).toHaveLength(1);
    expect(areas[0]?.grupos[0]?.items).toEqual([
      { tipo: "accion", clave: "cerrar-sesion", etiqueta: "cuenta.cerrar_sesion", href: null },
    ]);
  });

  it("agrupa por área y grupo, conserva el orden de las áreas y de las filas y no muestra lo vacío", () => {
    const todo = permisos(
      ["comprobantes.ver", "datos_fiscales.editar", "sucursales.editar"],
      ["facturacion", "administracion"],
    );
    const areas = armarElMenu([contacto, salir, fiscal, comprobantes], todo, null);
    expect(claves(areas)).toEqual([
      ["ventas", [["comprobantes"]]],
      ["cuenta", [["configuracion-fiscal"], ["contacto"], ["cerrar-sesion"]]],
    ]);
    // el orden de los grupos es el declarado, no el de las filas
    expect(areas[1]?.grupos.map((g) => g.clave)).toEqual(["empresa", "sucursal", "salir"]);
    expect(areas[0]).toMatchObject({
      etiqueta: "navegacion.area.ventas",
      icono: "comprobantes",
      fija: false,
    });
    expect(areas[1]).toMatchObject({ etiqueta: "navegacion.cuenta", fija: true });
    expect(areas[0]?.grupos[0]).toMatchObject({ clave: "comprobantes", etiqueta: null });
    expect(areas[1]?.grupos[0]).toMatchObject({ etiqueta: "navegacion.empresa" });
    expect(areas[0]?.grupos[0]?.items[0]).toEqual({
      tipo: "pantalla",
      clave: "comprobantes",
      etiqueta: "fiscal.pantalla.listado_titulo",
      href: comprobantes.href,
    });
  });

  it("un área solo aparece si le queda un grupo, y cada fila se decide por separado", () => {
    const a = permisos(["datos_fiscales.editar"], ["administracion"]);
    expect(claves(armarElMenu([comprobantes, fiscal, contacto], a, null))).toEqual([
      ["cuenta", [["configuracion-fiscal"]]],
    ]);
  });
});

describe("«Secciones»: la fila del grupo «Carta» de Catálogo (A8)", () => {
  it("exige el mismo módulo y la misma acción que «Productos» (las de su consulta, `productos.ver`)", () => {
    expect([secciones.modulo, secciones.accion, secciones.area]).toEqual([
      productos.modulo,
      productos.accion,
      productos.area,
    ]);
  });

  it("con el módulo disponible (simulado: hoy `catalogo` está en desarrollo y no se ve) el área Catálogo trae dos grupos: «Productos» sin encabezado y «Carta» con el suyo", () => {
    // El módulo `catalogo` sigue «en desarrollo» y no se ve; para mirar el armado se usa un módulo disponible con la acción de su consulta.
    const disponibles = [productos, secciones].map((f) => ({
      ...f,
      modulo: comprobantes.modulo,
      accion: comprobantes.accion,
    }));
    const areas = armarElMenu(
      disponibles,
      permisos(["comprobantes.ver"], ["facturacion", "vidriera"]),
      null,
    );
    expect(areas.map((a) => a.clave)).toEqual(["catalogo"]);
    expect(areas[0]?.grupos.map((g) => [g.clave, g.etiqueta, g.items.map((i) => i.clave)])).toEqual(
      [
        ["productos", null, ["productos"]],
        ["carta", "navegacion.grupo.carta", ["secciones"]],
      ],
    );
  });

  it("un módulo «en desarrollo» no aparece aunque llegue la acción y figure activo (se prueba con una copia del catálogo donde `produccion` lo está, como lo fue hasta PRO-A)", () => {
    // Ningún módulo real está en desarrollo: se prueba la regla con el mismo cálculo del menú (`seOfrece`) sobre una copia del catálogo.
    const catalogo = {
      ...CATALOGO_DE_MODULOS,
      produccion: { ...CATALOGO_DE_MODULOS.produccion, estado: "en_desarrollo" },
    };
    const pedido = { modulo: "produccion", accion: "productos.ver", perilla: null };
    expect(seOfrece(catalogo, permisos(["productos.ver"], ["produccion"]), pedido)).toBe(false);
    expect(seOfrece(catalogo, permisos(["productos.ver"], [], ["produccion"]), pedido)).toBe(false);
    // El mismo pedido con el módulo disponible sí se ve: lo que lo oculta es el estado, no la forma del pedido.
    expect(seOfrece(CATALOGO_DE_MODULOS, permisos(["productos.ver"], ["produccion"]), pedido)).toBe(
      true,
    );
  });

  it("con `catalogo` disponible (DEC-0463) se ve con la acción y el módulo activo; sin cualquiera de las dos, no", () => {
    const conTodo = armarElMenu([secciones], permisos(["productos.ver"], ["catalogo"]), null);
    expect(claves(conTodo)).toEqual([["catalogo", [["secciones"]]]]);
    expect(armarElMenu([secciones], permisos([], ["catalogo"]), null)).toEqual([]);
    expect(armarElMenu([secciones], permisos(["productos.ver"]), null)).toEqual([]);
  });
});

describe("la tabla real: lo declarado por pantalla", () => {
  it("cada fila lleva su área, grupo, módulo, acción, ruta y rótulo aprobados", () => {
    expect(
      FILAS_DEL_MENU.map((f) =>
        f.tipo === "pantalla"
          ? [f.clave, f.area, f.grupo, f.modulo, f.accion, f.href, f.etiqueta]
          : [f.clave, f.area, f.grupo, f.etiqueta],
      ),
    ).toEqual([
      [
        "venta-rapida",
        "ventas",
        "mostrador",
        "ventas",
        "ventas.ver",
        "/ventas/venta-rapida",
        "ventas.venta.menu",
      ],
      [
        "tickets-del-dia",
        "ventas",
        "mostrador",
        "ventas",
        "ventas.ver",
        "/ventas/tickets-del-dia",
        "ventas.tickets.menu",
      ],
      [
        "anulaciones",
        "ventas",
        "mostrador",
        "ventas",
        "informe_de_anulaciones.ver",
        "/ventas/anulaciones",
        "cierre.control.anulaciones",
      ],
      [
        "cortesias-de-ventas",
        "ventas",
        "mostrador",
        "ventas",
        "informe_de_cortesias.ver",
        "/ventas/cortesias",
        "cierre.control.cortesias",
      ],
      [
        "servicios",
        "ventas",
        "mostrador",
        "ventas",
        "servicio.ver",
        "/ventas/servicios",
        "ventas.servicio.titulo",
      ],
      [
        "comprobantes",
        "ventas",
        "comprobantes",
        "facturacion",
        "comprobantes.ver",
        "/facturacion/comprobantes",
        "fiscal.pantalla.listado_titulo",
      ],
      [
        "comprobantes-de-venta-cargados",
        "ventas",
        "comprobantes",
        "venta_sin_emision",
        "ventas_cargadas.ver",
        "/ventas-cargadas",
        "roles.modulo.venta_sin_emision",
      ],
      ["caja", "ventas", "caja", "caja", "cajas.ver", "/caja", "caja.pantalla.titulo"],
      [
        "salida-de-dinero",
        "ventas",
        "caja",
        "caja",
        "salidas_de_dinero.registrar",
        "/caja/salida-de-dinero",
        "caja.salida.titulo",
      ],
      [
        "ingreso-de-dinero",
        "ventas",
        "caja",
        "caja",
        "ingresos_de_dinero.registrar",
        "/caja/ingreso-de-dinero",
        "caja.ingreso.titulo",
      ],
      [
        "caja-fuerte",
        "ventas",
        "caja",
        "caja",
        "caja_fuerte.ver",
        "/caja/caja-fuerte",
        "caja.fuerte.titulo",
      ],
      [
        "cierre-del-dia",
        "ventas",
        "caja",
        "cierre",
        "jornadas.ver",
        "/caja/cierre-del-dia",
        "cierre.titulo",
      ],
      [
        "para-revisar",
        "ventas",
        "caja",
        "administracion",
        "para_revisar.ver",
        "/para-revisar",
        "para_revisar.titulo",
      ],
      [
        "cuenta-corriente",
        "ventas",
        "caja",
        "cuenta_corriente",
        "cuenta_corriente.ver",
        "/caja/cuenta-corriente",
        "cuenta_corriente.menu.entrada",
      ],
      [
        "cobrar-deuda",
        "ventas",
        "caja",
        "cuenta_corriente",
        "cuenta_corriente.cobrar_a_cuenta",
        "/caja/cobrar-deuda",
        "cuenta_corriente.cobrar_deuda.titulo",
      ],
      ["salon", "ventas", "salon", "salon", "mesas.ver", "/salon", "salon.texto.grupo_salon"],
      [
        "cerradas-sin-consumo",
        "ventas",
        "salon",
        "salon",
        "salon.cerrar_sin_consumo",
        "/salon/cerradas-sin-consumo",
        "salon.texto.mesa_cerrar_sin_consumo",
      ],
      ["mesas", "ventas", "salon", "salon", "mesas.ver", "/salon/mesas", "salon.texto.admin_mesas"],
      [
        "impresoras",
        "ventas",
        "salon",
        "comandas",
        "impresoras.ver",
        "/salon/impresoras",
        "comandas.texto.imprimir_impresoras",
      ],
      [
        "comandas",
        "ventas",
        "salon",
        "comandas",
        "comandas.ver",
        "/salon/comandas",
        "comandas.texto.cocina_comandas",
      ],
      [
        "calendario",
        "ventas",
        "reservas",
        "reservas",
        "habitaciones.ver",
        "/reservas/calendario",
        "reservas.calendario.titulo",
      ],
      [
        "cargar-reserva",
        "ventas",
        "reservas",
        "reservas",
        "estadias.crear",
        "/reservas/cargar-reserva",
        "reservas.cargar_reserva.titulo",
      ],
      [
        "habitaciones",
        "ventas",
        "reservas",
        "reservas",
        "habitaciones.ver",
        "/reservas/habitaciones",
        "reservas.habitaciones.titulo",
      ],
      [
        "tipos-de-habitacion",
        "ventas",
        "reservas",
        "reservas",
        "tipos_de_habitacion.ver",
        "/reservas/tipos-de-habitacion",
        "reservas.tipos.titulo",
      ],
      [
        "bloqueos",
        "ventas",
        "reservas",
        "reservas",
        "bloqueos.ver",
        "/reservas/bloqueos",
        "reservas.bloqueos.titulo",
      ],
      [
        "armados",
        "ventas",
        "reservas",
        "reservas",
        "armados.ver",
        "/reservas/armados",
        "reservas.armados.titulo",
      ],
      [
        "camas",
        "ventas",
        "reservas",
        "reservas",
        "camas.ver",
        "/reservas/camas",
        "reservas.camas.titulo",
      ],
      [
        "tarifas",
        "ventas",
        "reservas",
        "reservas",
        "tarifas.ver",
        "/reservas/tarifas",
        "reservas.tarifas.titulo",
      ],
      [
        "sin-precio",
        "ventas",
        "reservas",
        "reservas",
        "estadias.pactar_precio",
        "/reservas/sin-precio",
        "catalogo.precio.sin_precio",
      ],
      [
        "cuentas-abiertas",
        "ventas",
        "reservas",
        "reservas",
        "folios.ver",
        "/reservas/cuentas-abiertas",
        "reservas.cuentas_abiertas.titulo",
      ],
      [
        "cortesias",
        "ventas",
        "reservas",
        "reservas",
        "estadias.dar_cortesia",
        "/reservas/cortesias",
        "cierre.control.cortesias",
      ],
      [
        "politica-de-cancelacion",
        "ventas",
        "reservas",
        "reservas",
        "estadias.configurar_cancelacion",
        "/reservas/politica-de-cancelacion",
        "reservas.politica.titulo",
      ],
      [
        "agencias",
        "ventas",
        "reservas",
        "agencias",
        "agencias.ver",
        "/agencias",
        "agencias.titulo",
      ],
      [
        "liquidaciones-de-agencias",
        "ventas",
        "reservas",
        "agencias",
        "agencias.ver",
        "/agencias/liquidaciones",
        "agencias.liquidaciones.titulo",
      ],
      [
        "clientes",
        "ventas",
        "clientes",
        "clientes",
        "partes.ver",
        "/clientes?rol=cliente",
        "clientes.lista.clientes",
      ],
      [
        "presupuestos",
        "ventas",
        "presupuestos",
        "presupuestos",
        "presupuestos.ver",
        "/presupuestos",
        "presupuestos.menu.titulo",
      ],
      [
        "productos",
        "catalogo",
        "productos",
        "catalogo",
        "productos.ver",
        "/catalogo/productos",
        "catalogo.lista.titulo",
      ],
      [
        "clasificacion",
        "catalogo",
        "productos",
        "catalogo",
        "productos.editar",
        "/catalogo/clasificacion",
        "catalogo.clasificacion.titulo",
      ],
      [
        "promociones",
        "catalogo",
        "productos",
        "catalogo",
        "productos.ver",
        "/catalogo/promociones",
        "catalogo.promocion.menu",
      ],
      [
        "secciones",
        "catalogo",
        "carta",
        "catalogo",
        "productos.ver",
        "/catalogo/secciones",
        "catalogo.seccion.titulo",
      ],
      [
        "familias",
        "catalogo",
        "carta",
        "catalogo",
        "productos.ver",
        "/catalogo/familias",
        "catalogo.familia.titulo",
      ],
      [
        "carta-en-linea",
        "catalogo",
        "carta",
        "vidriera",
        "vidrieras.ver",
        "/catalogo/carta-en-linea",
        "catalogo.carta.titulo",
      ],
      [
        "portal",
        "catalogo",
        "carta",
        "vidriera",
        "vidrieras.ver",
        "/catalogo/portal",
        "portal.titulo",
      ],
      [
        "stock",
        "catalogo",
        "stock",
        "stock",
        "stock.ver",
        "/stock/existencias",
        "stock.pantalla.stock",
      ],
      [
        "produccion",
        "catalogo",
        "produccion",
        "produccion",
        "transformaciones.ver",
        "/catalogo/produccion",
        "produccion.pantalla.produccion",
      ],
      [
        "recetas",
        "catalogo",
        "produccion",
        "stock",
        "stock.ver",
        "/catalogo/recetas",
        "receta.pantalla.recetas",
      ],
      [
        "compras",
        "compras",
        "compras",
        "compras",
        "recepciones.ver",
        "/compras",
        "compras.compra.compras",
      ],
      [
        "proveedores",
        "compras",
        "compras",
        "clientes",
        "partes.ver",
        "/clientes?rol=proveedor",
        "clientes.lista.proveedores",
      ],
      [
        "recepciones",
        "compras",
        "compras",
        "compras",
        "recepciones.ver",
        "/compras/recepciones",
        "compras.recepcion.titulo_lista",
      ],
      [
        "ordenes-de-compra",
        "compras",
        "compras",
        "compras",
        "ordenes_de_compra.ver",
        "/compras/ordenes",
        "compras.orden.ordenes_de_compra",
      ],
      [
        "diferencias-de-compra",
        "compras",
        "compras",
        "compras",
        "diferencias_de_compra.ver",
        "/compras/diferencias",
        "roles.accion.diferencias_de_compra.ver",
      ],
      [
        "facturas",
        "compras",
        "compras",
        "compras",
        "comprobantes_de_proveedor.ver",
        "/compras/facturas",
        "compras.factura.titulo_lista",
      ],
      [
        "devoluciones-al-proveedor",
        "compras",
        "compras",
        "compras",
        "devoluciones_a_proveedor.ver",
        "/compras/devoluciones",
        "compras.devolucion_proveedor.titulo_lista",
      ],
      [
        "notas-de-credito",
        "compras",
        "compras",
        "compras",
        "notas_de_credito_de_proveedor.ver",
        "/compras/notas",
        "compras.factura.notas_de_credito",
      ],
      [
        "gastos",
        "compras",
        "compras",
        "compras",
        "gastos.ver",
        "/compras/gastos",
        "compras.gasto.titulo_lista",
      ],
      [
        "proveedores-con-saldo",
        "compras",
        "compras",
        "compras",
        "comprobantes_de_proveedor.pagar",
        "/compras/proveedores-con-saldo",
        "compras.cuenta.proveedores_con_saldo",
      ],
      [
        "retenciones-incompletas",
        "compras",
        "compras",
        "compras",
        "comprobantes_de_proveedor.pagar",
        "/compras/retenciones-incompletas",
        "compras.cuenta.retenciones_incompletas",
      ],
      [
        "rubros-de-gasto",
        "compras",
        "compras",
        "compras",
        "rubros_de_gasto.administrar",
        "/compras/rubros-de-gasto",
        "compras.rubro.titulo",
      ],
      [
        "nivel-de-compras",
        "compras",
        "compras",
        "compras",
        "compras.configurar",
        "/compras/nivel",
        "compras.nivel.titulo",
      ],
      [
        "pedidos-de-pago",
        "compras",
        "compras",
        "compras",
        "pedidos_de_pago.ver",
        "/compras/pedidos-de-pago",
        "roles.accion.pedidos_de_pago.ver",
      ],
      [
        "respuestas-de-pedidos",
        "compras",
        "compras",
        "compras",
        "pedidos_de_pago.ver",
        "/compras/pedidos-de-pago/respuestas",
        "compras.pedidos_de_pago.respuestas_titulo",
      ],
      [
        "destinatario-de-pedidos",
        "compras",
        "compras",
        "compras",
        "pedidos_de_pago.configurar",
        "/compras/pedidos-de-pago/destinatario",
        "roles.accion.pedidos_de_pago.configurar",
      ],
      [
        "libro-iva-compras",
        "compras",
        "compras",
        "compras",
        "compras.exportar",
        "/compras/libro-iva",
        "compras.libro_iva.titulo",
      ],
      [
        "gasto-por-rubro",
        "compras",
        "compras",
        "compras",
        "gastos.ver",
        "/compras/gasto-por-rubro",
        "compras.gasto_por_rubro.titulo",
      ],
      [
        "configuracion-fiscal",
        "cuenta",
        "empresa",
        "administracion",
        "datos_fiscales.editar",
        "/configuracion-fiscal",
        "fiscal.pantalla.config_titulo",
      ],
      [
        "configuracion",
        "cuenta",
        "empresa",
        "reservas",
        "reservas.configurar_cobro_de_senas",
        "/configuracion",
        "configuracion.titulo",
      ],
      ["cajas", "cuenta", "empresa", "caja", "cajas.editar", "/caja/cajas", "caja.cajas.titulo"],
      [
        "medios-de-pago",
        "cuenta",
        "empresa",
        "caja",
        "medios_de_pago.editar",
        "/caja/medios-de-pago",
        "caja.medios.titulo",
      ],
      [
        "cuentas-de-cobro",
        "cuenta",
        "empresa",
        "caja",
        "cuentas_de_cobro.crear",
        "/caja/cuentas-de-cobro",
        "caja.cuentas.titulo",
      ],
      [
        "usuarios",
        "cuenta",
        "empresa",
        "administracion",
        "usuarios.ver",
        "/cuenta/usuarios",
        "usuarios.lista.titulo",
      ],
      [
        "roles",
        "cuenta",
        "empresa",
        "administracion",
        "roles.ver",
        "/cuenta/roles",
        "roles.lista.titulo",
      ],
      [
        "sucursales",
        "cuenta",
        "empresa",
        "administracion",
        "sucursales.ver",
        "/cuenta/sucursales",
        "usuarios.campo.sucursales",
      ],
      [
        "contacto",
        "cuenta",
        "sucursal",
        "administracion",
        "sucursales.editar",
        "/cuenta/contacto-de-la-sucursal",
        "sucursal.contacto_titulo",
      ],
      ["cerrar-sesion", "cuenta", "salir", "cuenta.cerrar_sesion"],
    ]);
  });
});

describe("armarElMenu: la columna de departamento (reservada)", () => {
  const ventasDe = (departamento: string | null): FilaDePantalla => ({
    ...comprobantes,
    departamento,
  });
  const a = permisos(["comprobantes.ver"], ["facturacion"]);
  const hay = (f: FilaDelMenu, elegido: string | null) => armarElMenu([f], a, elegido).length > 0;

  it("una fila sin departamento vale para todos, haya o no uno elegido", () => {
    expect(hay(ventasDe(null), null)).toBe(true);
    expect(hay(ventasDe(null), "d1")).toBe(true);
  });
  it("una fila con departamento se muestra solo si es el elegido; sin elegir no se asume «todos»", () => {
    expect(hay(ventasDe("d1"), "d1")).toBe(true);
    expect(hay(ventasDe("d1"), "d2")).toBe(false);
    expect(hay(ventasDe("d1"), null)).toBe(false);
  });
});

describe("problemasDelMenu: lo que la tabla real cumple y cada violación que se detecta", () => {
  const areas = AREAS_DEL_MENU;
  const grupos = GRUPOS_DEL_MENU;
  const tope = 3;
  const problemas = (
    filas: readonly FilaDelMenu[],
    a: readonly Readonly<{ clave: string; fija: boolean }>[] = areas,
    g: readonly Readonly<{ clave: string }>[] = grupos,
    t = tope,
  ) => problemasDelMenu(filas, a, g, t);

  it("la tabla real no tiene problemas", () => {
    expect(problemas(FILAS_DEL_MENU)).toEqual([]);
  });
  it("una fila con una función de otro módulo (violación inyectada)", () => {
    expect(problemas([{ ...productos, perilla: "salon" }])).toEqual([
      "productos: la función salon no es del módulo catalogo",
    ]);
  });
  it("sin filas es válida (reserva)", () => {
    expect(problemas([])).toEqual([]);
  });
  it("pasarse del tope de áreas en la barra", () => {
    const de = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ clave: `a${String(i)}`, fija: false }));
    expect(problemas([], de(3))).toEqual([]);
    expect(problemas([], de(4))).toEqual(["hay 4 áreas en la barra y el tope es 3"]);
    // el área fija no cuenta
    expect(problemas([], [...de(3), { clave: "z", fija: true }])).toEqual([]);
  });
  it("más de un área fija", () => {
    expect(
      problemas(
        [],
        [
          { clave: "a", fija: true },
          { clave: "b", fija: true },
        ],
      ),
    ).toEqual(["hay más de un área fija"]);
  });
  it("áreas, grupos y filas repetidos", () => {
    expect(
      problemas(
        [],
        [
          { clave: "a", fija: false },
          { clave: "a", fija: false },
        ],
      ),
    ).toEqual(["área repetido: a", "área repetido: a"]);
    expect(problemas([], areas, [{ clave: "g" }, { clave: "g" }])).toEqual([
      "grupo repetido: g",
      "grupo repetido: g",
    ]);
    expect(problemas([comprobantes, { ...comprobantes, href: "/otra" }])).toEqual([
      "fila repetido: comprobantes",
      "fila repetido: comprobantes",
    ]);
  });
  it("una fila con un área o un grupo sin declarar", () => {
    const sin = { ...comprobantes, area: "nada" } as unknown as FilaDelMenu;
    expect(problemas([sin])).toEqual(["comprobantes: el área nada no está declarada"]);
    const sinGrupo = { ...comprobantes, grupo: "nada" } as unknown as FilaDelMenu;
    expect(problemas([sinGrupo])).toEqual(["comprobantes: el grupo nada no está declarado"]);
  });
  it("solo Ventas puede llevar departamento", () => {
    expect(problemas([{ ...comprobantes, departamento: "d1" }])).toEqual([]);
    expect(problemas([{ ...fiscal, departamento: "d1" }])).toEqual([
      "configuracion-fiscal: solo Ventas puede llevar departamento",
    ]);
  });
  it("una acción que no es del módulo declarado, o un módulo inexistente", () => {
    expect(problemas([{ ...comprobantes, accion: "productos.ver" }])).toEqual([
      "comprobantes: la acción productos.ver no es del módulo facturacion",
    ]);
    const roto = { ...comprobantes, modulo: "constructor" } as unknown as FilaDelMenu;
    expect(problemas([roto])).toEqual([
      "comprobantes: la acción comprobantes.ver no es del módulo constructor",
    ]);
  });
  it("una ruta que no empieza con / o repetida", () => {
    expect(problemas([{ ...comprobantes, href: "x" }])).toEqual([
      "comprobantes: la ruta tiene que empezar con /",
    ]);
    expect(problemas([comprobantes, { ...productos, href: comprobantes.href }])).toEqual([
      "productos: la ruta /facturacion/comprobantes está repetida",
    ]);
  });
});

describe("«Venta rápida»: la fila del grupo «Mostrador» del área Ventas (dueño, 13/11/2026)", () => {
  it("con `ventas.ver` y el módulo `ventas` activo, el área Ventas trae el grupo «Mostrador» con «Venta rápida»", () => {
    const areas = armarElMenu([ventaRapida], permisos(["ventas.ver"], ["ventas"]), null);
    expect(areas.map((a) => a.clave)).toEqual(["ventas"]);
    expect(areas[0]?.grupos.map((g) => [g.clave, g.etiqueta, g.items.map((i) => i.clave)])).toEqual(
      [["mostrador", "navegacion.grupo.mostrador", ["venta-rapida"]]],
    );
    expect(areas[0]?.grupos[0]?.items[0]).toMatchObject({ etiqueta: "ventas.venta.menu" });
  });

  it("sin el permiso o sin el módulo activo la entrada no aparece", () => {
    expect(armarElMenu([ventaRapida], permisos([], ["ventas"]), null)).toEqual([]);
    expect(armarElMenu([ventaRapida], permisos(["ventas.ver"]), null)).toEqual([]);
  });
});

describe("«Salón» (SAL-A): la fila del mapa nace cerrada", () => {
  const salon = fila("salon");
  const conFunciones = (
    acciones: readonly string[],
    modulos: readonly string[],
    funciones?: readonly string[],
  ) => ({
    ...permisos(acciones, modulos),
    ...(funciones === undefined ? {} : { funcionesEncendidas: funciones }),
  });

  it("apunta al mapa, con la acción de lectura de mesas y la perilla `salon`", () => {
    expect(salon).toMatchObject({
      href: "/salon",
      modulo: "salon",
      accion: "mesas.ver",
      perilla: "salon",
      etiqueta: "salon.texto.grupo_salon",
    });
  });
  it("con el módulo, `mesas.ver` y la perilla encendida aparece", () => {
    expect(
      claves(armarElMenu([salon], conFunciones(["mesas.ver"], ["salon"], ["salon"]), null)),
    ).toEqual([["ventas", [["salon"]]]]);
  });
  it("sin `mesas.ver`, con la perilla apagada, sin leer las funciones o con el módulo apagado no aparece", () => {
    expect(armarElMenu([salon], conFunciones([], ["salon"], ["salon"]), null)).toEqual([]);
    expect(armarElMenu([salon], conFunciones(["mesas.ver"], ["salon"], []), null)).toEqual([]);
    expect(armarElMenu([salon], conFunciones(["mesas.ver"], ["salon"]), null)).toEqual([]);
    expect(armarElMenu([salon], conFunciones(["mesas.ver"], [], ["salon"]), null)).toEqual([]);
  });
});

describe("«Mesas»: la fila declara la función de pago `salon` (X-1b)", () => {
  const mesas = fila("mesas");
  const conFunciones = (funciones?: readonly string[]) => ({
    ...permisos(["mesas.ver"], ["salon"]),
    ...(funciones === undefined ? {} : { funcionesEncendidas: funciones }),
  });

  it("lleva la función `salon` y es del mismo módulo", () => {
    expect(mesas.perilla).toBe("salon");
    expect(
      FILAS_DEL_MENU.filter((f) => f.tipo === "pantalla" && f.perilla === "salon").map(
        (f) => f.clave,
      ),
    ).toEqual(["salon", "cerradas-sin-consumo", "mesas"]);
  });
  it("con el módulo, la acción y la función encendida aparece", () => {
    expect(claves(armarElMenu([mesas], conFunciones(["salon"]), null))).toEqual([
      ["ventas", [["mesas"]]],
    ]);
  });
  it("con la función apagada no aparece", () => {
    expect(armarElMenu([mesas], conFunciones([]), null)).toEqual([]);
  });
  it("con las funciones sin leer (sin definir) no aparece", () => {
    expect(armarElMenu([mesas], conFunciones(), null)).toEqual([]);
  });
  it("una fila sin función no depende de las funciones leídas", () => {
    expect(claves(armarElMenu([ventaRapida], permisos(["ventas.ver"], ["ventas"]), null))).toEqual([
      ["ventas", [["venta-rapida"]]],
    ]);
  });
});

describe("las claves de las filas salen de la tabla (E-5)", () => {
  // Copiadas de `main` ANTES del cambio: una fila perdida, renombrada o reordenada rompe esta lista.
  const CLAVES_DE_HOY = [
    "venta-rapida",
    "tickets-del-dia",
    "anulaciones",
    "cortesias-de-ventas",
    "servicios",
    "comprobantes",
    "comprobantes-de-venta-cargados",
    "caja",
    "salida-de-dinero",
    "ingreso-de-dinero",
    "caja-fuerte",
    "cierre-del-dia",
    "para-revisar",
    "cuenta-corriente",
    "cobrar-deuda",
    "salon",
    "cerradas-sin-consumo",
    "mesas",
    "impresoras",
    "comandas",
    "calendario",
    "cargar-reserva",
    "habitaciones",
    "tipos-de-habitacion",
    "bloqueos",
    "armados",
    "camas",
    "tarifas",
    "sin-precio",
    "cuentas-abiertas",
    "cortesias",
    "politica-de-cancelacion",
    "agencias",
    "liquidaciones-de-agencias",
    "clientes",
    "presupuestos",
    "productos",
    "clasificacion",
    "promociones",
    "secciones",
    "familias",
    "carta-en-linea",
    "portal",
    "stock",
    "produccion",
    "recetas",
    "compras",
    "proveedores",
    "recepciones",
    "ordenes-de-compra",
    "diferencias-de-compra",
    "facturas",
    "devoluciones-al-proveedor",
    "notas-de-credito",
    "gastos",
    "proveedores-con-saldo",
    "retenciones-incompletas",
    "rubros-de-gasto",
    "nivel-de-compras",
    "pedidos-de-pago",
    "respuestas-de-pedidos",
    "destinatario-de-pedidos",
    "libro-iva-compras",
    "gasto-por-rubro",
    "configuracion-fiscal",
    "configuracion",
    "cajas",
    "medios-de-pago",
    "cuentas-de-cobro",
    "usuarios",
    "roles",
    "sucursales",
    "contacto",
    "cerrar-sesion",
  ];
  const MENU_DE_HOY = [
    [
      "ventas",
      [
        [
          "mostrador",
          [
            ["pantalla", "venta-rapida", "/ventas/venta-rapida", "ventas.venta.menu"],
            ["pantalla", "tickets-del-dia", "/ventas/tickets-del-dia", "ventas.tickets.menu"],
            ["pantalla", "anulaciones", "/ventas/anulaciones", "cierre.control.anulaciones"],
            ["pantalla", "cortesias-de-ventas", "/ventas/cortesias", "cierre.control.cortesias"],
            ["pantalla", "servicios", "/ventas/servicios", "ventas.servicio.titulo"],
          ],
        ],
        [
          "comprobantes",
          [
            [
              "pantalla",
              "comprobantes",
              "/facturacion/comprobantes",
              "fiscal.pantalla.listado_titulo",
            ],
            [
              "pantalla",
              "comprobantes-de-venta-cargados",
              "/ventas-cargadas",
              "roles.modulo.venta_sin_emision",
            ],
          ],
        ],
        [
          "caja",
          [
            ["pantalla", "caja", "/caja", "caja.pantalla.titulo"],
            ["pantalla", "salida-de-dinero", "/caja/salida-de-dinero", "caja.salida.titulo"],
            ["pantalla", "ingreso-de-dinero", "/caja/ingreso-de-dinero", "caja.ingreso.titulo"],
            ["pantalla", "caja-fuerte", "/caja/caja-fuerte", "caja.fuerte.titulo"],
            ["pantalla", "cierre-del-dia", "/caja/cierre-del-dia", "cierre.titulo"],
            ["pantalla", "para-revisar", "/para-revisar", "para_revisar.titulo"],
            [
              "pantalla",
              "cuenta-corriente",
              "/caja/cuenta-corriente",
              "cuenta_corriente.menu.entrada",
            ],
            [
              "pantalla",
              "cobrar-deuda",
              "/caja/cobrar-deuda",
              "cuenta_corriente.cobrar_deuda.titulo",
            ],
          ],
        ],
        [
          "salon",
          [
            ["pantalla", "salon", "/salon", "salon.texto.grupo_salon"],
            [
              "pantalla",
              "cerradas-sin-consumo",
              "/salon/cerradas-sin-consumo",
              "salon.texto.mesa_cerrar_sin_consumo",
            ],
            ["pantalla", "mesas", "/salon/mesas", "salon.texto.admin_mesas"],
            ["pantalla", "impresoras", "/salon/impresoras", "comandas.texto.imprimir_impresoras"],
            ["pantalla", "comandas", "/salon/comandas", "comandas.texto.cocina_comandas"],
          ],
        ],
        [
          "reservas",
          [
            ["pantalla", "calendario", "/reservas/calendario", "reservas.calendario.titulo"],
            [
              "pantalla",
              "cargar-reserva",
              "/reservas/cargar-reserva",
              "reservas.cargar_reserva.titulo",
            ],
            ["pantalla", "habitaciones", "/reservas/habitaciones", "reservas.habitaciones.titulo"],
            [
              "pantalla",
              "tipos-de-habitacion",
              "/reservas/tipos-de-habitacion",
              "reservas.tipos.titulo",
            ],
            ["pantalla", "bloqueos", "/reservas/bloqueos", "reservas.bloqueos.titulo"],
            ["pantalla", "armados", "/reservas/armados", "reservas.armados.titulo"],
            ["pantalla", "camas", "/reservas/camas", "reservas.camas.titulo"],
            ["pantalla", "tarifas", "/reservas/tarifas", "reservas.tarifas.titulo"],
            ["pantalla", "sin-precio", "/reservas/sin-precio", "catalogo.precio.sin_precio"],
            [
              "pantalla",
              "cuentas-abiertas",
              "/reservas/cuentas-abiertas",
              "reservas.cuentas_abiertas.titulo",
            ],
            ["pantalla", "cortesias", "/reservas/cortesias", "cierre.control.cortesias"],
            [
              "pantalla",
              "politica-de-cancelacion",
              "/reservas/politica-de-cancelacion",
              "reservas.politica.titulo",
            ],
          ],
        ],
        [
          "clientes",
          [["pantalla", "clientes", "/clientes?rol=cliente", "clientes.lista.clientes"]],
        ],
      ],
    ],
    [
      "catalogo",
      [
        [
          "productos",
          [
            ["pantalla", "productos", "/catalogo/productos", "catalogo.lista.titulo"],
            [
              "pantalla",
              "clasificacion",
              "/catalogo/clasificacion",
              "catalogo.clasificacion.titulo",
            ],
          ],
        ],
        [
          "carta",
          [
            ["pantalla", "secciones", "/catalogo/secciones", "catalogo.seccion.titulo"],
            ["pantalla", "familias", "/catalogo/familias", "catalogo.familia.titulo"],
          ],
        ],
        ["stock", [["pantalla", "stock", "/stock/existencias", "stock.pantalla.stock"]]],
        [
          "produccion",
          [
            ["pantalla", "produccion", "/catalogo/produccion", "produccion.pantalla.produccion"],
            ["pantalla", "recetas", "/catalogo/recetas", "receta.pantalla.recetas"],
          ],
        ],
      ],
    ],
    [
      "compras",
      [
        [
          "compras",
          [
            ["pantalla", "compras", "/compras", "compras.compra.compras"],
            ["pantalla", "proveedores", "/clientes?rol=proveedor", "clientes.lista.proveedores"],
            [
              "pantalla",
              "devoluciones-al-proveedor",
              "/compras/devoluciones",
              "compras.devolucion_proveedor.titulo_lista",
            ],
            ["pantalla", "notas-de-credito", "/compras/notas", "compras.factura.notas_de_credito"],
            ["pantalla", "gastos", "/compras/gastos", "compras.gasto.titulo_lista"],
            [
              "pantalla",
              "proveedores-con-saldo",
              "/compras/proveedores-con-saldo",
              "compras.cuenta.proveedores_con_saldo",
            ],
            [
              "pantalla",
              "retenciones-incompletas",
              "/compras/retenciones-incompletas",
              "compras.cuenta.retenciones_incompletas",
            ],
            ["pantalla", "rubros-de-gasto", "/compras/rubros-de-gasto", "compras.rubro.titulo"],
            ["pantalla", "nivel-de-compras", "/compras/nivel", "compras.nivel.titulo"],
            [
              "pantalla",
              "pedidos-de-pago",
              "/compras/pedidos-de-pago",
              "roles.accion.pedidos_de_pago.ver",
            ],
            [
              "pantalla",
              "respuestas-de-pedidos",
              "/compras/pedidos-de-pago/respuestas",
              "compras.pedidos_de_pago.respuestas_titulo",
            ],
            [
              "pantalla",
              "destinatario-de-pedidos",
              "/compras/pedidos-de-pago/destinatario",
              "roles.accion.pedidos_de_pago.configurar",
            ],
            ["pantalla", "libro-iva-compras", "/compras/libro-iva", "compras.libro_iva.titulo"],
            [
              "pantalla",
              "gasto-por-rubro",
              "/compras/gasto-por-rubro",
              "compras.gasto_por_rubro.titulo",
            ],
          ],
        ],
      ],
    ],
    [
      "cuenta",
      [
        [
          "empresa",
          [
            [
              "pantalla",
              "configuracion-fiscal",
              "/configuracion-fiscal",
              "fiscal.pantalla.config_titulo",
            ],
            // También con `caja.configurar` (arqueo ciego), sin depender de Reservas.
            ["pantalla", "configuracion", "/configuracion", "configuracion.titulo"],
            ["pantalla", "cajas", "/caja/cajas", "caja.cajas.titulo"],
            ["pantalla", "medios-de-pago", "/caja/medios-de-pago", "caja.medios.titulo"],
            ["pantalla", "cuentas-de-cobro", "/caja/cuentas-de-cobro", "caja.cuentas.titulo"],
            ["pantalla", "usuarios", "/cuenta/usuarios", "usuarios.lista.titulo"],
            ["pantalla", "roles", "/cuenta/roles", "roles.lista.titulo"],
            ["pantalla", "sucursales", "/cuenta/sucursales", "usuarios.campo.sucursales"],
          ],
        ],
        [
          "sucursal",
          [["pantalla", "contacto", "/cuenta/contacto-de-la-sucursal", "sucursal.contacto_titulo"]],
        ],
        ["salir", [["accion", "cerrar-sesion", null, "cuenta.cerrar_sesion"]]],
      ],
    ],
  ];

  it("la tabla tiene los mismos nombres que antes, en el mismo orden", () => {
    expect(FILAS_DEL_MENU.map((f) => f.clave)).toEqual(CLAVES_DE_HOY);
  });
  it("`ClaveDeFila` sigue cerrada: un nombre mal escrito no compila", () => {
    expectTypeOf<ClaveDeFila>().not.toEqualTypeOf<string>();
    expectTypeOf<"venta-rapida">().toExtend<ClaveDeFila>();
    expectTypeOf<"pantalla-que-no-existe">().not.toExtend<ClaveDeFila>();
  });
  it("«Configuración» se ofrece a quien puede configurar el cobro de señas O la caja (una fila, dos permisos)", () => {
    const fila_ = fila("configuracion");
    const con = (acciones: readonly string[], modulos: readonly string[]) =>
      armarElMenu([fila_], permisos(acciones, modulos), null).length;
    expect(con(["caja.configurar"], ["caja"])).toBe(1);
    expect(con(["caja.configurar"], [])).toBe(0);
    expect(con(["cajas.editar"], ["caja"])).toBe(0);
  });
  it("el menú armado con la tabla real es el mismo que antes", () => {
    const acciones = [
      ...new Set(Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones))),
    ];
    const todo = {
      acciones,
      modulos: { activos: Object.keys(CATALOGO_DE_MODULOS), enSoloLectura: [] },
      funcionesEncendidas: ["salon"],
    };
    const areas = armarElMenu(FILAS_DEL_MENU, todo, null).map((a) => [
      a.clave,
      a.grupos.map((g) => [g.clave, g.items.map((i) => [i.tipo, i.clave, i.href, i.etiqueta])]),
    ]);
    expect(areas).toEqual(MENU_DE_HOY);
    expect(armarElMenu(FILAS_DEL_MENU, null, null)).toEqual([]);
  });
  it("sigue aceptando filas de prueba con claves inventadas", () => {
    const rara = { ...productos, clave: "fila-de-prueba", href: "/x" } as const;
    const areas = armarElMenu([rara], permisos(["productos.ver"], ["catalogo"]), null);
    expect(areas[0]?.grupos[0]?.items[0]?.clave).toBe("fila-de-prueba");
    expect(
      problemasDelMenu([rara, rara], AREAS_DEL_MENU, GRUPOS_DEL_MENU, 3).some((p) =>
        p.includes("fila repetido"),
      ),
    ).toBe(true);
  });
});
