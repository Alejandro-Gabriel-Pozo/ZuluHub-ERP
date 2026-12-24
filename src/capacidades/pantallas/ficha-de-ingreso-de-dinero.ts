import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «INGRESO DE DINERO» DE LA CAJA (DEC-CAJ-136; DDD:174: toda pantalla nueva nace con ficha). Plata que entra a la caja sin ticket ni factura, con su medio, por qué se cobró y
 * quién pagó; anular el ingreso recién registrado o uno de la lista de la sesión abierta, y devolver (todo o parte) uno de la lista (DEC-CAJ-138). No tiene maqueta propia: calca «Salida de dinero». Los cinco textos nuevos (`caja.ingreso.*`) los aceptó Padre por delegación (PENDIENTE de OK del
 * dueño); el resto reusa claves aprobadas. SUPUESTO (DEC-CAJ-136): un solo medio por ingreso (el servidor admite hasta 50). La comprueba
 * `test/web/ficha-de-ingreso-de-dinero.test.ts`.
 */
const NUEVO = {
  decidio: "Padre, 23/12/2026, por delegación de textos (plan de A3); pendiente de OK del dueño",
  donde: "arquitectura/decisiones/registro/DEC-CAJ-136.json",
} as const;
const AVISO_DE_ANULAR = {
  decidio:
    "el dueño (hoja 7, punto 4) y el orquestador por delegación (hoja 6b, A3), 24/12/2026; DEC-CAJ-145",
  donde: "arquitectura/decisiones/registro/DEC-CAJ-145.json",
} as const;
const REUTILIZADO = {
  decidio: "el dueño, ya aprobado en otras pantallas de Caja y de cobro",
  donde: "src/capacidades/vocabulario/catalogo-caja.ts y catalogo-ventas.ts",
} as const;
const USO_DEL_FORMULARIO = "FormularioDeIngresoDeDinero.cliente.tsx";
const USO_DEL_BLOQUE = "BloqueDeIngresoDeDinero.cliente.tsx";
const USO_DE_LA_HOJA = "HojaDeAnularElIngreso.cliente.tsx";
const USO_DE_DEVOLVER = "HojaDeDevolverElIngreso.cliente.tsx";
const USO_DE_LA_LISTA = "ListaDeIngresos.cliente.tsx";

export const FICHA_DE_INGRESO_DE_DINERO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/caja/ingreso-de-dinero/page.tsx",
    "apps/web/app/s/app/acciones-de-sesion-de-caja.ts",
    "apps/web/servidor/sesion-de-caja.ts",
    "apps/web/ui/plantillas/caja/PantallaDeIngresoDeDinero.tsx",
    "apps/web/ui/plantillas/caja/BloqueDeIngresoDeDinero.cliente.tsx",
    "apps/web/ui/plantillas/caja/FormularioDeIngresoDeDinero.cliente.tsx",
    "apps/web/ui/plantillas/caja/HojaDeAnularElIngreso.cliente.tsx",
    "apps/web/ui/plantillas/caja/HojaDeDevolverElIngreso.cliente.tsx",
    "apps/web/ui/plantillas/caja/ListaDeIngresos.cliente.tsx",
    "apps/web/ui/plantillas/caja/modelo-de-ingreso-de-dinero.ts",
  ],
  rutas: ["/caja/ingreso-de-dinero"],
  titulo: "caja.ingreso.titulo",
  acceso: "ingresos_de_dinero.registrar",
  botones: [
    {
      id: "registrar-ingreso",
      texto: "caja.ingreso.guardar",
      hace: { envia: "ingresos_de_dinero.registrar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "confirmar-sin-identificar",
      texto: "ventas.venta.validar",
      hace: { envia: "ingresos_de_dinero.registrar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "anular-ingreso",
      texto: "ventas.ticket.anular",
      hace: { envia: "movimientos_caja.anular" },
      sinPermiso: "APAGADO",
    },
    {
      id: "devolver-ingreso",
      texto: "ventas.ticket.devolver",
      hace: { envia: "devoluciones.registrar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "cancelar",
      texto: "caja.accion.cancelar",
      hace: { navega: "/caja/ingreso-de-dinero" },
      sinPermiso: "APAGADO",
    },
    {
      id: "abrir-caja",
      texto: "caja.sesion.abrir",
      hace: { navega: "/caja" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "caja.ingreso.titulo": {
      usos: ["título de la pantalla", "fila del menú", "nombre de la lista de ingresos"],
      fuente: NUEVO,
    },
    "caja.ingreso.concepto": { usos: [USO_DEL_FORMULARIO], fuente: NUEVO },
    "caja.ingreso.quien": { usos: [USO_DEL_FORMULARIO], fuente: NUEVO },
    "caja.ingreso.guardar": { usos: [USO_DEL_FORMULARIO, USO_DEL_BLOQUE], fuente: NUEVO },
    "caja.ingreso.hecho": { usos: [USO_DEL_BLOQUE], fuente: NUEVO },
    "caja.ingreso.anular_solo_si": { usos: [USO_DE_LA_HOJA], fuente: AVISO_DE_ANULAR },
    "caja.ingreso.anular_usa_devolver": { usos: [USO_DE_LA_HOJA], fuente: AVISO_DE_ANULAR },
    "caja.ingreso.anular_pedi_permiso": { usos: [USO_DE_LA_HOJA], fuente: AVISO_DE_ANULAR },
    "caja.salida.sin_identificar": {
      usos: [USO_DEL_BLOQUE, "ListaDeIngresos.cliente.tsx"],
      fuente: REUTILIZADO,
    },
    "ventas.venta.validar": { usos: [USO_DEL_FORMULARIO], fuente: REUTILIZADO },
    "ventas.cobro.medio": { usos: [USO_DE_DEVOLVER, USO_DEL_FORMULARIO], fuente: REUTILIZADO },
    "ventas.cobro.cuenta_de_cobro": {
      usos: [USO_DE_DEVOLVER, USO_DEL_FORMULARIO],
      fuente: REUTILIZADO,
    },
    "ventas.cobro.importe": { usos: [USO_DE_DEVOLVER, USO_DEL_FORMULARIO], fuente: REUTILIZADO },
    "ventas.ticket.motivo": { usos: [USO_DE_DEVOLVER, USO_DE_LA_HOJA], fuente: REUTILIZADO },
    "ventas.ticket.anular": { usos: [USO_DEL_BLOQUE, USO_DE_LA_HOJA], fuente: REUTILIZADO },
    "caja.accion.cancelar": { usos: ["CuerpoDeFormularioDeCaja.tsx"], fuente: REUTILIZADO },
    "caja.estado.anulado": { usos: [USO_DEL_BLOQUE], fuente: REUTILIZADO },
    "ventas.cobro.abri_la_caja": { usos: ["PantallaDeIngresoDeDinero.tsx"], fuente: REUTILIZADO },
    "ventas.ticket.devolver": {
      usos: [USO_DE_LA_LISTA, USO_DE_DEVOLVER],
      fuente: REUTILIZADO,
    },
    "caja.movimiento.devolucion": { usos: [USO_DE_LA_LISTA], fuente: REUTILIZADO },
    "caja.sesion.abrir": { usos: ["PantallaDeIngresoDeDinero.tsx"], fuente: REUTILIZADO },
    "selector.elegir_una_opcion": {
      usos: [USO_DE_DEVOLVER, USO_DEL_FORMULARIO],
      fuente: REUTILIZADO,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
