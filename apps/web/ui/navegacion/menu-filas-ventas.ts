import { FILAS_DE_RESERVAS } from "./menu-filas-reservas";
import { FILAS_DE_TURNOS } from "./menu-filas-turnos";
import { FILA_DE_COBRAR_DEUDA } from "./menu-fila-de-cobrar-deuda";
import { RUTA_DE_LA_CUENTA_CORRIENTE } from "../plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { RUTA_DE_LA_CAJA } from "../plantillas/caja/lista-de-caja";
import { RUTA_DE_LA_CAJA_FUERTE } from "../plantillas/caja/modelo-de-caja-fuerte";
import { RUTA_DE_INGRESO_DE_DINERO } from "../plantillas/caja/modelo-de-ingreso-de-dinero";
import { RUTA_DE_SALIDA_DE_DINERO } from "../plantillas/caja/modelo-de-salida-de-dinero";
import { RUTA_DE_CLIENTES } from "../plantillas/clientes/modelo-de-directorio";
import { RUTA_DE_PARA_REVISAR } from "../plantillas/para-revisar/ruta-de-para-revisar";
import { RUTA_DEL_CIERRE } from "../plantillas/cierre/ruta-del-cierre";
import { RUTA_DE_IMPRESORAS } from "../plantillas/salon/modelo-de-impresoras";
import { RUTA_DE_LA_COCINA } from "../plantillas/salon/modelo-de-la-cocina";
import { RUTA_DE_MESAS } from "../plantillas/salon/modelo-de-mesas";
import { RUTA_DE_PRESUPUESTOS } from "../plantillas/presupuestos/rutas-de-presupuestos";
import { RUTA_DE_CERRADAS_SIN_CONSUMO, RUTA_DEL_SALON } from "../plantillas/salon/rutas-del-salon";
import { RUTA_DEL_LISTADO } from "../plantillas/facturacion/filtros-del-listado";
import { RUTA_DE_SERVICIOS } from "../plantillas/servicio/modelo-del-servicio";
import {
  RUTA_DE_ANULACIONES,
  RUTA_DE_CORTESIAS_DE_VENTAS,
  RUTA_DE_LA_VENTA,
  RUTA_DE_TICKETS_DEL_DIA,
} from "../plantillas/venta/rutas-de-venta";
import { RUTA_DE_VENTAS_CARGADAS } from "../plantillas/ventas-cargadas/rutas-de-ventas-cargadas";

/**
 * Las filas del área Ventas del menú (mostrador, comprobantes, caja, salón y clientes). Es SOLO una parte de la tabla del menú (`menu.ts`, que las compone en el orden de las áreas y es la única fuente que lee el resto): sumar una pantalla de este
 * área es sumar UNA fila acá. Los tipos y las reglas viven en `menu.ts`, que comprueba cada fila contra ellos al componerlas. Previene: que la tabla pase el tope de largo de archivo
 * (deuda `archivo-grande`).
 */
export const FILAS_DE_VENTAS = [
  {
    tipo: "pantalla",
    clave: "venta-rapida",
    area: "ventas",
    grupo: "mostrador",
    modulo: "ventas",
    accion: "ventas.ver",
    perilla: null,
    href: RUTA_DE_LA_VENTA,
    etiqueta: "ventas.venta.menu",
    departamento: null,
  },
  {
    tipo: "pantalla",
    clave: "tickets-del-dia",
    area: "ventas",
    grupo: "mostrador",
    modulo: "ventas",
    accion: "ventas.ver",
    perilla: null,
    href: RUTA_DE_TICKETS_DEL_DIA,
    etiqueta: "ventas.tickets.menu",
    departamento: null,
  },
  // «Anulaciones» (DEC-IDE-015): el informe de lo anulado. Permiso propio (gerente y administrador): nace cerrada.
  {
    tipo: "pantalla",
    clave: "anulaciones",
    area: "ventas",
    grupo: "mostrador",
    modulo: "ventas",
    accion: "informe_de_anulaciones.ver",
    perilla: null,
    href: RUTA_DE_ANULACIONES,
    etiqueta: "cierre.control.anulaciones",
    departamento: null,
  },
  // «Cortesías» (DEC-VEN-182 y 192): lo regalado por usuario y día. Permiso propio (gerente y administrador): nace cerrada.
  {
    tipo: "pantalla",
    clave: "cortesias-de-ventas",
    area: "ventas",
    grupo: "mostrador",
    modulo: "ventas",
    accion: "informe_de_cortesias.ver",
    perilla: null,
    href: RUTA_DE_CORTESIAS_DE_VENTAS,
    etiqueta: "cierre.control.cortesias",
    departamento: null,
  },
  // Los servicios de la sucursal (SAL-SRV, D9): la lista y, desde ahí, el detalle. SUPUESTO (DEC-VEN-009): en el grupo «Mostrador», con `servicio.ver` (los tres roles).
  {
    tipo: "pantalla",
    clave: "servicios",
    area: "ventas",
    grupo: "mostrador",
    modulo: "ventas",
    accion: "servicio.ver",
    perilla: null,
    href: RUTA_DE_SERVICIOS,
    etiqueta: "ventas.servicio.titulo",
    departamento: null,
  },
  {
    tipo: "pantalla",
    clave: "comprobantes",
    area: "ventas",
    grupo: "comprobantes",
    modulo: "facturacion",
    accion: "comprobantes.ver",
    perilla: null,
    href: RUTA_DEL_LISTADO,
    etiqueta: "fiscal.pantalla.listado_titulo",
    departamento: null,
  },
  // «Comprobantes de venta cargados» (CVC-3a-2, DEC-CVC-012: menú aparte, separado de Facturación): la única entrada del módulo. Página PROVISORIA con solo «Administrar» (DEC-CVC-036; vence en CVC-3b). Módulo
  // `venta_sin_emision` (disponible desde el 09/12/2026, DEC-CVC-043: la ve solo la empresa que lo active desde la consola) y la acción `ventas_cargadas.ver` (los tres roles, DEC-CVC-034); nace cerrada: sin la acción no se ofrece.
  {
    tipo: "pantalla",
    clave: "comprobantes-de-venta-cargados",
    area: "ventas",
    grupo: "comprobantes",
    modulo: "venta_sin_emision",
    accion: "ventas_cargadas.ver",
    perilla: null,
    href: RUTA_DE_VENTAS_CARGADAS,
    etiqueta: "roles.modulo.venta_sin_emision",
    departamento: null,
  },
  // «Caja» (maqueta `menu-por-areas.html`: grupo «Caja» con «Caja» y «Cierre del día»). El grupo se muestra sin encabezado (`etiqueta: null`). Nace cerrada: cada fila se ofrece solo a quien tiene la acción de su módulo.
  {
    tipo: "pantalla",
    clave: "caja",
    area: "ventas",
    grupo: "caja",
    modulo: "caja",
    accion: "cajas.ver",
    perilla: null,
    href: RUTA_DE_LA_CAJA,
    etiqueta: "caja.pantalla.titulo",
    departamento: null,
  },
  // «Salida de dinero» (B1; maqueta M2 `salida-de-dinero.html`, grupo «Caja»): sacar efectivo de la caja sin compra. Módulo `caja` y la acción `salidas_de_dinero.registrar` (DEC-CAJ-131): nace cerrada.
  {
    tipo: "pantalla",
    clave: "salida-de-dinero",
    area: "ventas",
    grupo: "caja",
    modulo: "caja",
    accion: "salidas_de_dinero.registrar",
    perilla: null,
    href: RUTA_DE_SALIDA_DE_DINERO,
    etiqueta: "caja.salida.titulo",
    departamento: null,
  },
  // «Ingreso de dinero» (DEC-CAJ-136): plata que entra a la caja sin ticket ni factura. Módulo `caja` y la acción `ingresos_de_dinero.registrar`: nace cerrada.
  {
    tipo: "pantalla",
    clave: "ingreso-de-dinero",
    area: "ventas",
    grupo: "caja",
    modulo: "caja",
    accion: "ingresos_de_dinero.registrar",
    perilla: null,
    href: RUTA_DE_INGRESO_DE_DINERO,
    etiqueta: "caja.ingreso.titulo",
    departamento: null,
  },
  // «Caja fuerte» (E1b-1; DEC-CAJ-127): nace cerrada, solo para quien tiene `caja_fuerte.ver`.
  {
    tipo: "pantalla",
    clave: "caja-fuerte",
    area: "ventas",
    grupo: "caja",
    modulo: "caja",
    accion: "caja_fuerte.ver",
    perilla: null,
    href: RUTA_DE_LA_CAJA_FUERTE,
    etiqueta: "caja.fuerte.titulo",
    departamento: null,
  },
  {
    tipo: "pantalla",
    clave: "cierre-del-dia",
    area: "ventas",
    grupo: "caja",
    modulo: "cierre",
    accion: "jornadas.ver",
    perilla: null,
    href: RUTA_DEL_CIERRE,
    etiqueta: "cierre.titulo",
    departamento: null,
  },
  // «Para revisar» (A-94 p.15 y p.19): las excepciones de una sucursal. SUPUESTO (DEC-AUD-020): junto a «Cierre del día»; permiso propio, nace cerrada.
  {
    tipo: "pantalla",
    clave: "para-revisar",
    area: "ventas",
    grupo: "caja",
    modulo: "administracion",
    accion: "para_revisar.ver",
    perilla: null,
    href: RUTA_DE_PARA_REVISAR,
    etiqueta: "para_revisar.titulo",
    departamento: null,
  },
  // «Cuenta corriente» (CC-5, A1; maqueta `cuenta-corriente-ficha-listado-y-cobro.html`, «Caja → Cuenta corriente»): el listado de clientes con cuenta. Módulo `cuenta_corriente` y la acción de su lectura (`cuenta_corriente.ver`,
  // gerente y administrador); el módulo sigue «en desarrollo», así que nace cerrada: sin él o sin la acción no se ofrece.
  {
    tipo: "pantalla",
    clave: "cuenta-corriente",
    area: "ventas",
    grupo: "caja",
    modulo: "cuenta_corriente",
    accion: "cuenta_corriente.ver",
    perilla: null,
    href: RUTA_DE_LA_CUENTA_CORRIENTE,
    etiqueta: "cuenta_corriente.menu.entrada",
    departamento: null,
  },
  FILA_DE_COBRAR_DEUDA,
  // «Salón» (SAL-A; `menu-por-areas.html`, grupo Salón del área Ventas): el mapa de mesas de la operación. Módulo `salon` (disponible), perilla `salon` (extra de pago) y acción `mesas.ver`: nace cerrada, sin matriz nueva.
  {
    tipo: "pantalla",
    clave: "salon",
    area: "ventas",
    grupo: "salon",
    modulo: "salon",
    accion: "mesas.ver",
    perilla: "salon",
    href: RUTA_DEL_SALON,
    etiqueta: "salon.texto.grupo_salon",
    departamento: null,
  },
  // El reporte de cuentas cerradas sin consumo (DEC-SAL-021): lo ve quien puede cerrarlas.
  {
    tipo: "pantalla",
    clave: "cerradas-sin-consumo",
    area: "ventas",
    grupo: "salon",
    modulo: "salon",
    accion: "salon.cerrar_sin_consumo",
    perilla: "salon",
    href: RUTA_DE_CERRADAS_SIN_CONSUMO,
    etiqueta: "salon.texto.mesa_cerrar_sin_consumo",
    departamento: null,
  },
  // «Mesas» (S-1; `menu-por-areas.html`: «Mesas», pantalla dentro del grupo Salón del área Ventas): módulo `salon` (hoy en desarrollo: la entrada no se muestra) y acción `mesas.ver`.
  {
    tipo: "pantalla",
    clave: "mesas",
    area: "ventas",
    grupo: "salon",
    modulo: "salon",
    accion: "mesas.ver",
    perilla: "salon",
    href: RUTA_DE_MESAS,
    etiqueta: "salon.texto.admin_mesas",
    departamento: null,
  },
  // «Impresoras» (S-2; `menu-por-areas.html`, grupo Salón del área Ventas): módulo `comandas` (disponible desde S-0r) y acción `impresoras.ver`.
  {
    tipo: "pantalla",
    clave: "impresoras",
    area: "ventas",
    grupo: "salon",
    modulo: "comandas",
    accion: "impresoras.ver",
    perilla: null,
    href: RUTA_DE_IMPRESORAS,
    etiqueta: "comandas.texto.imprimir_impresoras",
    departamento: null,
  },
  // «Comandas» (SAL-H; maqueta aprobada por el dueño el 25/11/2026): la pantalla de la cocina, grupo Salón del área Ventas; módulo `comandas` y acción `comandas.ver`.
  {
    tipo: "pantalla",
    clave: "comandas",
    area: "ventas",
    grupo: "salon",
    modulo: "comandas",
    accion: "comandas.ver",
    perilla: null,
    href: RUTA_DE_LA_COCINA,
    etiqueta: "comandas.texto.cocina_comandas",
    departamento: null,
  },
  ...FILAS_DE_RESERVAS,
  ...FILAS_DE_TURNOS,
  {
    tipo: "pantalla",
    clave: "clientes",
    area: "ventas",
    grupo: "clientes",
    modulo: "clientes",
    accion: "partes.ver",
    perilla: null,
    href: `${RUTA_DE_CLIENTES}?rol=cliente`,
    etiqueta: "clientes.lista.clientes",
    departamento: null,
  },
  // «Presupuestos» (P3). Módulo `presupuestos` (en desarrollo: no se muestra) y la lectura de la lista.
  {
    tipo: "pantalla",
    clave: "presupuestos",
    area: "ventas",
    grupo: "presupuestos",
    modulo: "presupuestos",
    accion: "presupuestos.ver",
    perilla: null,
    href: RUTA_DE_PRESUPUESTOS,
    etiqueta: "presupuestos.menu.titulo",
    departamento: null,
  },
] as const;
