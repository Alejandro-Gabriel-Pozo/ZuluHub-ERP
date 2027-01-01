import type { EleccionDeTickets } from "../../../primitivas/cuentas/eleccion-de-tickets";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { EmpresaId, SucursalId } from "../../../primitivas/identificadores/marca";
import type { Auditoria } from "../../../puertos/auditoria";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { Transacciones } from "../../../puertos/transacciones";
import type { LecturaDeEstados } from "../../empresas/publico";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDeVentaSinEmision } from "./errores";
import type { RepositorioDeComprobantesCargados } from "../persistencia/repositorio-de-comprobantes";
import type { LecturasDeComprobantes } from "../persistencia/lecturas-de-comprobantes";
import type { LecturasDeControles } from "../persistencia/lecturas-de-controles";
import type { LecturasParaCargar } from "../persistencia/lecturas-para-cargar";
import type { RepositorioDeImportaciones } from "../persistencia/repositorio-de-importaciones";
import type { RepositorioDeVinculos } from "../persistencia/repositorio-de-vinculos";
import type { RepositorioDeConceptos } from "../persistencia/repositorio-de-conceptos";
import type { RepositorioDePuntosExternos } from "../persistencia/repositorio-de-puntos";

export type ErrorDelCargo =
  | MotivoDeRechazo
  | Extract<
      ErrorDeVentaSinEmision,
      | "CLIENTE_SIN_CUENTA_HABILITADA"
      | "CUENTA_SUSPENDIDA"
      | "CARGO_CON_COBRANZAS"
      | "CARGO_NO_ASENTADO"
      | "SUCURSAL_FUERA_DE_ALCANCE"
      | "FALTA_ELEGIR_TICKETS"
      | "TICKET_NO_DISPONIBLE"
      | "FACTURA_MENOR_QUE_TICKETS"
    >;

/** Un ticket que se puede incluir: lo que se muestra para elegir. El importe es texto decimal (la deuda que ya generó). */
export type TicketParaIncluir = Readonly<{
  id: string;
  numero: number;
  fecha: string;
  importe: string;
}>;

/**
 * Lo que la cuenta corriente hace con un comprobante cargado. Este módulo NO la importa: lo arma la composición. Las dos se llaman con el comprobante ya tomado, dentro de su transacción: si devuelven
 * error, no queda nada de lo que se estaba haciendo.
 */
export type CuentaDelComprobante = Readonly<{
  /** Una FACTURA registrada «a cuenta» y con cliente deja su cargo, si la empresa tiene encendido el cargo de facturas y la fecha entra en su corte. Lo demás no hace nada. */
  alQuedarRegistrado(
    contexto: ContextoOperativo,
    comprobante: Readonly<{
      id: string;
      clase: string;
      aCuenta: boolean;
      clienteId: string | null;
      total: string;
      sucursalId: string;
      fechaDelComprobante: string;
      fechaDeVencimientoDePago: string | null;
    }>,
    tickets: EleccionDeTickets | null,
  ): Promise<Resultado<null, ErrorDelCargo>>;
  /**
   * Los tickets a cuenta sin facturar que una factura de ese cliente, sucursal y fecha podría incluir. Vacía si el cargo no corre (perilla apagada o antes del corte): no hay qué preguntar.
   * `exceptoComprobanteId`: al corregir, los del comprobante que se reemplaza cuentan como disponibles.
   */
  ticketsParaIncluir(
    contexto: ContextoOperativo,
    pedido: Readonly<{
      clienteId: string;
      sucursalId: string;
      fecha: string;
      exceptoComprobanteId: string | null;
    }>,
  ): Promise<readonly TicketParaIncluir[]>;
  /** Si la factura está asentada en la cuenta corriente del cliente: entonces se cobra por ahí y no lleva cobros de caja. */
  estaEnLaCuenta(contexto: ContextoOperativo, comprobanteId: string): Promise<boolean>;
  /** Los tickets que ese comprobante incluye hoy. */
  ticketsIncluidos(contexto: ContextoOperativo, comprobanteId: string): Promise<readonly string[]>;
  /** Revierte el cargo, si lo hubo. */
  alAnular(
    contexto: ContextoOperativo,
    comprobanteId: string,
  ): Promise<Resultado<null, ErrorDelCargo>>;
}>;

/**
 * Lo que recibe el trabajo de una transacción de «Comprobantes de venta cargados» (ADR-004, G5): los repositorios de los puntos de venta externos y de los conceptos, la lectura de
 * estados (la empresa opera), la auditoría y la autorización. La composición lo arma a partir de la conexión de la transacción; los casos de uso solo ven estas interfaces.
 */
export type TxDeVentaSinEmision = LecturaDeEstados &
  Readonly<{
    puntosExternos: RepositorioDePuntosExternos;
    conceptosDeVentaCargada: RepositorioDeConceptos;
    comprobantesCargados: RepositorioDeComprobantesCargados;
    vinculosDeCobros: RepositorioDeVinculos;
    /** La venta cuyo cobro se vincula vuelve a deber lo que las notas de crédito le habían bajado: lo arma la composición sobre la MISMA transacción. */
    deudaDeLasVentas: DeudaDeLasVentasVinculadas;
    /** Las importaciones de comprobantes de ARCA y sus lotes (CVC-7b). */
    importaciones: RepositorioDeImportaciones;
    /** Solo lectura: los controles de huecos, de facturas sin cobro vinculado, de diferencias contra la caja y de cobros para vincular (CVC-4a-2). */
    lecturasDeControles: LecturasDeControles;
    /** Solo lectura: la lista y el detalle de los comprobantes cargados (CVC-3b-1). */
    lecturasDeComprobantes: LecturasDeComprobantes;
    /** Solo lectura: lo que alimenta el formulario de carga manual (CVC-3c-1). */
    lecturasParaCargar: LecturasParaCargar;
    /** Las sucursales de la empresa, abiertas y cerradas (las del módulo de empresas: la composición pasa su repositorio, que ya cumple esto): de ellas y del alcance sale la UNA sucursal en la que se mira la lista. */
    sucursales: Readonly<{
      listar(
        empresa: EmpresaId,
      ): Promise<readonly Readonly<{ id: SucursalId; nombre: string; activa: boolean }>[]>;
    }>;
    puntosDelSistema: LecturaDePuntosDelSistema;
    letrasDelEmisor: LecturaDeLetrasDelEmisor;
    emisoresDeLaEmpresa: LecturaDeEmisores;
    controlDelTope: ControlDelTopeDeConsumidorFinal;
    /** El cargo de una factura «a cuenta» en la cuenta corriente del cliente y su reversa (0242): lo arma la composición sobre la MISMA transacción. */
    cuentaDelComprobante: CuentaDelComprobante;
    auditoria: Auditoria;
    /** Quién es el actor y qué módulos tiene la empresa, leído dentro de la transacción (sin caché). */
    autorizacion: CargaDeAutorizacion;
  }>;

/** Lo que vincular un cobro de ticket le hace a la cuenta del cliente. Este módulo no importa ventas ni cuenta corriente. */
export type DeudaDeLasVentasVinculadas = Readonly<{
  /** ANTES de vincular: toma los tickets de esos cobros y la ficha de sus clientes; devuelve los tickets a cuenta. */
  tomar(contexto: ContextoOperativo, cobroIds: readonly string[]): Promise<readonly string[]>;
  /** DESPUÉS de vincular, con lo que devolvió `tomar`. Repetirlo no duplica nada. */
  reabrir(contexto: ContextoOperativo, tickets: readonly string[]): Promise<void>;
}>;

/**
 * Lo que este módulo necesita saber de los puntos de venta del SISTEMA (los que emite el facturador) para no dar de alta ni reactivar un punto externo con un número que ya usa uno
 * (DEC-CVC-014, «emitido o externo, nunca los dos»). Este módulo NO importa fiscal (§1b del brief): lo arma la composición, que ve los dos `publico.ts`, sobre la MISMA conexión de la
 * transacción. Solo cuenta los puntos ACTIVOS del sistema (un punto del sistema desactivado no bloquea el número).
 */
export type LecturaDePuntosDelSistema = Readonly<{
  existeActivo(empresa: EmpresaId, emisorId: string, numero: number): Promise<boolean>;
}>;

/**
 * Qué letras puede emitir el emisor en una fecha (su condición frente al IVA confirmada y vigente ese día): responsable inscripto A y B; monotributo y exento, C. La regla vive en fiscal (una
 * sola vez) y la arma la composición; `null` si el emisor no tiene datos fiscales confirmados vigentes a esa fecha (quien llama FALLA CERRADO: no supone ninguna letra).
 */
export type LecturaDeLetrasDelEmisor = Readonly<{
  letrasPermitidas(
    empresa: EmpresaId,
    emisorId: string,
    fecha: string,
  ): Promise<readonly ("A" | "B" | "C")[] | null>;
}>;

/**
 * El control del tope de la factura a consumidor final sin identificar (RG 5700/2025; versión vigente a la FECHA DEL COMPROBANTE): la regla de comparación vive en fiscal y la arma la
 * composición. `SIN_TOPE`: ninguna versión rige esa fecha (quien llama FALLA CERRADO: no asume «sin tope»). Solo se consulta para una factura sin cliente ni documento del receptor.
 */
export type ControlDelTopeDeConsumidorFinal = Readonly<{
  evaluar(
    fecha: string,
    totalEnCentavos: bigint,
  ): Promise<"PERMITIDO" | "HAY_QUE_IDENTIFICAR" | "SIN_TOPE">;
}>;

/**
 * Los emisores (CUIT) de la empresa para elegir en el alta de un punto de venta externo: solo lectura de lo que fiscal ya guarda (este módulo NO importa fiscal: lo arma la composición sobre la MISMA transacción).
 * El primero es el principal. Cada uno trae solo su identificador, su CUIT, si es el principal y si está activo.
 */
export type LecturaDeEmisores = Readonly<{
  listar(
    empresa: EmpresaId,
  ): Promise<
    readonly Readonly<{ id: string; cuit: string; esPrincipal: boolean; activo: boolean }>[]
  >;
}>;

export type DependenciasDeVentaSinEmision = Readonly<{
  transacciones: Transacciones<TxDeVentaSinEmision>;
  /** El catálogo y la matriz rol → acciones con los que el guard autoriza (los pasa la composición). */
  reglas: ReglasDeEmpresa;
}>;
