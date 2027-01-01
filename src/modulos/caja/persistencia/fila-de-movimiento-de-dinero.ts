import type {
  CategoriaDeSalida,
  SentidoDeMovimientoDeDinero,
} from "../dominio/movimiento-de-dinero";
import type { OrigenDevoluble } from "../dominio/devolucion";

/** Una fila de `movimiento_de_dinero` como la leen las lecturas de su repositorio. */
export type Fila = Readonly<{
  id: string;
  sucursal_id: string;
  sesion_id: string;
  sentido: SentidoDeMovimientoDeDinero;
  importe: string;
  categoria: CategoriaDeSalida | null;
  concepto: string | null;
  motivo: string | null;
  tercero_nombre: string | null;
  tercero_persona_id: string | null;
  referencia: string | null;
  devuelve_a: string | null;
  devuelve_origen_tipo: OrigenDevoluble | null;
  devuelve_origen_id: string | null;
  devolucion_id: string | null;
  movimiento_id: string | null;
  rubro_id: string | null;
  sucursal_imputada_id: string | null;
  clave: string;
  huella: string;
  registrado_en: Date;
  registrado_por: string;
}>;
