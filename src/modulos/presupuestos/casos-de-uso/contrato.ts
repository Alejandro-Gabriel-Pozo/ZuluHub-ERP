import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { Auditoria } from "../../../puertos/auditoria";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { Transacciones } from "../../../puertos/transacciones";
import type { LecturaDeEstados } from "../../empresas/publico";
import type { RepositorioDePresupuestos } from "../persistencia/repositorio-de-presupuestos";

/** Lo que recibe el trabajo de una transacción de Presupuestos (ADR-004): los casos de uso solo ven estas interfaces. */
export type TxDePresupuestos = LecturaDeEstados &
  Readonly<{
    presupuestos: RepositorioDePresupuestos;
    auditoria: Auditoria;
    /** Quién es el actor y qué módulos tiene la empresa, leído dentro de la transacción (sin caché). */
    autorizacion: CargaDeAutorizacion;
  }>;

export type DependenciasDePresupuestos = Readonly<{
  transacciones: Transacciones<TxDePresupuestos>;
  /** El catálogo y la matriz rol → acciones con los que el guard autoriza (los pasa la composición). */
  reglas: ReglasDeEmpresa;
}>;
