import type { LecturaDeDevolucionesPorOrigen } from "../../caja/publico";
import type { RepositorioDeTickets } from "../persistencia/repositorio-de-tickets";
import type { RepositorioDeInterruptores } from "../../empresas/publico";
import type { HabitacionDelTicket } from "../casos-de-uso/puertos-de-habitacion";
import type { MesaDelTicket } from "../casos-de-uso/puertos-de-mesa";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { LecturaDeDerechosDeUso } from "../../../puertos/derechos-de-uso";
import type { Transacciones } from "../../../puertos/transacciones";
import type { TxDeLecturaDeCaja } from "../../caja/publico";
import type { LecturasDeCatalogo } from "../../catalogo/publico";
import type { RepositoriosDeClientes } from "../../clientes/publico";
import type { LecturaDeEstados } from "../../empresas/publico";
import type { LecturasDeVentas } from "../persistencia/repositorio-de-lecturas";
import type { FacturadorDeTickets } from "../casos-de-uso/puertos-de-facturacion";
import type { RepositorioDeDocumentos } from "../persistencia/repositorio-de-documentos";
import type { RepositorioDeCuentas } from "../persistencia/repositorio-de-cuentas";
import type { RepositorioDeServicios } from "../persistencia/repositorio-de-servicios";
import type { SaldadoDeVentas } from "../casos-de-uso/saldado-del-ticket";

/** Lo que recibe el trabajo de una consulta (ADR-005): solo lecturas y la carga de autorización. Por tipos, una consulta no escribe. */
export type TxDeConsultasDeVentas = LecturasDeCatalogo &
  LecturaDeEstados &
  TxDeLecturaDeCaja &
  Readonly<{
    lecturasDeVentas: LecturasDeVentas;
    cuentas: Pick<RepositorioDeCuentas, "obtener" | "lineasDeCuenta" | "partesCompartidas">;
    /** El servicio abierto de la sucursal (0119). */
    servicios: Pick<
      RepositorioDeServicios,
      "abiertoDeLaSucursal" | "obtener" | "listar" | "ticketsDelServicio" | "totalCobrado"
    >;
    /** El puntero ticket → comprobante (E1, 0029): qué tickets ya tienen documento. */
    documentos: Pick<RepositorioDeDocumentos, "vigentesDe" | "delTickets">;
    /** Las cobranzas de los tickets a cuenta y cuáles tienen devolución: con una, no se factura de nuevo. */
    tickets: Pick<RepositorioDeTickets, "cobranzasDeCuentaDeLosTickets">;
    devolucionesPorOrigen: LecturaDeDevolucionesPorOrigen;
    /** Con qué se saldó la venta cargada a la cuenta (solo lectura). */
    saldadoDeVentas: SaldadoDeVentas;
    /** Lo que el negocio encendió o apagó en «Configuración» (solo lectura). */
    interruptoresDeEmpresa: Pick<RepositorioDeInterruptores, "ultimo">;
    /** Si de una cobranza falta la nota de crédito (lo arma la composición con caja y fiscal). */
    notaDeCreditoPendiente: (empresa: EmpresaId, cobranzaId: string) => Promise<boolean>;
    /**
     * De qué tickets hay un cobro vinculado a un comprobante de venta cargado afuera y vigente (CVC-4a; DEC-CVC-002): esos tickets NO están pendientes de facturar. La arma la composición con el módulo de
     * comprobantes cargados (ventas no lo importa); al anular el comprobante o desvincular el cobro, el ticket vuelve solo.
     */
    ticketsConComprobanteCargado: Readonly<{
      deLosTickets(empresa: EmpresaId, ticketIds: readonly string[]): Promise<ReadonlySet<string>>;
    }>;
    /** Solo para mostrar el nombre del cliente cargado al ticket (`nombresParaMostrar`). */
    partes: RepositoriosDeClientes["partes"];
    autorizacion: CargaDeAutorizacion;
    /** Los derechos del plan de la empresa (la perilla `facturar_antes_de_cobrar`), leídos en esta transacción y sin caché. */
    derechos: Pick<LecturaDeDerechosDeUso, "deLaEmpresa">;
  }>;

export type DependenciasDeConsultasDeVentas = Readonly<{
  transacciones: Transacciones<TxDeConsultasDeVentas>;
  reglas: ReglasDeEmpresa;
  /** Quien dice si un comprobante sigue valiendo (lo arma la composición con fiscal): lo necesita «Pendientes de facturar» para tickets ya facturados. */
  facturador?: FacturadorDeTickets<never, TxDeConsultasDeVentas> | undefined;
  /** La habitación de un ticket cargado (DEC-RES-101), para su papel. Sin ella el papel sale sin esas líneas. */
  habitacionDelTicket?: HabitacionDelTicket<TxDeConsultasDeVentas> | undefined;
  /** La mesa de un ticket, para avisar antes de anular. Sin ella la ficha sale sin ese dato. */
  mesaDelTicket?: MesaDelTicket<TxDeConsultasDeVentas> | undefined;
}>;
