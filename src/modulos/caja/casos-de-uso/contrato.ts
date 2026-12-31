import type { RepositorioDeInterruptores } from "../../empresas/publico";
import type { NivelesDeControl } from "../../../capacidades/controles/niveles";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { Importe } from "../../../primitivas/dinero/importe";
import type { EmpresaId, PersonaId, SucursalId } from "../../../primitivas/identificadores/marca";
import type {
  Auditoria,
  ConstanciaSinRepetir,
  LecturaDeConstancias,
} from "../../../puertos/auditoria";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { LecturaDeDerechosDeUso } from "../../../puertos/derechos-de-uso";
import type { Transacciones } from "../../../puertos/transacciones";
import type { TxDeJornadas } from "../../cierre/publico";
import type { TicketsPorCobranza } from "../aporte/tickets-por-cobranza";
import type {
  LecturaDeEstados,
  LecturaDeSucursalBloqueada,
  RepositorioDeSucursales,
} from "../../empresas/publico";
import type { RepositorioDeArqueos } from "../persistencia/repositorio-de-arqueos";
import type { RepositorioDeCajas } from "../persistencia/repositorio-de-cajas";
import type { RepositorioDeCajasFuertes } from "../persistencia/repositorio-de-cajas-fuertes";
import type { RepositorioDeCobros } from "../persistencia/repositorio-de-cobros";
import type { RepositorioDeCorrecciones } from "../persistencia/repositorio-de-correcciones";
import type { RepositorioDeDeclaraciones } from "../persistencia/repositorio-de-declaraciones";
import type { RepositorioDeCuentasDeCobro } from "../persistencia/repositorio-de-cuentas";
import type { RepositorioDeDevolucionesSinNota } from "../persistencia/repositorio-de-devoluciones-sin-nota";
import type { RepositorioDeDiferenciasDeJornada } from "../persistencia/repositorio-de-diferencias-de-jornada";
import type { RepositorioDeMediosDePago } from "../persistencia/repositorio-de-medios";
import type { RepositorioDeMovimientos } from "../persistencia/repositorio-de-movimientos";
import type { RepositorioDeMovimientosDeDinero } from "../persistencia/repositorio-de-movimientos-de-dinero";
import type { RepositorioDeSesiones } from "../persistencia/repositorio-de-sesiones";
import type { RubrosParaCaja } from "./rubros-para-caja";

/**
 * C2 (dueño, 17/12/2026): lo único que Caja mira de la facturación de un ticket para devolver dinero: si está FACTURADO y cuánto tiene acreditado en firme (notas de crédito AUTORIZADAS) SIN contar lo que esas notas ya asignaron a la cuenta del cliente (C1: una nota no respalda dos cosas). Lo
 * arma la composición con ventas (qué comprobantes facturaron el ticket de la cobranza) y fiscal (su estado y sus notas); Caja no importa ninguno de los dos.
 */
export type FacturacionDeLaCobranza = Readonly<{
  facturado: boolean;
  acreditadoFirme: Importe;
  /** Lo que las notas de crédito ya asignaron a la cuenta del cliente: esa plata no sale además por la caja. */
  puestoAFavor: Importe;
}>;

/**
 * Lo que recibe el trabajo de una transacción de la configuración de caja (ADR-004, G5): los repositorios del módulo, la lectura de
 * estados (la empresa opera), la sucursal leída con `FOR SHARE` (una caja o una cuenta nueva exige que siga existiendo), los derechos
 * de uso (el límite de cajas del plan, leído en esta transacción y sin caché) y los puertos de auditoría y autorización. La operación
 * suma las sesiones, los movimientos y el arqueo, las correcciones de medio y las declaraciones del cierre del día, la jornada de la sucursal (de `cierre`: abrir una sesión la exige abierta) y los datos
 * de jornada de la sucursal (zona y hora de corte, de `empresas`). La composición lo arma a partir de la conexión de la transacción;
 * los casos de uso solo ven estas interfaces. El puerto de cobrar (`cobrar/`) usa esta misma transacción, que es la de ventas.
 */
export type TxDeCaja = LecturaDeEstados &
  TxDeJornadas &
  Readonly<{
    sucursales: Pick<RepositorioDeSucursales, "jornadaDe" | "obtener">;
    sesiones: RepositorioDeSesiones;
    movimientos: RepositorioDeMovimientos;
    /** El acto «movimiento de dinero» (solo inserción): la salida de dinero lo escribe junto con su egreso. */
    movimientosDeDinero: RepositorioDeMovimientosDeDinero;
    /** C2: las devoluciones hechas SIN nota de crédito de un ticket facturado (solo inserción). Sin él (una transacción que no lo trae), devolver un ticket facturado falla cerrado. */
    devolucionesSinNota?: RepositorioDeDevolucionesSinNota | undefined;
    /**
     * C2: ¿el ticket de esa cobranza está facturado y cuánto tiene acreditado en firme? Solo lectura, en esta transacción; lo arma la composición (ventas + fiscal). `null`: no hay cobranza con ese id
     * en la empresa. Sin él (una transacción que no lo trae), devolver dinero falla cerrado: no se sabe si hay factura.
     */
    facturacionDeLaCobranza?:
      | ((empresa: EmpresaId, cobranzaId: string) => Promise<FacturacionDeLaCobranza | null>)
      | undefined;
    /** La «diferencia de jornada cerrada» (solo inserción): corrige una jornada ya cerrada sin tocar ninguna sesión. */
    diferenciasDeJornada: RepositorioDeDiferenciasDeJornada;
    /** El nivel vigente de cada control (permitir, avisar), leído en esta transacción: `caja.salida_sin_identificar`. */
    niveles: NivelesDeControl;
    /** ¿Esa persona es miembro ACTIVO de la empresa? Para que una salida de dinero a un empleado no apunte a una persona ajena. Solo lectura. */
    empleados: Readonly<{
      esMiembroActivo(empresa: EmpresaId, persona: PersonaId): Promise<boolean>;
    }>;
    /** Los rubros de gasto (GS-CAJA): si el de una salida existe en la empresa y está activo, tomado `FOR SHARE`. Lo implementa la composición con Compras; Caja no lo importa. */
    rubros: RubrosParaCaja;
    /** El cobro (puerto de cobrar): su fila con el origen y los datos, y las marcas de tarjeta. */
    cobros: RepositorioDeCobros;
    arqueos: RepositorioDeArqueos;
    /** La corrección de medio de un cobro y las declaraciones de total con su «conforme general»: solo valen con la jornada en auditoría. */
    correcciones: RepositorioDeCorrecciones;
    declaraciones: RepositorioDeDeclaraciones;
    cajas: RepositorioDeCajas;
    /** La caja fuerte (0215): solo inserción; aparte de las cajas. */
    cajasFuertes: RepositorioDeCajasFuertes;
    mediosDePago: RepositorioDeMediosDePago;
    cuentasDeCobro: RepositorioDeCuentasDeCobro;
    sucursalBloqueada: LecturaDeSucursalBloqueada;
    derechos: Pick<LecturaDeDerechosDeUso, "deLaEmpresa">;
    auditoria: Auditoria;
    /** Para lo que la pantalla vuelve a mandar solo (lo contado mientras se cuenta, DEC-CAJ-176). */
    constancias: ConstanciaSinRepetir & LecturaDeConstancias;
    /** El conteo ciego (DEC-AUD-015): si la empresa lo encendió. */
    interruptoresDeEmpresa: Pick<RepositorioDeInterruptores, "ultimo">;
    /** Quién es el actor, qué módulos tiene la empresa y a qué sucursales llega, leído dentro de la transacción (sin caché). */
    autorizacion: CargaDeAutorizacion;
    /**
     * SAL-SRV (D6): ¿la sucursal tiene un servicio ABIERTO? Lo único que caja mira del servicio (lo arma la composición con el repositorio de ventas, dueño de la tabla). Con servicio abierto
     * no se inicia el cierre de la caja. Sin él (una transacción que no lo trae) caja no mira ningún servicio.
     */
    hayServicioAbierto?:
      ((empresa: EmpresaId, sucursal: SucursalId) => Promise<boolean>) | undefined;
    /**
     * VFCP-10: toma el ticket de esa cobranza `FOR UPDATE` hasta el fin de la transacción (`false`: no hay ticket con esa cobranza). Lo arma la composición con el repositorio de ventas, dueño de la
     * tabla; Caja no lo importa. Devolver lo toma ANTES de calcular el tope, así dos devoluciones del mismo ticket se turnan. Sin él, devolver falla cerrado.
     */
    bloquearTicketDeLaCobranza?:
      ((empresa: EmpresaId, cobranzaId: string) => Promise<boolean>) | undefined;
    /**
     * VFCP-9: ¿el ticket de esa cobranza está ANULADO? `null`: no hay ticket con esa cobranza en la empresa. Lo único que caja mira del ticket (lo arma la composición con el repositorio
     * de ventas, dueño de la tabla; Caja no lo importa). Sin él (una transacción que no lo trae), anular una devolución de una cobranza falla cerrado.
     */
    ticketAnuladoDeLaCobranza?:
      ((empresa: EmpresaId, cobranzaId: string) => Promise<boolean | null>) | undefined;
    /**
     * CCB-1 (DEC-CVC-022): de esos cobros, los que tienen un vínculo VIGENTE con un comprobante de venta cargado (sus identificadores en minúscula). Solo lectura: lo arma la composición con la lectura
     * pública de comprobantes cargados; Caja no importa esas tablas. Sin él (una transacción que no lo trae), anular un ingreso de dinero falla cerrado: no se sabe si el cobro sigue vinculado.
     */
    cobrosConVinculoVigente?:
      | ((empresa: EmpresaId, cobroIds: readonly string[]) => Promise<ReadonlySet<string>>)
      | undefined;
    /**
     * T1b (DEC-CCL-013): de esos ingresos de dinero, los que respaldan un asiento VIGENTE del libro de saldos (una cobranza a cuenta del cliente). Solo lectura: lo arma la composición con la
     * lectura pública del libro; Caja no importa esas tablas. Caja no anula ni devuelve por su puerta un ingreso así (solo Cuenta corriente, espejando las dos cosas). Sin él, falla cerrado.
     */
    ingresosConAsientoVigente?:
      | ((empresa: EmpresaId, ingresoIds: readonly string[]) => Promise<ReadonlySet<string>>)
      | undefined;
  }>;

export type DependenciasDeCaja = Readonly<{
  transacciones: Transacciones<TxDeCaja>;
  /** El catálogo y la matriz rol → acciones con los que el guard autoriza (los pasa la composición). */
  reglas: ReglasDeEmpresa;
  /** El total vigente del ticket de cada cobranza (lo implementa la composición con ventas): lo usa la exportación de la caja del día. Sin él, falla cerrado. */
  tickets?: TicketsPorCobranza | undefined;
}>;
