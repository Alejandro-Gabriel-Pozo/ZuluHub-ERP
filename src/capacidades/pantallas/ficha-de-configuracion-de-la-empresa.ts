import type { FichaDePantalla } from "./tipos-de-ficha-de-reservas";

/**
 * LA FICHA DE «CONFIGURACIÓN» de la empresa: lo que el negocio enciende o apaga («Cobro de señas», «Facturar antes de cobrar» y «Arqueo ciego»). Cada función se muestra y se cambia solo con SU acción; lo que el plan no incluye no se puede encender.
 * Previene: un texto que nadie aprobó o una función que se ofrezca sin su permiso.
 */
const FUENTE = {
  decidio:
    "el dueño, 30/12/2026: «Cobro de señas» lo enciende el gerente (DEC-RES-137); los rótulos de la pantalla son SUPUESTO de la sesión (DEC-RES-156)",
  donde: "arquitectura/decisiones/registro/DEC-RES-156.json",
} as const;
const de = (...usos: string[]) => ({ usos, fuente: FUENTE }) as const;

export const FICHA_DE_CONFIGURACION_DE_LA_EMPRESA = {
  archivos: [
    "apps/web/app/s/app/(operacion)/configuracion/page.tsx",
    "apps/web/ui/plantillas/configuracion/PantallaDeConfiguracion.tsx",
    "apps/web/ui/plantillas/configuracion/CambioDeFuncion.cliente.tsx",
    "apps/web/ui/plantillas/configuracion/modelo-de-configuracion.ts",
  ],
  rutas: ["/configuracion"],
  titulo: "configuracion.titulo",
  acceso: "reservas.configurar_cobro_de_senas",
  botones: [
    {
      id: "encender",
      texto: "configuracion.encender",
      hace: { envia: "reservas.configurar_cobro_de_senas" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "apagar",
      texto: "configuracion.apagar",
      hace: { envia: "reservas.configurar_cobro_de_senas" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "configuracion.titulo": de("título y fila del menú"),
    "configuracion.cobro_de_senas": de("nombre de la función"),
    "configuracion.facturar_antes_de_cobrar": de("nombre de la función"),
    "configuracion.conteo_ciego": de("nombre de la función"),
    "configuracion.encendido": de("cómo está"),
    "configuracion.apagado": de("cómo está"),
    "configuracion.encender": de("botón"),
    "configuracion.apagar": de("botón"),
    "error.funcion_no_incluida": de("el plan no la incluye"),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
