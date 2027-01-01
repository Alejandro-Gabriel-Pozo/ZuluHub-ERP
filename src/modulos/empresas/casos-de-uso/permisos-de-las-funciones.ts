import type {
  ClaveDeInterruptor,
  INTERRUPTORES_DEL_NEGOCIO,
} from "../../../capacidades/planes/interruptores-del-negocio";

/**
 * El permiso que «cambiar interruptor» exige según la función (`configuracion/configuracion.ts`). El tipo obliga a que coincida, función por función, con `INTERRUPTORES_DEL_NEGOCIO` (de donde lo toman el menú y
 * la pantalla): no se pueden separar sin que deje de compilar. Está acá para que la regla «acción → caso de uso» vea que cada uno se usa.
 */
export const PERMISOS_DE_LAS_FUNCIONES: Readonly<{
  [K in ClaveDeInterruptor]: Readonly<{ accion: (typeof INTERRUPTORES_DEL_NEGOCIO)[K]["accion"] }>;
}> = {
  cobro_de_senas: { accion: "reservas.configurar_cobro_de_senas" },
  facturar_antes_de_cobrar: { accion: "ventas.configurar" },
  conteo_ciego: { accion: "caja.configurar" },
  limpieza_de_habitaciones: { accion: "reservas.configurar_limpieza" },
};
