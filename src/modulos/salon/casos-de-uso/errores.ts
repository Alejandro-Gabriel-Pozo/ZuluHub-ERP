import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { ErrorDePerilla } from "../../../capacidades/planes/derechos";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { ErrorDeComandas } from "../../comandas/publico";
import type { ErrorDeVentas } from "../../ventas/publico";
import type { ErrorDeDivision } from "../../../primitivas/cuentas/division";
import type { ErrorDeCapacidad } from "../dominio/capacidad";
import type { ErrorDeFigura } from "../dominio/figuras";
import type { ErrorDeMesa } from "../dominio/mesa";
import type { ErrorDeUnion } from "../dominio/union";

/**
 * Los errores con nombre de los casos de uso del salón (E7 §3.4). Los de la base (restricciones) se traducen con `ERRORES_DE_SALON_POR_RESTRICCION`;
 * los de ventas, que el salón orquesta, salen tal cual (`ErrorDeVentas`).
 */
export type ErrorDeSalon =
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDeAlcance
  | ErrorDePerilla
  | ErrorDePersistencia
  | ErrorDeMesa
  | ErrorDeFigura
  | ErrorDeCapacidad
  | ErrorDeUnion
  | ErrorDeDivision
  | ErrorDeVentas
  | ErrorDeComandas
  | "IDENTIFICADOR_INVALIDO"
  | "SUCURSAL_NO_ENCONTRADA"
  | "SUCURSAL_INACTIVA"
  | "MESA_ID_EN_USO"
  | "MESA_NO_ENCONTRADA"
  | "MESA_INACTIVA"
  | "NUMERO_DE_MESA_EN_USO"
  | Readonly<{ error: "MESA_SUPERPUESTA"; numeros: readonly number[] }>
  | "VERSION_DESACTUALIZADA"
  | "MESA_CON_CUENTA"
  | "DIVISION_ID_EN_USO"
  | "MESA_UNIDA"
  | "MESA_NO_LIBRE"
  | "MESA_CON_PEDIDO"
  | "CUENTA_NO_ES_DE_MESA"
  | "SUCURSAL_DISTINTA"
  | "HAY_PLATOS_SIN_ENVIAR"
  /** Los platos de la cuenta ya no son los que vio quien la quiere cerrar sin consumo. */
  | "CUENTA_CAMBIO"
  /** La cuenta tiene una parte de un plato compartido: todavía no se cierra sin consumo. */
  | "PLATO_COMPARTIDO"
  | "MESA_DIVIDIDA"
  /** Dos administradores guardaron mesas con casillas que se pisan a la vez: la única de la base dejó pasar a uno. */
  | "MESA_SUPERPUESTA_AL_GUARDAR"
  // Las figuras del plano (0171).
  | "FIGURA_ID_EN_USO"
  | "FIGURA_NO_ENCONTRADA"
  | "FIGURA_INACTIVA"
  | "FIGURA_SUPERPUESTA"
  | "MESA_PISA_UNA_FIGURA"
  | Readonly<{ error: "FIGURA_PISA_UNA_MESA"; numeros: readonly number[] }>
  | "PLANO_PEDIDO_INVALIDO"
  /** Dos guardados a la vez pidieron la misma casilla: la única de la base dejó pasar a uno. */
  | "FIGURA_SUPERPUESTA_AL_GUARDAR"
  /** Una figura y una mesa pidieron la misma casilla a la vez: el cruce de la base dejó pasar a una. */
  | "FIGURA_PISA_UNA_MESA_AL_GUARDAR"
  | "MESA_PISA_UNA_FIGURA_AL_GUARDAR";
