import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import { armarAnonimizacionDePartesEnTx } from "./anonimizacion-de-partes";
import { crearRepositoriosDeCatalogo } from "../modulos/catalogo/publico";
import {
  crearRepositorioDeRoles,
  type IdentidadDb,
  type RepositorioDeRoles,
} from "../modulos/identidad/publico";
import { crearRepositoriosDeComandas } from "../modulos/comandas/publico";
import {
  crearRepositorioDePortales,
  type PortalDb,
  type RepositorioDePortales,
} from "../modulos/portal/publico";
import { crearRepositoriosDeSalon } from "../modulos/salon/publico";
import {
  crearRepositoriosDeClientes,
  type AnonimizacionDePartesEnTx,
} from "../modulos/clientes/publico";
import { crearRepositoriosDeCompras } from "../modulos/compras/publico";
import {
  crearLecturaDelTope,
  crearRepositorioDePuntosDeVenta,
  type FiscalDb,
  type LecturaDelTope,
  type TopesDb,
} from "../modulos/fiscal/publico";
import {
  crearRepositoriosDeVentaSinEmision,
  type LecturaDePuntosDelSistema,
} from "../modulos/venta_sin_emision/publico";
import { crearRepositoriosDeCuentaCorriente } from "../modulos/cuenta_corriente/publico";
import {
  crearLecturaDeHostsPropios,
  type HostsPropiosDb,
  type LecturaDeHostsPropios,
} from "../modulos/marcas/publico";
import { armarTxDeSaldos } from "./libro-de-saldos";
import { crearRepositoriosDeProduccion } from "../modulos/produccion/publico";
import { crearRepositoriosDeStock } from "../modulos/stock/publico";
import { crearRepositoriosDeVentas } from "../modulos/ventas/publico";

/**
 * Lo de los módulos de negocio que lleva la `Tx` compuesta de la puerta de la aplicación (`TxDeApp`): los repositorios de catálogo (E2), ventas (E4)
 * stock (E5), producción (E6), comandas y salón (E7), clientes y compras (E9), cuenta corriente de clientes (CC-1), todos sobre la MISMA conexión de la transacción (así el cierre de una cuenta, que cruza ventas, caja y stock, es una sola
 * transacción). Los nombres de los de stock llevan `DeStock` para no pisar a los de caja; `tipos-tx.test.ts` comprueba que la compuesta contiene la
 * `Tx` angosta de cada módulo. Vive en su archivo para que `conexiones.ts` no pase el tope de líneas; cada módulo nuevo suma el suyo acá.
 */
export type PiezasDeModulosEnTx = ReturnType<typeof crearRepositoriosDeCatalogo> &
  ReturnType<typeof crearRepositoriosDeVentas> &
  ReturnType<typeof crearRepositoriosDeStock> &
  ReturnType<typeof crearRepositoriosDeComandas> &
  ReturnType<typeof crearRepositoriosDeSalon> &
  ReturnType<typeof crearRepositoriosDeClientes> &
  ReturnType<typeof crearRepositoriosDeCompras> &
  ReturnType<typeof crearRepositoriosDeCuentaCorriente> &
  ReturnType<typeof crearRepositoriosDeProduccion> &
  ReturnType<typeof crearRepositoriosDeVentaSinEmision> &
  /** Lo que impide anonimizar una parte (saldo distinto de cero) y las copias que se vacían (`clientes`): sobre la misma conexión. */
  Readonly<{ anonimizacionDePartes: AnonimizacionDePartesEnTx }> &
  /** Los roles propios de la empresa (H4b T4): identidad los usa en sus casos de uso y consultas. */
  Readonly<{ roles: RepositorioDeRoles }> &
  /** El libro de saldos (L1: compras asienta el cargo de la factura en su transacción): sus repositorios; la auditoría ya la trae la `Tx` base. */
  Pick<ReturnType<typeof armarTxDeSaldos>, "asientos" | "imputaciones" | "saldos"> &
  /** El host activo propio de la empresa por superficie (dominio propio): solo lectura; la base deja ver únicamente lo activo de la empresa del contexto (0095). */
  Readonly<{ hostsPropios: LecturaDeHostsPropios }> &
  /** El portal de la vidriera de la empresa (0078): lo usan su caso de uso de guardar y su consulta, sobre la misma conexión (la cuenta de la imagen se anota en esa misma transacción). */
  Readonly<{ portales: RepositorioDePortales }> &
  /** El tope de consumidor final sin identificar (0153; PR-VFCP-TOPE-CF): un dato global de la plataforma que fiscal solo LEE al emitir una factura sin identificar. */
  Readonly<{ topeDeConsumidorFinal: LecturaDelTope }> &
  /** Los puntos de venta ACTIVOS del sistema (CVC-2b; DEC-CVC-014): «Comprobantes de venta cargados» los consulta para no usar un número que ya emite el facturador, sin importar fiscal. */
  Readonly<{ puntosDelSistema: LecturaDePuntosDelSistema }>;

export function armarPiezasDeModulosEnTx(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): PiezasDeModulosEnTx {
  return {
    ...crearRepositoriosDeCatalogo(db),
    roles: crearRepositorioDeRoles(db.withTables<IdentidadDb>()),
    ...crearRepositoriosDeVentas(db),
    ...crearRepositoriosDeStock(db),
    ...crearRepositoriosDeComandas(db),
    ...crearRepositoriosDeSalon(db),
    ...crearRepositoriosDeClientes(db),
    ...crearRepositoriosDeCompras(db),
    ...crearRepositoriosDeCuentaCorriente(db),
    ...crearRepositoriosDeProduccion(db),
    ...crearRepositoriosDeVentaSinEmision(db),
    ...armarAnonimizacionDePartesEnTx(db),
    ...piezasDelLibro(db),
    hostsPropios: crearLecturaDeHostsPropios(db.withTables<HostsPropiosDb>()),
    portales: crearRepositorioDePortales(db.withTables<PortalDb>()),
    topeDeConsumidorFinal: crearLecturaDelTope(db.withTables<TopesDb>()),
    puntosDelSistema: armarLecturaDePuntosDelSistema(db),
  };
}

/** Un punto del sistema ocupa el número solo mientras está ACTIVO; se lee con el repositorio de fiscal, en la misma conexión de la transacción. */
function armarLecturaDePuntosDelSistema(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): LecturaDePuntosDelSistema {
  const puntos = crearRepositorioDePuntosDeVenta(db.withTables<FiscalDb>());
  return {
    async existeActivo(empresa, emisorId, numero) {
      const delEmisor = await puntos.listarDelEmisor(empresa, emisorId as never);
      return delEmisor.some((p) => p.numero === numero && p.estado === "ACTIVO");
    },
  };
}

function piezasDelLibro(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): Pick<ReturnType<typeof armarTxDeSaldos>, "asientos" | "imputaciones" | "saldos"> {
  const { asientos, imputaciones, saldos } = armarTxDeSaldos(db);
  return { asientos, imputaciones, saldos };
}
