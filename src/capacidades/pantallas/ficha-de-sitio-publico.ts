/**
 * LA FICHA DEL SITIO PÚBLICO DE UNA EMPRESA (DDD:174; SUPUESTO, DEC-DOM-003): lo ve cualquiera sin sesión en el dominio propio de la empresa. No tiene textos propios: el
 * encabezado, el título de las sucursales y el texto los escribe el negocio, y el enlace a la carta usa `portal.ver_la_carta`. La comprueba `ficha-del-sitio-publico.test.ts`.
 */
export const FICHA_DE_SITIO_PUBLICO = {
  archivos: ["apps/web/app/s/sitio/page.tsx", "apps/web/app/s/sitio/[...ruta]/page.tsx"],
  rutas: ["/sitio", "/sitio/[...ruta]"],
  acceso: {
    paso: "público: sin sesión; sin publicar, sin dominio activo o sin el módulo responde «no encontrado»",
  },
  textos: ["portal.ver_la_carta"],
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const;
