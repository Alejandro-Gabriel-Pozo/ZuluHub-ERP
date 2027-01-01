import type { EmpresaId } from "../primitivas/identificadores/marca";
import type { TxDeApp } from "./conexiones";

/**
 * LA LECTURA EN LOTE DEL FOLIO para una tanda de estadías («Cuentas abiertas»): trae de una vez lo que `estadoDelFolioEnTx` le pide a la base de cada una y le entrega una transacción que contesta con eso. La
 * REGLA no se toca ni se repite: es la misma función, sobre los mismos datos. Lo que no se precargó se lee como siempre (una lectura de más, nunca un dato distinto). Vale para UNA transacción de solo
 * lectura: ahí lo leído no cambia. Previene: once consultas por cada estadía ya cerrada.
 */
export async function txConElFolioPrecargado(
  tx: TxDeApp,
  empresaId: EmpresaId,
  estadiaIds: readonly string[],
): Promise<TxDeApp> {
  // De a una: la transacción no admite consultas a la vez.
  const estadias = porClave(await tx.estadias.porIds(empresaId, estadiaIds), (e) => e.id);
  const cuentas = await tx.cuentasDeEstadia.principalesDe(empresaId, estadiaIds);
  const idsDeCuentas = [...cuentas.values()].map((c) => c.id);
  const sumas = await tx.cuentasDeEstadia.sumasDeLosCargos(empresaId, idsDeCuentas);
  const renglones = await tx.renglonesPactados.vigentesDe(empresaId, estadiaIds);
  const cobros = await tx.cobrosDeEstadia.deLasEstadias(empresaId, estadiaIds);
  const devoluciones = await tx.cobrosDeEstadia.devolucionesDeLasEstadias(empresaId, estadiaIds);
  const resoluciones = await tx.cobrosDeEstadia.resolucionesDeLasEstadias(empresaId, estadiaIds);
  const movimientos = porClave(
    await tx.movimientosDeDinero.obtenerVarios(empresaId, [
      ...cobros.map((c) => c.ingresoId),
      ...devoluciones.map((d) => d.movimientoDeDineroId),
    ]),
    (m) => m.id,
  );
  const comprobantes = await tx.facturacionDeEstadia.comprobantesVigentesDe(empresaId, estadiaIds);
  const todos = [...comprobantes.values()].flat();
  // Las que NO son a cuenta no pueden sumar deuda: no hace falta preguntar por cada una.
  const sinDeuda = new Set<string>(todos);
  const leidas =
    todos.length === 0 ? [] : await tx.lecturasDeFacturasParaCargar.deLasFacturas(empresaId, todos);
  for (const f of leidas) if (f.aCuenta !== null) sinDeuda.delete(f.id);

  const precargadas = new Set(estadiaIds);
  const idsConCuenta = new Set(idsDeCuentas);
  /** Lo precargado si es de esta empresa y de la tanda; si no, la lectura de siempre. */
  const leida = <T>(
    empresa: EmpresaId,
    esta: boolean,
    precargado: () => T,
    leer: () => Promise<T>,
  ): Promise<T> => (empresa === empresaId && esta ? Promise.resolve(precargado()) : leer());
  const de = <T extends Readonly<{ estadiaId: string }>>(filas: readonly T[], id: string) =>
    filas.filter((f) => f.estadiaId === id);
  const aCuenta = (ids: readonly string[]) => ids.filter((id) => !sinDeuda.has(id));

  return {
    ...tx,
    estadias: {
      ...tx.estadias,
      porId: (e, id) =>
        leida(
          e,
          estadias.has(id),
          () => estadias.get(id) ?? null,
          () => tx.estadias.porId(e, id),
        ),
    },
    cuentasDeEstadia: {
      ...tx.cuentasDeEstadia,
      principalDe: (e, id) =>
        leida(
          e,
          precargadas.has(id),
          () => cuentas.get(id) ?? null,
          () => tx.cuentasDeEstadia.principalDe(e, id),
        ),
      sumaDeLosCargos: (e, id) =>
        leida(
          e,
          idsConCuenta.has(id),
          () => sumas.get(id) ?? "0.00",
          () => tx.cuentasDeEstadia.sumaDeLosCargos(e, id),
        ),
    },
    renglonesPactados: {
      ...tx.renglonesPactados,
      vigentes: (e, id) =>
        leida(
          e,
          precargadas.has(id),
          () => renglones.get(id) ?? [],
          () => tx.renglonesPactados.vigentes(e, id),
        ),
    },
    cobrosDeEstadia: {
      ...tx.cobrosDeEstadia,
      deLaEstadia: (e, id) =>
        leida(
          e,
          precargadas.has(id),
          () => de(cobros, id),
          () => tx.cobrosDeEstadia.deLaEstadia(e, id),
        ),
      devolucionesDeLaEstadia: (e, id) =>
        leida(
          e,
          precargadas.has(id),
          () => de(devoluciones, id),
          () => tx.cobrosDeEstadia.devolucionesDeLaEstadia(e, id),
        ),
      resolucionesDeLaEstadia: (e, id) =>
        leida(
          e,
          precargadas.has(id),
          () => de(resoluciones, id),
          () => tx.cobrosDeEstadia.resolucionesDeLaEstadia(e, id),
        ),
    },
    movimientosDeDinero: {
      ...tx.movimientosDeDinero,
      obtener: (e, id) =>
        leida(
          e,
          movimientos.has(id),
          () => movimientos.get(id) ?? null,
          () => tx.movimientosDeDinero.obtener(e, id),
        ),
    },
    facturacionDeEstadia: {
      ...tx.facturacionDeEstadia,
      comprobantesVigentes: (e, id) =>
        leida(
          e,
          precargadas.has(id),
          () => comprobantes.get(id) ?? [],
          () => tx.facturacionDeEstadia.comprobantesVigentes(e, id),
        ),
    },
    facturasEnCuenta: {
      // Lo que cada seña cubre hoy de una factura se lee como siempre: es plata y es la misma lectura que usa el cobro.
      ...tx.facturasEnCuenta,
      queSumanDeuda: (contexto, ids) => tx.facturasEnCuenta.queSumanDeuda(contexto, aCuenta(ids)),
      lasQueSumanDeuda: (contexto, ids) =>
        tx.facturasEnCuenta.lasQueSumanDeuda(contexto, aCuenta(ids)),
    },
  };
}

const porClave = <T>(filas: readonly T[], clave: (f: T) => string): ReadonlyMap<string, T> =>
  new Map(filas.map((f) => [clave(f), f]));
