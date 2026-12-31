import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { LecturaDeConstancias } from "../../../puertos/auditoria";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { RepositorioDeInterruptores } from "../../empresas/publico";
import type { Transacciones } from "../../../puertos/transacciones";
import type { TicketsPorCobranza } from "../aporte/tickets-por-cobranza";
import type { TxDeLecturaDeLaJornada } from "../aporte/contrato";
import type { RepositorioDeArqueos } from "../persistencia/repositorio-de-arqueos";
import type { RepositorioDeCajas } from "../persistencia/repositorio-de-cajas";
import type { RepositorioDeCajasFuertes } from "../persistencia/repositorio-de-cajas-fuertes";
import type { RepositorioDeCuentasDeCobro } from "../persistencia/repositorio-de-cuentas";
import type { RepositorioDeDiferenciasDeJornada } from "../persistencia/repositorio-de-diferencias-de-jornada";
import type { RepositorioDeMediosDePago } from "../persistencia/repositorio-de-medios";
import type { RepositorioDeCobrosDeLaJornada } from "../persistencia/repositorio-de-cobros-de-la-jornada";
import type { RepositorioDeFotos } from "../persistencia/repositorio-de-fotos";
import type { RepositorioDeLaJornada } from "../persistencia/repositorio-de-la-jornada";
import type { RepositorioDeMovimientos } from "../persistencia/repositorio-de-movimientos";
import type { RepositorioDeMovimientosDeDinero } from "../persistencia/repositorio-de-movimientos-de-dinero";
import type { RepositorioDeSesiones } from "../persistencia/repositorio-de-sesiones";

/**
 * Lo que recibe el trabajo de una consulta (ADR-005): solo métodos de lectura de los repositorios y la carga de autorización. No hay
 * auditoría ni derechos: por tipos, una consulta no escribe. La operación suma las lecturas de sesiones, movimientos y arqueos, y el cierre
 * del día lo que cruza la jornada (con `TxDeLecturaDeLaJornada`, lo mismo que lee el aporte de caja al cierre).
 */
export type TxDeConsultasDeCaja = TxDeLecturaDeLaJornada &
  Readonly<{
    cajas: Pick<RepositorioDeCajas, "listarDeLaSucursal" | "obtener">;
    cajasFuertes: Pick<RepositorioDeCajasFuertes, "listarDeLaSucursal" | "obtener" | "historial">;
    sesiones: Pick<RepositorioDeSesiones, "obtener" | "listar" | "ultimaCerradaDeLaCaja">;
    movimientos: Pick<
      RepositorioDeMovimientos,
      "altasDe" | "esperadoPorLinea" | "pagina" | "obtener"
    >;
    /** Lo devuelto y lo devolvible de una cobranza (la devolución con medio): solo lectura. */
    movimientosDeDinero: Pick<
      RepositorioDeMovimientosDeDinero,
      | "devolvibleDeOrigen"
      | "devueltoDeOrigen"
      | "deDevolucionesDeOrigen"
      | "rubrosDeLaSesion"
      | "ingresosDeLaSesion"
      | "datosDeIngresos"
    >;
    /** Qué ingresos son cobros de una estadía (lo implementa la composición con Reservas): desde Caja no se anulan ni se devuelven. */
    ingresosDeReserva: (
      empresa: EmpresaId,
      ingresoIds: readonly string[],
    ) => Promise<ReadonlySet<string>>;
    /** Qué ingresos respaldan un asiento vigente de cuenta corriente: desde Caja no se anulan ni se devuelven. */
    ingresosConAsientoVigente?:
      | ((empresa: EmpresaId, ingresoIds: readonly string[]) => Promise<ReadonlySet<string>>)
      | undefined;
    arqueos: Pick<RepositorioDeArqueos, "deLaSesion" | "ultimoEfectivoContadoDeLaCaja">;
    mediosDePago: Pick<RepositorioDeMediosDePago, "listar">;
    cuentasDeCobro: Pick<RepositorioDeCuentasDeCobro, "listar">;
    /** El cierre del día de caja (e3b §4.5): lo que cruza las sesiones de la jornada y lo que caja congeló al cerrarla. */
    laJornada: Pick<
      RepositorioDeLaJornada,
      "movimientosManuales" | "totalDeEgresos" | "ajustesPosteriores" | "cobradoPorMedioVigente"
    >;
    cobrosDeLaJornada: RepositorioDeCobrosDeLaJornada;
    /** Las diferencias de jornada cerrada que corrigen la jornada que se mira (solo lectura). */
    diferenciasDeJornada: Pick<RepositorioDeDiferenciasDeJornada, "diferenciasDeUnaJornada">;
    fotos: Pick<RepositorioDeFotos, "lineas" | "origenes">;
    autorizacion: CargaDeAutorizacion;
    /** El conteo ciego (DEC-AUD-015): si está encendido y si ya se confirmó un conteo, antes de mostrar lo esperado. */
    interruptoresDeEmpresa: Pick<RepositorioDeInterruptores, "ultimo">;
    constancias: LecturaDeConstancias;
  }>;

export type DependenciasDeConsultasDeCaja = Readonly<{
  transacciones: Transacciones<TxDeConsultasDeCaja>;
  /** El catálogo y la matriz rol → acciones con los que el guard autoriza (los pasa la composición). */
  reglas: ReglasDeEmpresa;
  /**
   * El total vigente del ticket de cada cobranza (e3b §4.6), que implementa la composición con ventas. Sin él, `conciliacionDeLaJornada`
   * no puede mostrar el cobrado contra el ticket en vivo: no se asume que no hay diferencias.
   */
  tickets: TicketsPorCobranza;
}>;
