import type { DefinicionDeDato } from "./tipos-de-datos";

/** Los datos de «Política de cancelación» (0313) del registro de datos (ver `registro.ts`), en su propio archivo por el largo del de Reservas. */

const PANTALLA_DE_LA_POLITICA = "apps/web/ui/plantillas/reservas/PantallaDeLaPolitica.cliente.tsx";
const DE_CANCELACION = (ficha: string, para: string): DefinicionDeDato => ({
  ficha,
  propositos: [
    {
      para,
      fuente:
        "arquitectura/decisiones/autorizaciones-del-dueno.md A-104 punto 2 (la política de cancelación por tramos) y DEC-RES-152; quién: Gerente y Administrador (o el rol al que se delegue)",
    },
  ],
  consumidores: [PANTALLA_DE_LA_POLITICA],
  ponerPor: ["estadias.configurar_cancelacion"],
  requiere: { modulo: "reservas", estadoDeEmpresa: ["ACTIVE"] },
});
const DOMINIO_DE_CANCELACION = "src/modulos/reservas/dominio/cancelacion.ts";
export const DATOS_DE_LA_POLITICA_DE_CANCELACION = {
  "dias-de-aviso-de-un-tramo-de-cancelacion": DE_CANCELACION(
    DOMINIO_DE_CANCELACION,
    "Con cuántos días de aviso antes de la entrada rige un tramo de la política de cancelación.",
  ),
  "porcentaje-que-se-devuelve-de-un-tramo": DE_CANCELACION(
    DOMINIO_DE_CANCELACION,
    "Qué porcentaje de la seña se devuelve en ese tramo.",
  ),
  "destino-de-lo-no-devuelto-de-un-tramo": DE_CANCELACION(
    DOMINIO_DE_CANCELACION,
    "Qué pasa con lo que no se devuelve: se retiene o queda a favor del cliente.",
  ),
  "texto-de-la-politica-de-cancelacion": DE_CANCELACION(
    "src/primitivas/texto/texto-de-politica-de-cancelacion.ts",
    "El texto que escribe el hotel para mostrarle al huésped su política.",
  ),
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
