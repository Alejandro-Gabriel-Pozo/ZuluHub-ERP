import type { FichaDePantalla } from "./tipos-de-ficha-de-reservas";

/**
 * LA FICHA DE «SIN PRECIO» (Reservas): las habitaciones de la sucursal de trabajo a las que les falta el precio de alguna noche, para resolverlas antes de la salida (DEC-RES-094). Solo se mira; de
 * cada fila se pasa a la reserva. La pantalla se lee y el menú se muestra con `estadias.pactar_precio`. Sin textos nuevos. Previene: una reserva sin precio que nadie ve.
 */
const FUENTE = {
  decidio:
    "el dueño, 24/12/2026: quien puede pactar ve la lista de las que faltan (DEC-RES-094); los textos ya los había aprobado en otras pantallas",
  donde:
    "Pedernal-docs: textos ya aprobados de Productos, Emisión, Stock y Reservas; arquitectura/decisiones/registro/DEC-RES-094.json del repositorio de código",
} as const;
const de = (...usos: string[]) => ({ usos, fuente: FUENTE }) as const;
const USO_DEL_MODELO = "modelo de sin precio (modelo-sin-precio.ts)";

export const FICHA_DE_SIN_PRECIO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/reservas/sin-precio/page.tsx",
    "apps/web/ui/plantillas/reservas/PantallaSinPrecio.tsx",
    "apps/web/ui/plantillas/reservas/modelo-sin-precio.ts",
  ],
  rutas: ["/reservas/sin-precio"],
  titulo: "catalogo.precio.sin_precio",
  acceso: "estadias.pactar_precio",
  botones: [],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "catalogo.precio.sin_precio": de("título, fila del menú y pestaña"),
    "reservas.calendario.habitacion": de(USO_DEL_MODELO, "columna"),
    "fiscal.pantalla.config_cert_titular": de(USO_DEL_MODELO, "columna"),
    "stock.accion.entrada": de(USO_DEL_MODELO, "columna"),
    "stock.accion.salida": de(USO_DEL_MODELO, "columna"),
    "reservas.reserva.ver_reserva": de(USO_DEL_MODELO, "paso a la reserva"),
    "catalogo.lista.sin_resultados": de(USO_DEL_MODELO, "sin reservas pendientes"),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
