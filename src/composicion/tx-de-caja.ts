import { crearRepositoriosDeReservas } from "../modulos/reservas/publico";
import { armarFacturacionDeLaCobranza } from "./facturacion-de-la-cobranza";
import { crearLecturaDeDerechosDeUso } from "../adaptadores/postgres/derechos-de-uso";
import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import { CATALOGO_DE_MODULOS } from "../capacidades/modulos/catalogo";
import { CATALOGO_DE_PERILLAS } from "../capacidades/planes/perillas";
import {
  crearConstanciaSinRepetirDePostgres,
  type AuditoriaDb,
} from "../adaptadores/postgres/auditoria";
import type { ConstanciaSinRepetir, LecturaDeConstancias } from "../puertos/auditoria";
import {
  crearRepositorioDeInterruptores,
  type EmpresasDb,
  type RepositorioDeInterruptores,
} from "../modulos/empresas/publico";
import {
  crearRepositorioDeArqueos,
  crearRepositorioDeCajas,
  crearRepositorioDeCajasFuertes,
  crearRepositorioDeCobros,
  crearRepositorioDeCobrosDeLaJornada,
  crearRepositorioDeCorrecciones,
  crearRepositorioDeCuentasDeCobro,
  crearRepositorioDeDeclaraciones,
  crearRepositorioDeDevolucionesDeLaJornada,
  crearRepositorioDeDevolucionesSinNota,
  crearRepositorioDeDiferenciasDeJornada,
  crearRepositorioDeFotos,
  crearRepositorioDeLaJornada,
  crearRepositorioDeMediosDePago,
  crearRepositorioDeMovimientos,
  crearRepositorioDeMovimientosDeDinero,
  crearLecturaDeDevolucionesPorOrigen,
  type LecturaDeDevolucionesPorOrigen,
  crearRepositorioDeSesiones,
  type CajaDb,
  type RepositorioDeArqueos,
  type RepositorioDeCajas,
  type RepositorioDeCajasFuertes,
  type RepositorioDeCobros,
  type RepositorioDeCobrosDeLaJornada,
  type RepositorioDeCorrecciones,
  type RepositorioDeCuentasDeCobro,
  type RepositorioDeDeclaraciones,
  type FacturacionDeLaCobranza,
  type RepositorioDeDevolucionesDeLaJornada,
  type RepositorioDeDevolucionesSinNota,
  type RepositorioDeDiferenciasDeJornada,
  type RepositorioDeFotos,
  type RepositorioDeLaJornada,
  type RepositorioDeMediosDePago,
  type RepositorioDeMovimientos,
  type RepositorioDeMovimientosDeDinero,
  type RepositorioDeSesiones,
  type RubrosParaCaja,
  ORIGEN_DEL_MOVIMIENTO_DE_DINERO,
} from "../modulos/caja/publico";
import { crearRepositoriosDeCompras } from "../modulos/compras/publico";
import { crearRepositorioDeMembresias, type IdentidadDb } from "../modulos/identidad/publico";
import {
  cobrosConVinculoVigente,
  crearRepositoriosDeVentaSinEmision,
} from "../modulos/venta_sin_emision/publico";
import { crearLecturaDePlanes, type PlanesDb } from "../modulos/planes/publico";
import { armarTxDeSaldos } from "./libro-de-saldos";
import type { EmpresaId, PersonaId } from "../primitivas/identificadores/marca";
import type { LecturaDeDerechosDeUso } from "../puertos/derechos-de-uso";

/**
 * Lo de caja (E3) que lleva la `Tx` compuesta de la puerta de la aplicación (`TxDeApp`): sus repositorios de configuración y de operación
 * (sesiones, movimientos y arqueos) y los derechos de uso del plan (el límite de cajas por sucursal), todos sobre la MISMA conexión de la
 * transacción. Vive en su archivo para que `conexiones.ts` no pase el tope de líneas; el cobro suma acá su repositorio.
 */
export type PiezasDeCajaEnTx = Readonly<{
  /** Las constancias que no se repiten (lo contado mientras se cuenta, DEC-CAJ-176). */
  constancias: ConstanciaSinRepetir & LecturaDeConstancias;
  /** El conteo ciego de la caja (DEC-AUD-015). */
  interruptoresDeEmpresa: RepositorioDeInterruptores;
  /** Caja (E3): las cajas, los medios de pago y las cuentas de cobro de la empresa. */
  cajas: RepositorioDeCajas;
  /** La caja fuerte (0215). */
  cajasFuertes: RepositorioDeCajasFuertes;
  mediosDePago: RepositorioDeMediosDePago;
  cuentasDeCobro: RepositorioDeCuentasDeCobro;
  /** Las sesiones de caja, sus movimientos (solo inserción) y el arqueo que nace al cerrar. */
  sesiones: RepositorioDeSesiones;
  movimientos: RepositorioDeMovimientos;
  /** El acto «movimiento de dinero» de la salida de dinero (solo inserción) y la lectura de si una persona es miembro activo de la empresa. */
  movimientosDeDinero: RepositorioDeMovimientosDeDinero;
  devolucionesPorOrigen: LecturaDeDevolucionesPorOrigen;
  /** La «diferencia de jornada cerrada» (solo inserción): corrige una jornada ya cerrada sin tocar ninguna sesión. */
  diferenciasDeJornada: RepositorioDeDiferenciasDeJornada;
  empleados: Readonly<{
    esMiembroActivo(empresa: EmpresaId, persona: PersonaId): Promise<boolean>;
  }>;
  /** Los rubros de gasto de Compras que Caja necesita para imputar una salida (GS-CAJA): existe, es de la empresa y está activo, tomado `FOR SHARE`. */
  rubros: RubrosParaCaja;
  /** El cobro (puerto de cobrar para ventas) y las marcas de tarjeta. */
  cobros: RepositorioDeCobros;
  /** CCB-1 (DEC-CVC-022): qué cobros tienen un vínculo vigente con un comprobante de venta cargado (solo lectura, misma conexión): Caja no anula un cobro vinculado. Caja no importa esas tablas. */
  cobrosConVinculoVigente: (
    empresa: EmpresaId,
    cobroIds: readonly string[],
  ) => Promise<ReadonlySet<string>>;
  /** Solo lectura, para la lista de ingresos de la pantalla: cuáles son cobros de una estadía. */
  ingresosDeReserva: (
    empresa: EmpresaId,
    ingresoIds: readonly string[],
  ) => Promise<ReadonlySet<string>>;
  /** T1b (DEC-CCL-013): qué ingresos de dinero respaldan un asiento vigente del libro de saldos (solo lectura, misma conexión): Caja no los anula ni devuelve por su puerta. */
  ingresosConAsientoVigente: (
    empresa: EmpresaId,
    ingresoIds: readonly string[],
  ) => Promise<ReadonlySet<string>>;
  /** C2 (dueño, 17/12/2026): las devoluciones hechas sin la nota de crédito de un ticket facturado (solo inserción). */
  devolucionesSinNota: RepositorioDeDevolucionesSinNota;
  /** C2: si el ticket de una cobranza está facturado y cuánto tiene acreditado en firme (solo lectura, misma conexión): ventas dice qué comprobantes, fiscal su estado y sus notas. Caja no importa ninguno. */
  facturacionDeLaCobranza: (
    empresa: EmpresaId,
    cobranzaId: string,
  ) => Promise<FacturacionDeLaCobranza | null>;
  arqueos: RepositorioDeArqueos;
  /**
   * El cierre del día (E3, tramo 8): la corrección de medio, las declaraciones y el «conforme general» (solo con la jornada en auditoría), lo
   * que cruza las sesiones de una jornada y la foto que caja congela al cerrarla. Todos sobre la misma conexión que el cierre.
   */
  correcciones: RepositorioDeCorrecciones;
  declaraciones: RepositorioDeDeclaraciones;
  laJornada: RepositorioDeLaJornada;
  /** Lo cobrado y lo devuelto de la jornada (la devolución con medio): solo lectura. */
  devolucionesDeLaJornada: RepositorioDeDevolucionesDeLaJornada;
  cobrosDeLaJornada: RepositorioDeCobrosDeLaJornada;
  fotos: RepositorioDeFotos;
  /** Lo que el plan de la empresa le deja usar (el límite de cajas por sucursal), leído en esta transacción y sin caché. */
  derechos: LecturaDeDerechosDeUso;
}>;

function empleadosDeLaEmpresa(
  membresias: ReturnType<typeof crearRepositorioDeMembresias>,
): PiezasDeCajaEnTx["empleados"] {
  return {
    async esMiembroActivo(empresa, persona) {
      return (await membresias.obtener(empresa, persona))?.activo === true;
    },
  };
}

/**
 * El puerto `RubrosParaCaja` de Caja, con el repositorio de rubros de Compras (dueño de la tabla): Caja no importa Compras, la composición los une. `bloquearCompartido` es `FOR SHARE`: usar un rubro
 * en una salida y desactivarlo a la vez se serializan.
 */
export function rubrosParaCaja(
  repositorio: ReturnType<typeof crearRepositoriosDeCompras>["rubrosDeGasto"],
): RubrosParaCaja {
  return {
    async tomarCompartido(empresa, id) {
      const rubro = await repositorio.bloquearCompartido(empresa, id);
      return rubro === null ? null : { id: rubro.id, activo: rubro.activo };
    },
  };
}

/** Los derechos de uso de la empresa, leídos sobre la conexión de la transacción. */
export function armarDerechosEnTx(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
) {
  return crearLecturaDeDerechosDeUso(crearLecturaDePlanes(db.withTables<PlanesDb>()), {
    catalogoDeModulos: CATALOGO_DE_MODULOS,
    catalogoDePerillas: CATALOGO_DE_PERILLAS,
  });
}

export function armarPiezasDeCajaEnTx(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): PiezasDeCajaEnTx {
  return {
    constancias: crearConstanciaSinRepetirDePostgres(db.withTables<AuditoriaDb>()),
    interruptoresDeEmpresa: crearRepositorioDeInterruptores(db.withTables<EmpresasDb>()),
    cajas: crearRepositorioDeCajas(db.withTables<CajaDb>()),
    cajasFuertes: crearRepositorioDeCajasFuertes(db.withTables<CajaDb>()),
    mediosDePago: crearRepositorioDeMediosDePago(db.withTables<CajaDb>()),
    cuentasDeCobro: crearRepositorioDeCuentasDeCobro(db.withTables<CajaDb>()),
    sesiones: crearRepositorioDeSesiones(db.withTables<CajaDb>()),
    movimientos: crearRepositorioDeMovimientos(db.withTables<CajaDb>()),
    movimientosDeDinero: crearRepositorioDeMovimientosDeDinero(db.withTables<CajaDb>()),
    devolucionesPorOrigen: crearLecturaDeDevolucionesPorOrigen(db.withTables<CajaDb>()),
    diferenciasDeJornada: crearRepositorioDeDiferenciasDeJornada(db.withTables<CajaDb>()),
    empleados: empleadosDeLaEmpresa(crearRepositorioDeMembresias(db.withTables<IdentidadDb>())),
    rubros: rubrosParaCaja(crearRepositoriosDeCompras(db).rubrosDeGasto),
    cobros: crearRepositorioDeCobros(db.withTables<CajaDb>()),
    cobrosConVinculoVigente: (empresa, cobroIds) =>
      cobrosConVinculoVigente(crearRepositoriosDeVentaSinEmision(db), empresa, cobroIds),
    ingresosDeReserva: (empresa, ingresoIds) =>
      crearRepositoriosDeReservas(db).cobrosDeEstadia.ingresosConCobro(empresa, ingresoIds),
    ingresosConAsientoVigente: (empresa, ingresoIds) =>
      armarTxDeSaldos(db).asientos.origenesConAsientoVigente(
        empresa,
        ORIGEN_DEL_MOVIMIENTO_DE_DINERO,
        ingresoIds,
      ),
    devolucionesSinNota: crearRepositorioDeDevolucionesSinNota(db.withTables<CajaDb>()),
    facturacionDeLaCobranza: armarFacturacionDeLaCobranza(db),
    arqueos: crearRepositorioDeArqueos(db.withTables<CajaDb>()),
    correcciones: crearRepositorioDeCorrecciones(db.withTables<CajaDb>()),
    declaraciones: crearRepositorioDeDeclaraciones(db.withTables<CajaDb>()),
    laJornada: crearRepositorioDeLaJornada(db.withTables<CajaDb>()),
    devolucionesDeLaJornada: crearRepositorioDeDevolucionesDeLaJornada(db.withTables<CajaDb>()),
    cobrosDeLaJornada: crearRepositorioDeCobrosDeLaJornada(db.withTables<CajaDb>()),
    fotos: crearRepositorioDeFotos(db.withTables<CajaDb>()),
    derechos: armarDerechosEnTx(db),
  };
}
