import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { LecturaDeDerechosDeUso } from "../../../puertos/derechos-de-uso";
import type { Transacciones } from "../../../puertos/transacciones";
import type { RepositorioDeEnvios } from "../../comandas/publico";
import type { LecturaDeEstados } from "../../empresas/publico";
import type { RepositorioDeCuentas, TxDeConsultasDeVentas } from "../../ventas/publico";
import type { RepositorioDeCierresSinConsumo } from "../persistencia/repositorio-de-cierres-sin-consumo";
import type { RepositorioDeFiguras } from "../persistencia/repositorio-de-figuras";
import type { RepositorioDeMesas } from "../persistencia/repositorio-de-mesas";
import type { RepositorioDeOcupaciones } from "../persistencia/repositorio-de-ocupaciones";
import type { RepositorioDeUnionesYDivisiones } from "../persistencia/repositorio-de-uniones-y-divisiones";

/** Lo que recibe el trabajo de una consulta del salón (ADR-005): solo lecturas y la carga de autorización. Por tipos, una consulta no escribe. */
export type TxDeConsultasDeSalon = TxDeConsultasDeVentas &
  LecturaDeEstados &
  Readonly<{
    mesas: Pick<RepositorioDeMesas, "listar" | "obtener" | "obtenerVarias">;
    figuras: Pick<RepositorioDeFiguras, "listarActivas">;
    ocupaciones: Pick<RepositorioDeOcupaciones, "obtener" | "obtenerVarias">;
    unionesYDivisiones: Pick<
      RepositorioDeUnionesYDivisiones,
      | "reservasDeUnion"
      | "divisionesPorMadres"
      | "partesDeDivision"
      | "divisionPorMadre"
      | "divisionPorHija"
      | "unionPorOrigen"
      | "lineasUnidas"
    >;
    envios: Pick<RepositorioDeEnvios, "filasDeCuenta" | "resumenPorCuentas">;
    cuentas: Pick<
      RepositorioDeCuentas,
      "obtener" | "lineasDeCuenta" | "abiertasPorAnclas" | "abiertaPorAncla" | "partesCompartidas"
    >;
    cierresSinConsumo: Pick<RepositorioDeCierresSinConsumo, "porDiaYPersona">;
    autorizacion: CargaDeAutorizacion;
    /** La perilla `salon` del plan (el salón es un extra de pago). */
    derechos: Pick<LecturaDeDerechosDeUso, "deLaEmpresa">;
  }>;

export type DependenciasDeConsultasDeSalon = Readonly<{
  transacciones: Transacciones<TxDeConsultasDeSalon>;
  reglas: ReglasDeEmpresa;
}>;
