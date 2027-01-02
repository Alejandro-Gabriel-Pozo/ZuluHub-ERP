import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { Auditoria } from "../../../puertos/auditoria";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { Transacciones } from "../../../puertos/transacciones";
import type { LecturasDeCatalogo } from "../../catalogo/publico";
import type { RepositoriosDeClientes } from "../../clientes/publico";
import type { LecturaDeEstados } from "../../empresas/publico";
import type { RepositorioDeAbonos } from "../persistencia/repositorio-de-abonos";

/** Lo que recibe el trabajo de una transacción de Abonos (ADR-004): los casos de uso solo ven estas interfaces. */
export type TxDeAbonos = LecturaDeEstados &
  Readonly<{
    abonos: RepositorioDeAbonos;
    /** El cliente del abono se valida con el puerto de `clientes`. */
    partes: RepositoriosDeClientes["partes"];
    /** El plan del abono es un producto del catálogo. */
    productos: LecturasDeCatalogo["productos"];
    /** El precio vigente del plan en la sucursal (el mismo lector que usa la venta). */
    precios: Pick<LecturasDeCatalogo["precios"], "vigente">;
    auditoria: Auditoria;
    /** Quién es el actor, qué módulos tiene la empresa y a qué sucursales llega, leído dentro de la transacción (sin caché). */
    autorizacion: CargaDeAutorizacion;
  }>;

export type DependenciasDeAbonos = Readonly<{
  transacciones: Transacciones<TxDeAbonos>;
  /** El catálogo y la matriz rol → acciones con los que el guard autoriza (los pasa la composición). */
  reglas: ReglasDeEmpresa;
}>;
