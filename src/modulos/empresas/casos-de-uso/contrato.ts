import type { fechaDeNegocio } from "../../../primitivas/tiempo/fecha-de-negocio";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { EstadoDeTenant } from "../../../contexto/estados";
import type { TenantId } from "../../../primitivas/identificadores/marca";
import type { Auditoria } from "../../../puertos/auditoria";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { Transacciones } from "../../../puertos/transacciones";
import type { GanchosAlDesactivarSucursal, GanchosDeSucursal } from "../ganchos-de-sucursal";
import type { RepositorioDeEmpresas } from "../persistencia/repositorios";
import type { RepositorioDeSucursales } from "../persistencia/repositorio-de-sucursales";

/**
 * Lo que necesita un caso de uso para saber si la empresa opera: su estado y el de su tenant. El
 * tenant se tipa por su forma y no por el módulo de tenants, que empresas no conoce (R3).
 */
export type LecturaDeEstados = Readonly<{
  empresas: Pick<RepositorioDeEmpresas, "obtener">;
  tenants: Readonly<{
    obtener(id: TenantId): Promise<Readonly<{ estado: EstadoDeTenant }> | null>;
  }>;
}>;

/**
 * Lo que recibe el trabajo de una transacción de sucursales (ADR-004, G5): el repositorio del
 * módulo, la lectura de estados y los puertos de auditoría y autorización. La composición lo arma a
 * partir de la conexión de la transacción; los casos de uso solo ven estas interfaces.
 */
export type TxDeEmpresas = LecturaDeEstados &
  Readonly<{
    sucursales: RepositorioDeSucursales;
    auditoria: Auditoria;
    /** Quién es el actor y qué módulos tiene la empresa, leído dentro de la transacción (sin caché). */
    autorizacion: CargaDeAutorizacion;
  }>;

export type DependenciasDeEmpresas = Readonly<{
  transacciones: Transacciones<TxDeEmpresas>;
  /** El catálogo y la matriz rol → acciones con los que el guard autoriza (los pasa la composición). */
  reglas: ReglasDeEmpresa;
  /** La fecha de negocio (`primitivas/tiempo`), para saber si un corte nuevo cambiaría qué día es hoy (DEC-CAJ-172). La pasa la composición: así empresas, que casi todo importa, no arrastra esa primitiva. */
  fechaDeNegocio?: typeof fechaDeNegocio | undefined;
  /**
   * Lo que nace junto con una sucursal (decisión 165). OBLIGATORIO: la composición lo declara siempre (`[]` si no hay ninguno), para que
   * nadie arme los casos de uso de empresas y olvide registrar «Caja 1» (una sucursal sin caja no puede cobrar); no compila sin él.
   * Los ganchos corren en el orden de la lista y el primer error aborta todo.
   */
  ganchosDeSucursal: GanchosDeSucursal<TxDeEmpresas>;
  /**
   * Lo que se decide antes de desactivar una sucursal (decisión 178: el cierre del día). OBLIGATORIO por la misma razón: sin él, quien arma
   * los casos de uso y se olvida del cierre deja desactivar una sucursal con la jornada en auditoría o con movimiento. `[]` si no hay ninguno.
   */
  ganchosAlDesactivarSucursal: GanchosAlDesactivarSucursal<TxDeEmpresas>;
}>;
