import type { ClaveAccion, ClaveModulo } from "../modulos/catalogo";
import type { ClavePerilla } from "./perillas";

/**
 * SUMAR UNA OPCIÓN A «CONFIGURACIÓN» es una fila acá (más su permiso y su texto, que el compilador pide): la pantalla, el menú y el aviso de «falta el permiso» salen de esta lista.
 *
 * Las funciones que enciende el propio negocio desde su configuración, con la acción que pide cambiarla (DEC-RES-137). Las que además dependen del plan llevan su `perilla`: rigen si el plan las incluye Y están
 * encendidas; con `perilla: null` no dependen del plan. Sin fila vale `porDefecto`, que declara cada una. Sus claves son parte de la lista cerrada de la política de alta de `interruptor_de_empresa`: sumar una
 * que no esté ahí es una migración que la amplíe.
 */
export const INTERRUPTORES_DEL_NEGOCIO = {
  // Encendido sin tocarlo: las empresas que ya cobraban señas siguen igual (DEC-RES-155).
  cobro_de_senas: {
    modulo: "reservas",
    accion: "reservas.configurar_cobro_de_senas",
    porDefecto: true,
    perilla: "cobro_de_senas",
  },
  // «Facturar antes de cobrar» (DEC-FIS-097): encendida de fábrica; rige solo si además el plan la incluye. Apagarla no toca la venta a cuenta impaga (A-78, cita 3).
  facturar_antes_de_cobrar: {
    modulo: "ventas",
    accion: "ventas.configurar",
    porDefecto: true,
    perilla: "facturar_antes_de_cobrar",
  },
  // Arqueo ciego de la caja (DEC-AUD-015): apagado hasta que el negocio lo encienda.
  conteo_ciego: { modulo: "caja", accion: "caja.configurar", porDefecto: false, perilla: null },
  // Limpieza de habitaciones (dueño, 01/01/2027): apagada hasta que el plan la incluya Y el gerente la encienda. Sin el plan y apagada no se ofrece ni se muestra: el hotel no ve nada.
  limpieza_de_habitaciones: {
    modulo: "reservas",
    accion: "reservas.configurar_limpieza",
    porDefecto: false,
    perilla: "limpieza_de_habitaciones",
  },
} as const satisfies Record<
  string,
  Readonly<{
    modulo: ClaveModulo;
    accion: ClaveAccion;
    porDefecto: boolean;
    perilla: ClavePerilla | null;
  }>
>;

/**
 * Las funciones que, sin estar en el plan (y apagadas), NO se muestran en ningún lado: ni su fila de Configuración ni sus permisos en el editor de Roles. Las demás se muestran cerradas.
 */
export const OCULTAS_SIN_PLAN: Readonly<
  Partial<Record<keyof typeof INTERRUPTORES_DEL_NEGOCIO, readonly ClaveAccion[]>>
> = {
  limpieza_de_habitaciones: ["habitaciones.marcar_limpieza", "reservas.configurar_limpieza"],
};

/**
 * Funciones que todavía no están completas: nadie las puede encender, configurar ni dar su permiso, aunque el plan las incluya. La limpieza sale de acá cuando estén el ensuciado al
 * registrar la salida y la pantalla para marcar habitaciones listas: encenderla antes dejaría el candado de entrada sin forma de destrabarlo.
 */
export const EN_CONSTRUCCION: ReadonlySet<string> = new Set(["limpieza_de_habitaciones"]);

export type ClaveDeInterruptor = keyof typeof INTERRUPTORES_DEL_NEGOCIO;

export const CLAVES_DE_INTERRUPTOR = Object.keys(INTERRUPTORES_DEL_NEGOCIO) as ClaveDeInterruptor[];

export const esInterruptorDelNegocio = (clave: string): clave is ClaveDeInterruptor =>
  Object.hasOwn(INTERRUPTORES_DEL_NEGOCIO, clave);
