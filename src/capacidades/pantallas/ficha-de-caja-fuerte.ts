import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «CAJA FUERTE» (E1b-1). Las cajas fuertes de la sucursal: crear, saldo inicial y guardar o sacar con la caja. El historial, la anulación y el conteo son E1b-2.
 * La comprueba `test/web/ficha-de-caja-fuerte.test.ts`.
 */
const DUENO = {
  decidio:
    "el dueño, 22/12/2026 («Sí, pasemos la caja fuerte a la app»; DEC-CAJ-127); rótulos aceptados por Padre en la tabla de E1b-1 (fila 173; DEC-CAJ-132)",
  donde:
    "arquitectura/decisiones/registro/DEC-CAJ-132.json; maqueta de la caja fuerte (PR0); Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md, fila 173",
} as const;
const REUTILIZADO = {
  decidio: "el dueño, ya aprobado en otras pantallas y reusado sin cambios",
  donde: "Pedernal-docs 10-ux-ui; src/capacidades/vocabulario",
} as const;
const ALTA = "AltaDeCajaFuerte.cliente.tsx";
const TARJETA = "TarjetaDeCajaFuerte.cliente.tsx";
const SALDO = "FormularioDeSaldoInicial.cliente.tsx";
const TRASPASO = "FormularioDeTraspaso.cliente.tsx";

export const FICHA_DE_CAJA_FUERTE = {
  archivos: [
    "apps/web/app/s/app/(operacion)/caja/caja-fuerte/page.tsx",
    "apps/web/app/s/app/acciones-de-caja-fuerte.ts",
    "apps/web/servidor/caja-fuerte.ts",
    "apps/web/ui/plantillas/caja/PantallaDeCajaFuerte.tsx",
    "apps/web/ui/plantillas/caja/AltaDeCajaFuerte.cliente.tsx",
    "apps/web/ui/plantillas/caja/TarjetaDeCajaFuerte.cliente.tsx",
    "apps/web/ui/plantillas/caja/FormularioDeSaldoInicial.cliente.tsx",
    "apps/web/ui/plantillas/caja/FormularioDeTraspaso.cliente.tsx",
    "apps/web/ui/plantillas/caja/modelo-de-caja-fuerte.ts",
  ],
  rutas: ["/caja/caja-fuerte"],
  titulo: "caja.fuerte.titulo",
  acceso: "caja_fuerte.ver",
  botones: [
    {
      id: "nueva-caja-fuerte",
      texto: "caja.fuerte.nueva",
      hace: { envia: "caja_fuerte.administrar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "saldo-inicial",
      texto: "caja.fuerte.saldo_inicial",
      hace: { envia: "caja_fuerte.administrar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "guardar-en-la-fuerte",
      texto: "caja.fuerte.guardar",
      hace: { envia: "caja_fuerte.traspasar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "sacar-de-la-fuerte",
      texto: "caja.fuerte.sacar",
      hace: { envia: "caja_fuerte.traspasar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "cancelar",
      texto: "caja.accion.cancelar",
      hace: { navega: "/caja/caja-fuerte" },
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
    "caja.fuerte.titulo": { usos: ["título de la pantalla", "fila del menú"], fuente: DUENO },
    "caja.fuerte.nueva": { usos: [ALTA], fuente: DUENO },
    "caja.fuerte.guardar": { usos: [TARJETA, TRASPASO], fuente: DUENO },
    "caja.fuerte.sacar": { usos: [TARJETA, TRASPASO], fuente: DUENO },
    "caja.fuerte.saldo_inicial": { usos: [TARJETA], fuente: DUENO },
    "caja.fuerte.sin_arrancar": { usos: [TARJETA], fuente: DUENO },
    "caja.fuerte.efectivo_en_la_caja": { usos: [TRASPASO], fuente: DUENO },
    "caja.fuerte.error.sin_saldo": { usos: ["errores-de-caja.ts"], fuente: DUENO },
    "cuenta_corriente.lista.saldo": { usos: [TARJETA], fuente: REUTILIZADO },
    "ventas.cobro.importe": { usos: [SALDO, TRASPASO], fuente: REUTILIZADO },
    "ventas.ticket.motivo": { usos: [SALDO, TRASPASO], fuente: REUTILIZADO },
    "ventas.venta.validar": { usos: [SALDO], fuente: REUTILIZADO },
    "caja.campo.nombre": { usos: [ALTA], fuente: REUTILIZADO },
    "caja.accion.guardar": { usos: [ALTA], fuente: REUTILIZADO },
    "caja.accion.cancelar": { usos: ["CuerpoDeFormularioDeCaja.tsx"], fuente: REUTILIZADO },
    "caja.pantalla.titulo": { usos: [TRASPASO], fuente: REUTILIZADO },
    "caja.sesion.abrir": { usos: ["PantallaDeCajaFuerte.tsx"], fuente: REUTILIZADO },
    "caja.error.accion_no_permitida": { usos: ["errores-de-caja.ts"], fuente: REUTILIZADO },
    "caja.error.sin_efectivo_suficiente": { usos: ["errores-de-caja.ts"], fuente: REUTILIZADO },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
