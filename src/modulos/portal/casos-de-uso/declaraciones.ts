import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO = "test/integracion/portal-casos-de-uso.test.ts";
const ARCHIVO_DEL_SITIO = "test/integracion/sitio-casos-de-uso.test.ts";

/**
 * Los casos de uso del portal de la vidriera y la acción que cada uno exige al guard (cruce X1 de ADR-003), con cómo se repite sin duplicar (ADR-015 §4) y la prueba que lo
 * fija. Además de la acción, `guardarPortalDeLaVidriera` exige alcance sobre TODAS las sucursales (el portal es de toda la empresa): lo decide el servidor.
 */
export const DECLARACIONES = {
  guardarPortalDeLaVidriera: {
    accion: "vidrieras.administrar_portal",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO,
        it: "P-1: guardarPortalDeLaVidriera con el mismo id dos veces deja UN portal, un solo código y una entrada de auditoría; la segunda es yaExistia",
      },
    },
  },
  guardarSitio: {
    accion: "vidrieras.administrar_portal",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DEL_SITIO,
        it: "S-1: guardarSitio con el mismo id dos veces deja UN sitio sin publicar y una entrada de auditoría; la segunda es yaExistia",
      },
    },
  },
  publicarSitio: {
    accion: "vidrieras.administrar_portal",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DEL_SITIO,
        it: "S-4: publicarSitio dos veces cambia y audita una sola vez",
      },
    },
  },
  mostrarAlojamiento: {
    accion: "vidrieras.administrar_portal",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DEL_SITIO,
        it: "S-8: mostrarAlojamiento dos veces cambia y audita una sola vez",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
