import { importeATexto, importeDesdeTexto, sumar } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { huellaDeComando } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { importeInverso, laNocheSePuedePasar } from "../dominio/precio-pactado";
import type { Cuenta } from "../persistencia/repositorio-de-cuenta";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { Renglon } from "../persistencia/repositorio-de-precio";
import type { TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { estadiaBloqueada } from "./estadias";

/**
 * Lo de la cuenta de la estadía que se hace DENTRO de una transacción ya abierta. El orden de bloqueo es SIEMPRE la cuenta y después la estadía.
 */

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

/** Toma la cuenta principal (si la hay) y después la estadía, con su sucursal en el alcance. */
export async function bloquearCuentaYEstadia(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadiaId: string,
): Promise<R<Readonly<{ estadia: Estadia; cuenta: Cuenta | null }>>> {
  const vista = await tx.cuentasDeEstadia.principalDe(contexto.empresaId, estadiaId);
  if (vista !== null) await tx.cuentasDeEstadia.bloquear(contexto.empresaId, vista.id);
  const actual = await estadiaBloqueada(tx, contexto, estadiaId);
  if (!actual.ok) return actual;
  // Se vuelve a leer con la estadía tomada: abrir la cuenta a la vez espera por ella.
  const cuenta = await tx.cuentasDeEstadia.principalDe(contexto.empresaId, estadiaId);
  return ok({ estadia: actual.valor, cuenta });
}

/** Marca los renglones como pasados a la cuenta (con la clave de la operación, si la hay) y crea un cargo por cada uno, en la misma transacción. */
export async function cargarLasNochesEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  dato: Readonly<{
    cuenta: Cuenta;
    estadia: Estadia;
    renglones: readonly Renglon[];
    liquidacionId?: string;
    huella?: string;
  }>,
): Promise<R<string>> {
  if (dato.cuenta.estado !== "ABIERTO") return err("CUENTA_CERRADA");
  const ids = dato.renglones.map((r) => r.id);
  const liquidacionId = await tx.cuentasDeEstadia.insertarLiquidacion(contexto.empresaId, {
    ...(dato.liquidacionId === undefined ? {} : { id: dato.liquidacionId }),
    sucursalId: dato.estadia.sucursalId,
    cuentaId: dato.cuenta.id,
    estadiaId: dato.estadia.id,
    huella: dato.huella ?? huellaDeComando("RECARGAR", [dato.estadia.id], [ids]),
    hechaPor: persona,
    hechaEn: contexto.ahora,
  });
  if (liquidacionId === undefined) return err("CLAVE_REUTILIZADA");
  const marcados = await tx.cuentasDeEstadia.marcarRenglones(
    contexto.empresaId,
    dato.estadia.id,
    ids,
    liquidacionId,
  );
  if (marcados !== ids.length) return err("NOCHE_YA_PASADA");
  for (const r of dato.renglones) {
    await tx.cuentasDeEstadia.insertarCargo(contexto.empresaId, {
      sucursalId: dato.estadia.sucursalId,
      cuentaId: dato.cuenta.id,
      estadiaId: dato.estadia.id,
      renglonId: r.id,
      productoId: r.productoId,
      ticketId: null,
      origen: r.noDormidaPorPactoId === null ? "NOCHE_LIQUIDADA" : "NOCHE_NO_DORMIDA",
      importe: r.importe,
      cargadoPor: persona,
      cargadoEn: contexto.ahora,
      anulaCargoId: null,
    });
  }
  return ok(liquidacionId);
}

/** El contraasiento de cada noche ya pasada que se ajusta o se quita: un cargo inverso, y el original queda anulado por él. */
export async function anularLosCargosEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  cuenta: Cuenta,
  estadia: Estadia,
  renglones: readonly Renglon[],
): Promise<R<null>> {
  if (cuenta.estado !== "ABIERTO") return err("CUENTA_CERRADA");
  for (const r of renglones) {
    const cargo = await tx.cuentasDeEstadia.cargoVivoDe(contexto.empresaId, r.id);
    // Un renglón pasado tiene su cargo (lo impone la base); si no está, es un estado imposible y no se confirma nada.
    if (cargo === null) throw new Error("una noche pasada a la cuenta no tiene cargo vivo");
    const inverso = await tx.cuentasDeEstadia.insertarCargo(contexto.empresaId, {
      sucursalId: estadia.sucursalId,
      cuentaId: cuenta.id,
      estadiaId: estadia.id,
      renglonId: r.id,
      productoId: cargo.productoId,
      ticketId: null,
      origen: cargo.origen,
      importe: importeInverso(cargo.importe),
      cargadoPor: persona,
      cargadoEn: contexto.ahora,
      anulaCargoId: cargo.id,
    });
    if (!(await tx.cuentasDeEstadia.marcarAnulado(contexto.empresaId, cargo.id, inverso))) {
      return err("VERSION_DESACTUALIZADA");
    }
  }
  return ok(null);
}

/**
 * EL SALDO de una estadía: lo que ya está en su cuenta más las noches pactadas que todavía no se pasaron (todavía no hay cobros que restar). Suma exacta en pesos; la única que la calcula.
 */
export function saldoDeLaEstadia(
  enLaCuenta: string,
  sinPasar: readonly Readonly<{ importe: string }>[],
): string {
  return importeATexto(
    sinPasar.reduce(
      (total, r) => sumar(total, importeDesdeTexto(ARS, r.importe)),
      importeDesdeTexto(ARS, enLaCuenta),
    ),
  );
}

/**
 * ¿Este renglón se puede pasar HOY a la cuenta? Solo de una estadía en casa o finalizada, y solo noches que una salida anticipada ya no puede sacar. La usan el pase y la pantalla de la cuenta.
 */
export function elRenglonSePuedePasar(
  renglon: Readonly<{ noche: string; noDormidaPorPactoId: string | null }>,
  estadia: Readonly<{ estado: string; entrada: string }>,
  hoy: string,
): boolean {
  if (estadia.estado !== "EN_CASA" && estadia.estado !== "FINALIZADA") return false;
  return laNocheSePuedePasar(renglon.noche, hoy, estadia.entrada, {
    noDormida: renglon.noDormidaPorPactoId !== null,
    finalizada: estadia.estado === "FINALIZADA",
  });
}
