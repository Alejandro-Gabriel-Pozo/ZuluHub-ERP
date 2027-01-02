import type { FichaDePantalla } from "./tipos-de-ficha-de-reservas";

/**
 * La ficha de «Grupos de sucursales» (DEC-CAT-100; plan de Brief 4 con el OK de Diseño 2). Se llega desde «Tarifas» (enlace con dos sucursales abiertas o más); no tiene fila de menú.
 * La gestión exige `sucursales.editar` y la lista `sucursales.ver` (módulo Administración); su atajo al vincular, `tarifas.editar`. Los textos son SUPUESTO (DEC-CAT-102).
 */
const DELEGADA = {
  decidio:
    "el dueño, por la delegación de textos del 15/11/2026 (DDD:173); etiquetas SUPUESTO pendientes de aceptación (DEC-CAT-102)",
  donde: "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md, fila 173",
} as const;

const de = (...usos: string[]) => ({ usos, fuente: DELEGADA }) as const;

export const FICHA_DE_GRUPOS_DE_SUCURSALES = {
  archivos: [
    "apps/web/app/s/app/(operacion)/reservas/tarifas/grupos/page.tsx",
    "apps/web/app/s/app/acciones-de-grupos.ts",
    "apps/web/servidor/grupos-de-sucursales.ts",
    "apps/web/ui/plantillas/reservas/PantallaDeGrupos.tsx",
    "apps/web/ui/plantillas/reservas/VentanasDeGrupos.cliente.tsx",
    "apps/web/ui/plantillas/reservas/modelo-de-grupos.ts",
    "src/composicion/grupos-de-sucursales-web.ts",
    "src/composicion/entradas-de-grupos.ts",
  ],
  rutas: ["/reservas/tarifas/grupos"],
  titulo: "reservas.grupos.titulo",
  acceso: "sucursales.ver",
  botones: [
    {
      id: "nuevo",
      texto: "reservas.grupos.nuevo",
      hace: { envia: "sucursales.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "editar",
      texto: "reservas.grupos.editar",
      hace: { envia: "sucursales.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "dar-de-baja",
      texto: "reservas.grupos.dar_de_baja",
      hace: { envia: "sucursales.editar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "reservas.error.grupo_sucursal_cerrada": de("respuesta del servidor"),
    "reservas.error.grupo_maximo": de("pantalla de grupos y ventana de vincular"),
    "reservas.grupos.sin_acceso_una": de("pantalla de grupos y ventana de vincular"),
    "reservas.grupos.titulo": de("pantalla de grupos y ventana de vincular"),
    "reservas.grupos.nuevo": de("pantalla de grupos y ventana de vincular"),
    "reservas.grupos.editar": de("pantalla de grupos y ventana de vincular"),
    "reservas.grupos.dar_de_baja": de("pantalla de grupos y ventana de vincular"),
    "reservas.grupos.nombre": de("pantalla de grupos y ventana de vincular"),
    "reservas.grupos.vacio": de("pantalla de grupos y ventana de vincular"),
    "reservas.grupos.no_cambian": de("pantalla de grupos y ventana de vincular"),
    "reservas.grupos.sin_acceso": de("pantalla de grupos y ventana de vincular"),
    "reservas.grupos.ajenas": de("pantalla de grupos y ventana de vincular"),
    "reservas.grupos.marcar": de("pantalla de grupos y ventana de vincular"),
    "reservas.grupos.marcadas": de("pantalla de grupos y ventana de vincular"),
    "reservas.grupos.ya_vinculada": de("pantalla de grupos y ventana de vincular"),
    "reservas.grupos.cerrada": de("pantalla de grupos y ventana de vincular"),
    "reservas.grupos.nada_que_marcar": de("pantalla de grupos y ventana de vincular"),
    "reservas.grupos.desmarca": de("pantalla de grupos y ventana de vincular"),
    "reservas.error.grupo_ya_existe": de("pantalla de grupos y ventana de vincular"),
    "reservas.error.grupo_cambio": de("pantalla de grupos y ventana de vincular"),
    "reservas.error.grupo_falta_el_nombre": de("pantalla de grupos y ventana de vincular"),
    "reservas.error.grupo_nombre": de("pantalla de grupos y ventana de vincular"),
    "reservas.error.grupo_minimo": de("pantalla de grupos y ventana de vincular"),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
