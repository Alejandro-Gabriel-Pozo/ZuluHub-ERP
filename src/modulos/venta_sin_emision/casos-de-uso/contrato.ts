import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { Auditoria } from "../../../puertos/auditoria";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { Transacciones } from "../../../puertos/transacciones";
import type { LecturaDeEstados } from "../../empresas/publico";
import type { RepositorioDeConceptos } from "../persistencia/repositorio-de-conceptos";
import type { RepositorioDePuntosExternos } from "../persistencia/repositorio-de-puntos";

/**
 * Lo que recibe el trabajo de una transacción de «Comprobantes de venta cargados» (ADR-004, G5): los repositorios de los puntos de venta externos y de los conceptos, la lectura de
 * estados (la empresa opera), la auditoría y la autorización. La composición lo arma a partir de la conexión de la transacción; los casos de uso solo ven estas interfaces.
 */
export type TxDeVentaSinEmision = LecturaDeEstados &
  Readonly<{
    puntosExternos: RepositorioDePuntosExternos;
    conceptosDeVentaCargada: RepositorioDeConceptos;
    puntosDelSistema: LecturaDePuntosDelSistema;
    auditoria: Auditoria;
    /** Quién es el actor y qué módulos tiene la empresa, leído dentro de la transacción (sin caché). */
    autorizacion: CargaDeAutorizacion;
  }>;

/**
 * Lo que este módulo necesita saber de los puntos de venta del SISTEMA (los que emite el facturador) para no dar de alta ni reactivar un punto externo con un número que ya usa uno
 * (DEC-CVC-014, «emitido o externo, nunca los dos»). Este módulo NO importa fiscal (§1b del brief): lo arma la composición, que ve los dos `publico.ts`, sobre la MISMA conexión de la
 * transacción. Solo cuenta los puntos ACTIVOS del sistema (un punto del sistema desactivado no bloquea el número).
 */
export type LecturaDePuntosDelSistema = Readonly<{
  existeActivo(empresa: EmpresaId, emisorId: string, numero: number): Promise<boolean>;
}>;

export type DependenciasDeVentaSinEmision = Readonly<{
  transacciones: Transacciones<TxDeVentaSinEmision>;
  /** El catálogo y la matriz rol → acciones con los que el guard autoriza (los pasa la composición). */
  reglas: ReglasDeEmpresa;
}>;
