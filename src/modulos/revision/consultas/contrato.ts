import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { Transacciones } from "../../../puertos/transacciones";
import type { LecturasParaRevisar } from "../persistencia/lecturas-para-revisar";

/** Lo que recibe la consulta (ADR-005): la lectura y la carga de autorización. No hay auditoría: por tipos, no escribe. */
export type TxDeConsultasDeRevision = Readonly<{
  paraRevisar: LecturasParaRevisar;
  autorizacion: CargaDeAutorizacion;
}>;

export type DependenciasDeConsultasDeRevision = Readonly<{
  transacciones: Transacciones<TxDeConsultasDeRevision>;
  reglas: ReglasDeEmpresa;
}>;
