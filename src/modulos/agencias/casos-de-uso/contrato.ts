import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { Auditoria } from "../../../puertos/auditoria";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { Transacciones } from "../../../puertos/transacciones";
import type { RepositoriosDeClientes } from "../../clientes/publico";
import type { LecturaDeEstados } from "../../empresas/publico";
import type { RepositoriosDeReservas } from "../../reservas/publico";
import type { RepositoriosDeAgencias } from "../persistencia/repositorios-de-agencias";

/** Lo que recibe el trabajo de una transacción de Agencias (ADR-004): los casos de uso solo ven estas interfaces. */
export type TxDeAgencias = LecturaDeEstados &
  RepositoriosDeAgencias &
  Readonly<{
    /** La agencia es un cliente del directorio: se valida con el puerto de `clientes`. */
    partes: RepositoriosDeClientes["partes"];
    /** La habitación reservada y su precio pactado son de `reservas`: Agencias solo los lee y los toma con su candado. */
    estadias: RepositoriosDeReservas["estadias"];
    renglonesPactados: RepositoriosDeReservas["renglonesPactados"];
    auditoria: Auditoria;
    /** Quién es el actor, qué módulos tiene la empresa y a qué sucursales llega, leído dentro de la transacción (sin caché). */
    autorizacion: CargaDeAutorizacion;
  }>;

export type DependenciasDeAgencias = Readonly<{
  transacciones: Transacciones<TxDeAgencias>;
  /** El catálogo y la matriz rol → acciones con los que el guard autoriza (los pasa la composición). */
  reglas: ReglasDeEmpresa;
}>;
