import type { FichaDePantalla } from "./tipos-de-ficha-de-reservas";

/**
 * LA FICHA DE «CUENTAS ABIERTAS» (Reservas): las estadías de la sucursal de trabajo que salieron y cuya cuenta sigue abierta, con el motivo, la más nueva primero. Solo se mira; de cada fila se pasa a
 * su cuenta. La pantalla se lee y el menú se muestra con `folios.ver`. Previene: una deuda de alguien que ya se fue y que nadie ve.
 */
const FUENTE = {
  decidio: "orquestador, 01/01/2027: a confirmar por el dueño (DEC-RES-178)",
  donde: "arquitectura/decisiones/registro/DEC-RES-178.json del repositorio de código",
} as const;
const de = (...usos: string[]) => ({ usos, fuente: FUENTE }) as const;
const USO_DEL_MODELO = "modelo de cuentas abiertas (modelo-de-cuentas-abiertas.ts)";
const USO_DE_LOS_MOTIVOS = "motivo de la cuenta (modelo-del-folio.ts)";

export const FICHA_DE_CUENTAS_ABIERTAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/reservas/cuentas-abiertas/page.tsx",
    "apps/web/ui/plantillas/reservas/PantallaDeCuentasAbiertas.tsx",
    "apps/web/ui/plantillas/reservas/modelo-de-cuentas-abiertas.ts",
  ],
  rutas: ["/reservas/cuentas-abiertas"],
  titulo: "reservas.cuentas_abiertas.titulo",
  acceso: "folios.ver",
  botones: [],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "reservas.cuentas_abiertas.titulo": de("título, fila del menú y pestaña"),
    "reservas.cuentas_abiertas.vacio": de(USO_DEL_MODELO, "sin cuentas abiertas"),
    "reservas.cuentas_abiertas.no_quedan": de(
      USO_DEL_MODELO,
      "última página sin ninguna, después de la primera",
    ),
    "reservas.cuentas_abiertas.quedan_viejas": de(
      USO_DEL_MODELO,
      "página sin ninguna y con más por revisar",
    ),
    "reservas.calendario.habitacion": de(USO_DEL_MODELO, "columna"),
    "fiscal.pantalla.config_cert_titular": de(USO_DEL_MODELO, "columna"),
    "stock.accion.entrada": de(USO_DEL_MODELO, "columna"),
    "stock.accion.salida": de(USO_DEL_MODELO, "columna"),
    "fiscal.pantalla.pendientes_rotulo_motivo": de(USO_DEL_MODELO, "columna"),
    "ventas.venta.ver_cuenta": de(USO_DEL_MODELO, "paso a la cuenta"),
    "fiscal.pantalla.listado_pagina_siguiente": de(USO_DEL_MODELO, "página que sigue"),
    "ventas.cobro.falta_cobrar": de(USO_DE_LOS_MOTIVOS),
    "reservas.folio.a_favor": de(USO_DE_LOS_MOTIVOS),
    "reservas.folio.factura_pendiente": de(USO_DE_LOS_MOTIVOS),
    "reservas.folio.pendiente_a_cuenta": de(USO_DE_LOS_MOTIVOS),
    "reservas.folio.resto_a_cuenta": de(USO_DE_LOS_MOTIVOS),
    "reservas.folio.ver_factura": de(USO_DE_LOS_MOTIVOS),
    "catalogo.precio.sin_precio": de(USO_DE_LOS_MOTIVOS),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
