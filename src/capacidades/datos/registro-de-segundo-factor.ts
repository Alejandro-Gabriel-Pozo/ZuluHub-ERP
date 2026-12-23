import type { DatoDeConsola } from "./tipos-de-datos";

/**
 * Los datos del segundo factor de la consola de plataforma (ver `registro.ts`). Los carga la persona sobre su propia cuenta (DEC-IDE-013): los códigos se muestran una
 * sola vez y nadie más los ve.
 */

const ALTA = "apps/plataforma/pantallas/alta-segundo-factor.cliente.tsx";
const VENTANA = "apps/plataforma/pantallas/ventana-de-codigo.cliente.tsx";
const VERIFICAR = "apps/plataforma/pantallas/verificar-codigo.cliente.tsx";
const FUENTE =
  "Pedernal-docs 11-especificaciones/h5-p8-autenticacion-de-plataforma.md §2.4, y DEC-IDE-013";

export const DATOS_DE_SEGUNDO_FACTOR = {
  "codigo-de-la-aplicacion": {
    ambito: "PLATAFORMA",
    ficha: "src/capacidades/autenticacion/cuerpos-de-segundo-factor.ts",
    propositos: [
      {
        para: "Código de seis números de la aplicación de autenticación, al configurar el segundo factor y al confirmarlo.",
        fuente: FUENTE,
      },
    ],
    consumidores: [ALTA, VENTANA, VERIFICAR],
    ponerPor: ["LA_PROPIA_PERSONA"],
  },
  "codigo-de-recuperacion": {
    ambito: "PLATAFORMA",
    ficha: "src/capacidades/autenticacion/codigos-de-recuperacion.ts",
    propositos: [
      {
        para: "Código de recuperación de un solo uso, cuando la persona no tiene la aplicación a mano.",
        fuente: FUENTE,
      },
    ],
    consumidores: [VENTANA, VERIFICAR],
    ponerPor: ["LA_PROPIA_PERSONA"],
  },
  "confirmacion-de-codigos-guardados": {
    ambito: "PLATAFORMA",
    ficha: "src/capacidades/autenticacion/codigos-de-recuperacion.ts",
    propositos: [
      {
        para: "La persona confirma que guardó los códigos de recuperación antes de activar el segundo factor.",
        fuente: FUENTE,
      },
    ],
    consumidores: [ALTA],
    ponerPor: ["LA_PROPIA_PERSONA"],
  },
} as const satisfies Readonly<Record<string, DatoDeConsola>>;
