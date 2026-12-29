import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { Transacciones } from "../../../puertos/transacciones";
import type { StockParaPerdidas, TxDeVentas } from "../../ventas/publico";
import type { RepositorioDeAnulaciones } from "../persistencia/repositorio-de-anulaciones";
import type { RepositorioDeEnvios } from "../persistencia/repositorio-de-envios";
import type { RepositorioDeImpresion } from "../persistencia/repositorio-de-impresion";
import type { RepositorioDePrecuentas } from "../persistencia/repositorio-de-precuentas";

/**
 * Lo que recibe el trabajo de una transacción de comandas (ADR-004, G5): todo lo de ventas (cuentas, líneas, jornada, auditoría y autorización: comandas
 * conoce cuentas y líneas por id, no sabe qué es una mesa) más los repositorios de envíos e impresión, armados sobre la MISMA conexión de la transacción.
 * El salón arma su transacción con esto adentro: lo que escribe cada módulo es atómico con lo del otro.
 */
export type TxDeComandas = TxDeVentas &
  Readonly<{
    envios: RepositorioDeEnvios;
    impresion: RepositorioDeImpresion;
    anulacionesPosteriores: RepositorioDeAnulaciones;
    precuentas: RepositorioDePrecuentas;
    /** ¿La cuenta ya se mostró al cliente? Lo responde el salón (0261); comandas solo pregunta. */
    cuentasMostradas: Readonly<{
      estaMostrada(empresa: EmpresaId, cuentaId: string): Promise<boolean>;
    }>;
  }>;

export type DependenciasDeComandas = Readonly<{
  transacciones: Transacciones<TxDeComandas>;
  /** El catálogo y la matriz rol → acciones con los que el guard autoriza (los pasa la composición). */
  reglas: ReglasDeEmpresa;
  /** El puerto de stock, para descontar lo anulado que se perdió; sin él (stock apagado) solo queda el registro. */
  stock?: StockParaPerdidas<TxDeVentas> | undefined;
}>;
