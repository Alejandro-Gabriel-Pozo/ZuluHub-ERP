import type { NivelesDeControl } from "../../../capacidades/controles/niveles";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { Auditoria } from "../../../puertos/auditoria";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { LecturaDeDerechosDeUso } from "../../../puertos/derechos-de-uso";
import type { Transacciones } from "../../../puertos/transacciones";
import type { LecturaDeEstados, RepositorioDeSucursales } from "../../empresas/publico";
import type { RepositoriosDeStock } from "../persistencia/repositorios-de-stock";

/**
 * Lo que recibe el trabajo de una transacción de stock (ADR-004): los repositorios de stock (con el lector del catálogo, que lee en la
 * MISMA transacción), la sucursal (para saber si existe, está abierta y cuál es su jornada), el nivel de los controles, la auditoría y la autorización, y el estado de la empresa y su
 * tenant para decidir si opera. La composición lo arma sobre la conexión de la transacción.
 */
export type TxDeStock = LecturaDeEstados &
  RepositoriosDeStock &
  Readonly<{
    /** `obtener`: la sucursal existe y está abierta; `jornadaDe`: la zona y el corte para decidir si una fecha cae en la jornada vigente; `listarActivas`: a cuáles les falta el depósito «De venta». */
    sucursales: Pick<RepositorioDeSucursales, "obtener" | "jornadaDe" | "listarActivas">;
    /** El nivel vigente de `stock.existencia_negativa`, leído en la misma transacción (la base lo repite en el disparador del renglón). */
    niveles: NivelesDeControl;
    auditoria: Auditoria;
    /** Quién es el actor, qué módulos tiene la empresa y en qué sucursales opera, leído dentro de la transacción (sin caché). */
    autorizacion: CargaDeAutorizacion;
    /** Lo que el plan deja usar (las perillas de pérdida y subcomposiciones de la receta), leído en esta transacción y sin caché. */
    derechos: Pick<LecturaDeDerechosDeUso, "deLaEmpresa">;
  }>;

/**
 * Cuántas cuentas abiertas tienen una línea vigente de este producto, dentro de la transacción de stock (PRO-D1). Stock no conoce las tablas de ventas: la composición, el único lugar donde se tocan los dos módulos, lo
 * cablea con la lectura que ofrece ventas. Sin este puerto (stock sin ventas) no hay cuentas que mirar.
 */
export type CuentasAbiertasConElProducto = (
  tx: TxDeStock,
  contexto: ContextoOperativo,
  productoId: string,
) => Promise<number>;

export type DependenciasDeStock = Readonly<{
  transacciones: Transacciones<TxDeStock>;
  /** Para pedir confirmación al darle stock propio a un plato con cuentas abiertas (PRO-D1). */
  cuentasAbiertas?: CuentasAbiertasConElProducto | undefined;
  /** El catálogo de módulos y la matriz rol → acciones con los que el guard autoriza (los pasa la composición). */
  reglas: ReglasDeEmpresa;
}>;

/** Lo que reciben las consultas: transacciones de solo lectura con la autorización y los repositorios (que solo leen). */
export type TxDeConsultasDeStock = RepositoriosDeStock &
  Readonly<{
    autorizacion: CargaDeAutorizacion;
    /** E6: la jornada de cada sucursal (zona y corte) para decidir lo vencido y lo disponible de los lotes. */
    sucursales: Pick<RepositorioDeSucursales, "jornadaDe">;
    /** La perilla `lotes`: apagada, los formularios no piden lote. */
    derechos: Pick<LecturaDeDerechosDeUso, "deLaEmpresa">;
  }>;

export type DependenciasDeConsultasDeStock = Readonly<{
  transacciones: Transacciones<TxDeConsultasDeStock>;
  reglas: ReglasDeEmpresa;
}>;
