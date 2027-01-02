import { describe, expect, it, vi } from "vitest";
import type * as Catalogo from "../../src/capacidades/modulos/catalogo";

// Reservas es el corazón del hotel y todavía figura «en desarrollo» (no se ofrece a nadie). Acá se la mira
// como disponible para congelar lo que el hotel va a ver: pasarla a disponible no cambia esta prueba.
vi.mock("../../src/capacidades/modulos/catalogo", async (original) => {
  const m = await original<typeof Catalogo>();
  const c = m.CATALOGO_DE_MODULOS;
  return {
    ...m,
    CATALOGO_DE_MODULOS: { ...c, reservas: { ...c.reservas, estado: "disponible" } },
  };
});

import { textosDeAnulaciones } from "../../apps/web/ui/plantillas/anulaciones/textos-de-anulaciones";
import { armarLaFichaDeFamilia } from "../../apps/web/ui/plantillas/catalogo/modelo-de-familia";
import { armarElAlta } from "../../apps/web/ui/plantillas/catalogo/modelo-de-alta-de-producto";
import { armarLaFicha } from "../../apps/web/ui/plantillas/catalogo/modelo-de-ficha-de-producto";
import { armarLaFichaDeRol } from "../../apps/web/ui/plantillas/roles/modelo-de-roles";
import { armarElMenu, FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { texto } from "../../src/capacidades/vocabulario/vocabulario";
import hdnPerillas from "../../scripts/clientes/hdn-perillas.json";
import hdn from "../../scripts/clientes/hdn.json";

/**
 * EL HOTEL NO CAMBIA. Los ocultamientos y las palabras por rubro se hacen para otros negocios: con los
 * módulos y las perillas de Hoteles del Neuquén, el menú y los campos tienen que seguir diciendo
 * exactamente esto. Si tu cambio es para OTRO rubro y esta prueba falla, el cambio toca al hotel.
 * Si el cambio es a propósito para el hotel (una pantalla nueva, un texto aprobado), actualizá la lista
 * en el mismo PR y decilo en la descripción.
 * Las palabras base del catálogo ya están congeladas aparte (`catalogo.partes.test.ts`).
 */

/** Lista EXPLÍCITA: un módulo nuevo (turnos) no es del hotel hasta que alguien lo sume acá. */
const MODULOS_DEL_HOTEL = [
  "administracion",
  "caja",
  "catalogo",
  "cierre",
  "clientes",
  "comandas",
  "compras",
  "cuenta_corriente",
  "facturacion",
  "presupuestos",
  "produccion",
  "reservas",
  "salon",
  "stock",
  "venta_sin_emision",
  "ventas",
  "vidriera",
];

const FUNCIONES_DEL_HOTEL = [
  ...Object.entries(hdn.plan.perillas)
    .filter(([, perilla]) => perilla.encendida)
    .map(([clave]) => clave),
  ...hdnPerillas.interruptores,
];

const modulos = Object.entries(CATALOGO_DE_MODULOS).filter(([clave]) =>
  MODULOS_DEL_HOTEL.includes(clave),
);

describe("el hotel no cambia", () => {
  it("el menú del gerente, línea por línea", () => {
    const menu = armarElMenu(
      FILAS_DEL_MENU,
      {
        acciones: modulos.flatMap(([, m]) => Object.keys(m.acciones)),
        modulos: { activos: MODULOS_DEL_HOTEL, enSoloLectura: [] },
        funcionesEncendidas: FUNCIONES_DEL_HOTEL,
      },
      null,
    );
    const lineas = menu.flatMap((area) =>
      area.grupos.flatMap((grupo) =>
        grupo.items.map((item) =>
          [
            texto({}, area.etiqueta),
            grupo.etiqueta === null ? "-" : texto({}, grupo.etiqueta),
            texto({}, item.etiqueta),
            item.href ?? "",
          ].join(" | "),
        ),
      ),
    );
    expect(lineas).toEqual([
      "Ventas | Mostrador | Venta rápida | /ventas/venta-rapida",
      "Ventas | Mostrador | Tickets del día | /ventas/tickets-del-dia",
      "Ventas | Mostrador | Anulaciones | /ventas/anulaciones",
      "Ventas | Mostrador | Cortesías | /ventas/cortesias",
      "Ventas | Mostrador | Servicios | /ventas/servicios",
      "Ventas | - | Comprobantes | /facturacion/comprobantes",
      "Ventas | - | Comprobantes de venta cargados | /ventas-cargadas",
      "Ventas | - | Caja | /caja",
      "Ventas | - | Salida de dinero | /caja/salida-de-dinero",
      "Ventas | - | Ingreso de dinero | /caja/ingreso-de-dinero",
      "Ventas | - | Caja fuerte | /caja/caja-fuerte",
      "Ventas | - | Cierre del día | /caja/cierre-del-dia",
      "Ventas | - | Para revisar | /para-revisar",
      "Ventas | - | Cuenta corriente | /caja/cuenta-corriente",
      "Ventas | - | Cobrar deuda | /caja/cobrar-deuda",
      "Ventas | Salón | Salón | /salon",
      "Ventas | Salón | Cerrar cuenta sin consumo | /salon/cerradas-sin-consumo",
      "Ventas | Salón | Mesas | /salon/mesas",
      "Ventas | Salón | Impresoras | /salon/impresoras",
      "Ventas | Salón | Comandas | /salon/comandas",
      "Ventas | Reservas | Calendario | /reservas/calendario",
      "Ventas | Reservas | Cargar reserva | /reservas/cargar-reserva",
      "Ventas | Reservas | Habitaciones | /reservas/habitaciones",
      "Ventas | Reservas | Tipos de habitación | /reservas/tipos-de-habitacion",
      "Ventas | Reservas | Bloqueos | /reservas/bloqueos",
      "Ventas | Reservas | Armados | /reservas/armados",
      "Ventas | Reservas | Camas | /reservas/camas",
      "Ventas | Reservas | Tarifas | /reservas/tarifas",
      "Ventas | Reservas | Sin precio | /reservas/sin-precio",
      "Ventas | Reservas | Cuentas abiertas | /reservas/cuentas-abiertas",
      "Ventas | Reservas | Cortesías | /reservas/cortesias",
      "Ventas | Reservas | Política de cancelación | /reservas/politica-de-cancelacion",
      "Ventas | - | Clientes | /clientes?rol=cliente",
      "Catálogo | - | Productos | /catalogo/productos",
      "Catálogo | - | Clasificación comercial | /catalogo/clasificacion",
      "Catálogo | - | Promociones | /catalogo/promociones",
      "Catálogo | Carta | Secciones | /catalogo/secciones",
      "Catálogo | Carta | Familias | /catalogo/familias",
      "Catálogo | Carta | Carta en línea | /catalogo/carta-en-linea",
      "Catálogo | Carta | Portal | /catalogo/portal",
      "Catálogo | Carta | Sitio | /catalogo/sitio",
      "Catálogo | - | Stock | /stock/existencias",
      "Catálogo | - | Producción | /catalogo/produccion",
      "Catálogo | - | Recetas | /catalogo/recetas",
      "Compras | - | Compras | /compras",
      "Compras | - | Proveedores | /clientes?rol=proveedor",
      "Compras | - | Recepciones | /compras/recepciones",
      "Compras | - | Órdenes de compra | /compras/ordenes",
      "Compras | - | Ver las diferencias de compra | /compras/diferencias",
      "Compras | - | Facturas | /compras/facturas",
      "Compras | - | Devoluciones al proveedor | /compras/devoluciones",
      "Compras | - | Notas de crédito | /compras/notas",
      "Compras | - | Gastos | /compras/gastos",
      "Compras | - | Proveedores con saldo | /compras/proveedores-con-saldo",
      "Compras | - | Retenciones con datos incompletos | /compras/retenciones-incompletas",
      "Compras | - | Rubros de gasto | /compras/rubros-de-gasto",
      "Compras | - | Nivel de compras | /compras/nivel",
      "Compras | - | Ver los pedidos de pago | /compras/pedidos-de-pago",
      "Compras | - | Respuestas a los pedidos de pago | /compras/pedidos-de-pago/respuestas",
      "Compras | - | Elegir a quién se piden los pagos | /compras/pedidos-de-pago/destinatario",
      "Compras | - | Libro IVA Compras | /compras/libro-iva",
      "Compras | - | Gasto por rubro y sucursal | /compras/gasto-por-rubro",
      "Cuenta | Empresa | Configuración fiscal | /configuracion-fiscal",
      "Cuenta | Empresa | Configuración | /configuracion",
      "Cuenta | Empresa | Cajas | /caja/cajas",
      "Cuenta | Empresa | Medios de pago | /caja/medios-de-pago",
      "Cuenta | Empresa | Cuentas de cobro | /caja/cuentas-de-cobro",
      "Cuenta | Empresa | Usuarios | /cuenta/usuarios",
      "Cuenta | Empresa | Roles | /cuenta/roles",
      "Cuenta | Empresa | Sucursales | /cuenta/sucursales",
      "Cuenta | Sucursal | Contacto de la sucursal | /cuenta/contacto-de-la-sucursal",
      "Cuenta | - | Cerrar sesión | ",
    ]);
  });

  it("la ficha y el alta de un producto que se vende muestran los campos de cocina y de carta", () => {
    const ve = {
      cocina: MODULOS_DEL_HOTEL.includes("comandas"),
      carta: MODULOS_DEL_HOTEL.includes("vidriera"),
    };
    const datos = {
      id: "p",
      version: 1,
      nombre: "Milanesa",
      claseDeUso: "VENDIBLE",
      unidadBaseId: "UNIDAD",
      seVende: true,
      admiteAlicuota: true,
      admiteControlDeStock: false,
      admiteStockPropio: false,
      nombreDeCocina: null,
      codigo: null,
      codigoDeBarras: null,
      alicuota: null,
      seccion: null,
      alicuotas: [],
      secciones: [],
      foto: null,
      fotoVisible: true,
    };
    const ficha = armarLaFicha(datos, {}, ve);
    expect({
      nombreDeCocina: ficha.nombreDeCocina?.etiqueta,
      seccion: ficha.seccion?.etiqueta,
      enlaceDeSecciones: ficha.enlaceDeSecciones?.texto,
      foto: ficha.foto?.etiqueta,
      fotoVisible: ficha.fotoVisible?.etiqueta,
    }).toEqual({
      nombreDeCocina: "Nombre de cocina",
      seccion: "Sección de la carta",
      enlaceDeSecciones: "Secciones",
      foto: "Dirección de la imagen",
      fotoVisible: "Mostrar en la carta",
    });
    const alta = armarElAlta(
      { clases: [], unidades: [], alicuotas: [], secciones: [] },
      {},
      false,
      ve,
    );
    expect([alta.nombreDeCocina?.etiqueta, alta.seccion.etiqueta]).toEqual([
      "Nombre de cocina",
      "Sección de la carta",
    ]);
  });

  it("la ficha de una familia y el informe de anulaciones", () => {
    const familia = armarLaFichaDeFamilia(
      {
        id: "f",
        nombre: "Gaseosas",
        activa: true,
        version: 1,
        agruparEnCarta: true,
        agruparEnPos: true,
        mayorPrecioPrimero: false,
        formaElegida: "TABLA",
        miembros: [],
      },
      true,
    );
    expect([familia.interruptores.carta.etiqueta, familia.interruptores.forma.rotulo]).toEqual([
      "Agrupar en la carta",
      "Cómo se muestra en la carta",
    ]);
    const anulaciones = textosDeAnulaciones(MODULOS_DEL_HOTEL.includes("salon"));
    expect([anulaciones.mesaOTicket, anulaciones.numeroDeMesa(5)]).toEqual([
      "Mesa o ticket",
      "Mesa 5",
    ]);
  });

  it("los módulos que se ven al armar un rol", () => {
    const ficha = armarLaFichaDeRol(
      { nombre: "r", activo: true, acciones: [] } as unknown as Parameters<
        typeof armarLaFichaDeRol
      >[0],
      [...modulos]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([modulo, m]) => ({
          modulo,
          enElPlan: true,
          acciones: Object.keys(m.acciones).map((accion) => ({ accion, piso: null })),
        })),
      {},
      { editar: true },
      new Set(MODULOS_DEL_HOTEL),
    );
    expect(ficha.queHace.grupos.map((g) => g.nombre)).toEqual([
      "Administración",
      "Caja",
      "Catálogo",
      "Cierre del día",
      "Clientes y proveedores",
      "Comandas",
      "Compras",
      "Cuenta corriente",
      "Facturación",
      "Presupuestos",
      "Producción",
      "Reservas",
      "Salón",
      "Stock",
      "Comprobantes de venta cargados",
      "Ventas",
      "Vidriera (cartas)",
    ]);
  });
});
