/**
 * LA FICHA DE LA PÁGINA DE PRESENTACIÓN, SUS RUTAS QUE NO EXISTEN Y LA PÁGINA NEUTRA (DDD:174): las ve cualquiera sin sesión. Sus textos están escritos en el código, sin clave en el
 * catálogo: se declaran tal cual, sin inventar fuentes. La comprueba `ficha-de-landing-y-neutra.test.ts`. Previene: una pantalla pública sin declarar.
 */
type FichaPublicaEscrita = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  acceso: Readonly<{ paso: string }>;
  botones: readonly Readonly<{ texto: string; hace: Readonly<{ navega: string }> }>[];
  /** Textos escritos en el código, sin clave ni decisión registrada. */
  textosSinClave: readonly string[];
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

export const FICHA_DE_LANDING_Y_NEUTRA = {
  archivos: [
    "apps/web/app/s/landing/page.tsx",
    "apps/web/app/s/landing/[...ruta]/page.tsx",
    "apps/web/app/s/neutra/page.tsx",
  ],
  rutas: ["/landing", "/landing/[...ruta]", "/neutra"],
  acceso: {
    paso: "público: sin sesión; una ruta que no existe responde «no encontrado» y la neutra no se indexa",
  },
  botones: [{ texto: "Ingresar", hace: { navega: "el ingreso de la aplicación de la marca" } }],
  textosSinClave: [
    "Gestión simple para tu negocio, desde el celular.",
    "No encontrado",
    "La página que buscás no existe.",
  ],
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaPublicaEscrita;
