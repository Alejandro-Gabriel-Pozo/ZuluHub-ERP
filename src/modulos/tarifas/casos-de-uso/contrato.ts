import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { Auditoria } from "../../../puertos/auditoria";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { Transacciones } from "../../../puertos/transacciones";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { LecturaDeEstados } from "../../empresas/publico";
import type { RepositorioDeTarifas } from "../persistencia/repositorio-de-tarifas";

/** A qué tipo de la empresa corresponde cada tipo de habitación de una sucursal. */
export type AsignacionDeTipo = Readonly<{
  categoriaId: string;
  sucursalId: string;
  tipoDeEmpresaId: string | null;
  activa: boolean;
}>;

/** Puerto: lo implementa `reservas` y lo arma la composición (`tarifas` no importa `reservas`). */
export type TiposPorSucursal = Readonly<{
  /** Los tipos de esas sucursales, tomados `FOR SHARE`: reasignarlos a la vez espera. */
  bloquearAsignaciones(
    empresa: EmpresaId,
    sucursales: readonly string[],
  ): Promise<readonly AsignacionDeTipo[]>;
}>;

/**
 * Lo que recibe el trabajo de una transacción de Tarifas (ADR-004, G5): el repositorio de las tarifas, la lectura de estados (la empresa opera), la auditoría y la autorización. La
 * composición lo arma a partir de la conexión de la transacción; los casos de uso solo ven estas interfaces. `tarifas` no importa `reservas`: el tipo de habitación lo referencia la base
 * por clave foránea compuesta (empresa y sucursal), y el producto, el catálogo.
 */
export type TxDeTarifas = LecturaDeEstados &
  Readonly<{
    tarifas: RepositorioDeTarifas;
    tiposPorSucursal: TiposPorSucursal;
    auditoria: Auditoria;
    /** Quién es el actor y qué módulos tiene la empresa, leído dentro de la transacción (sin caché). */
    autorizacion: CargaDeAutorizacion;
  }>;

export type DependenciasDeTarifas = Readonly<{
  transacciones: Transacciones<TxDeTarifas>;
  /** El catálogo y la matriz rol → acciones con los que el guard autoriza (los pasa la composición). */
  reglas: ReglasDeEmpresa;
}>;
