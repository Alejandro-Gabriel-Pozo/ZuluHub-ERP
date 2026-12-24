import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { Auditoria } from "../../../puertos/auditoria";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { Transacciones } from "../../../puertos/transacciones";
import type { LecturaDeEstados } from "../../empresas/publico";
import type { AlmacenDeArchivos } from "../../../puertos/almacen-de-archivos";
import type { DocumentoDePresupuesto, Membrete } from "../dominio/documento";
import type { EmpresaId, SucursalId } from "../../../primitivas/identificadores/marca";
import type { RepositorioDeEmisiones } from "../persistencia/repositorio-de-emisiones";
import type { RepositorioDeReferencias } from "../persistencia/repositorio-de-referencias";
import type { RepositorioDePlantillas } from "../persistencia/repositorio-de-plantillas";
import type { RepositorioDePresupuestos } from "../persistencia/repositorio-de-presupuestos";

/** Lee de donde vive cada dato lo que va en el membrete; la arma la composición sobre la conexión de la transacción. */
export type LecturaDelMembrete = Readonly<{
  leer(empresa: EmpresaId, sucursal: SucursalId, ahora: Date): Promise<Membrete>;
  /** La razón social vigente del emisor principal, o `null`: es la que se propone como titular de la cuenta. */
  razonSocial(empresa: EmpresaId, ahora: Date): Promise<string | null>;
}>;

/** Lo que recibe el trabajo de una transacción de Presupuestos (ADR-004): los casos de uso solo ven estas interfaces. */
export type TxDePresupuestos = LecturaDeEstados &
  Readonly<{
    presupuestos: RepositorioDePresupuestos;
    plantillasDePresupuesto: RepositorioDePlantillas;
    emisionesDePresupuesto: RepositorioDeEmisiones;
    referenciasDePresupuesto: RepositorioDeReferencias;
    membreteDePresupuesto: LecturaDelMembrete;
    auditoria: Auditoria;
    /** Quién es el actor y qué módulos tiene la empresa, leído dentro de la transacción (sin caché). */
    autorizacion: CargaDeAutorizacion;
  }>;

export type DependenciasDePresupuestos = Readonly<{
  transacciones: Transacciones<TxDePresupuestos>;
  /** El catálogo y la matriz rol → acciones con los que el guard autoriza (los pasa la composición). */
  reglas: ReglasDeEmpresa;
  /** El almacén de las imágenes de la plantilla. Sin él no se cargan ni se bajan (cierra: `ALMACEN_NO_DISPONIBLE`). */
  almacen?: AlmacenDeArchivos | undefined;
  /** Dibuja el PDF (lo arma la composición con el adaptador). Sin él no se firma ni se ve el borrador. */
  armarPdf?: ((documento: DocumentoDePresupuesto) => Promise<Uint8Array>) | undefined;
}>;
