import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import {
  importeAJson,
  importeCero,
  sumar,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { esUuidCanonico } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { creditosAbiertos, movimientosDeLasPartes } from "../../saldos_de_partes/publico";
import { creditoAplicable } from "../dominio/cobranza-a-cuenta";
import type { DependenciasDeCobranzaACuenta, TxDeCobranzaACuenta } from "./cobranza-a-cuenta";
import { prepararCaso } from "./comun";
import { DECLARACIONES_DE_CONSULTAS_DE_COBRANZA_A_CUENTA } from "./declaraciones-de-cobranza-a-cuenta";

export type SaldoAFavorDelCliente = Readonly<{
  /** Cada saldo a favor con algo por aplicar (el asiento CREDITO_A_FAVOR del libro), el más antiguo primero. */
  creditos: readonly Readonly<{
    creditoId: string;
    registradoEn: string;
    pendiente: ImporteJson;
  }>[];
  /** Σ de lo pendiente: el «Saldo a favor» de la hoja de cobro. */
  total: ImporteJson;
  /** T1b-2b: lo que está aplicado HOY de cada saldo a favor a cada deuda (neto de lo deshecho), para poder deshacerlo. */
  aplicaciones: readonly Readonly<{ creditoId: string; cargoId: string; importe: ImporteJson }>[];
}>;

/** Cuántos movimientos del libro de UN cliente se leen: por encima se rechaza (nace cerrado) en vez de responder con un libro leído a medias. Lo comparte la composición de «Cobrar un ticket a cuenta». */
export const MOVIMIENTOS_MAXIMOS_DEL_CLIENTE = 5_000;

export type ErrorAlVerSaldoAFavor =
  | "CLIENTE_NO_ENCONTRADO"
  | "CUENTA_DEMASIADO_GRANDE"
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDePersistencia;

/** El saldo a favor y sus aplicaciones vigentes, leídos en la transacción de quien llama (que ya pasó su guard y sabe que el cliente es de la empresa). Lo comparten la consulta y la hoja de «Aplicar». */
export async function leerSaldoAFavor(
  tx: TxDeCobranzaACuenta,
  contexto: ContextoOperativo,
  clienteId: string,
): Promise<Resultado<SaldoAFavorDelCliente, "CUENTA_DEMASIADO_GRANDE">> {
  const abiertos = (await creditosAbiertos(tx, contexto, clienteId, "A_COBRAR")).filter(
    (c) => creditoAplicable(c.clase) && c.pendiente.unidades > 0n,
  );
  abiertos.sort(
    (a, b) =>
      a.registradoEn.getTime() - b.registradoEn.getTime() || a.asientoId.localeCompare(b.asientoId),
  );
  let total = importeCero(ARS);
  for (const c of abiertos) total = sumar(total, c.pendiente);
  // Las aplicaciones vigentes: de cada saldo a favor original (aplicado del todo o no), los pares con algo imputado.
  const libro = await movimientosDeLasPartes(
    tx,
    contexto,
    [clienteId],
    "A_COBRAR",
    MOVIMIENTOS_MAXIMOS_DEL_CLIENTE,
  );
  if (libro.length > MOVIMIENTOS_MAXIMOS_DEL_CLIENTE) return err("CUENTA_DEMASIADO_GRANDE");
  const aplicaciones: { creditoId: string; cargoId: string; importe: ImporteJson }[] = [];
  for (const m of libro) {
    if (m.naturaleza !== "ORIGINAL" || m.anulado || !creditoAplicable(m.clase)) continue;
    for (const par of await tx.imputaciones.paresVigentesDe(contexto.empresaId, m.asientoId)) {
      if (par.saldanteId !== m.asientoId || par.importe.unidades <= 0n) continue;
      aplicaciones.push({
        creditoId: par.saldanteId,
        cargoId: par.saldadoId,
        importe: importeAJson(par.importe),
      });
    }
  }
  return ok({
    creditos: abiertos.map((c) => ({
      creditoId: c.asientoId,
      registradoEn: c.registradoEn.toISOString(),
      pendiente: importeAJson(c.pendiente),
    })),
    total: importeAJson(total),
    aplicaciones,
  });
}

/**
 * El saldo a favor del cliente (T1b-2a, cabecera de «Cobrar a cuenta»; T1b-2b, el diálogo de aplicarlo): solo lo que se puede APLICAR (`creditoAplicable`: la clase CREDITO_A_FAVOR; una SEÑA no
 * entra, DEC-CCL-013). Solo lectura, con la acción de ver la cuenta. Un cliente de otra empresa o inexistente es `CLIENTE_NO_ENCONTRADO` (sin oráculo).
 */
export function armarSaldoAFavorDelCliente<Tx extends TxDeCobranzaACuenta>(
  d: DependenciasDeCobranzaACuenta<Tx>,
) {
  return async function saldoAFavorDelCliente(
    contexto: ContextoOperativo,
    entrada: Readonly<{ clienteId: string }>,
  ): Promise<Resultado<SaldoAFavorDelCliente, ErrorAlVerSaldoAFavor>> {
    if (!esUuidCanonico(entrada.clienteId)) return err("CLIENTE_NO_ENCONTRADO");
    return d.transacciones.ejecutar(
      { contexto, aislamiento: "read committed", soloLectura: true },
      async (
        tx,
      ): Promise<
        Resultado<SaldoAFavorDelCliente, Exclude<ErrorAlVerSaldoAFavor, ErrorDePersistencia>>
      > => {
        const previo = await prepararCaso(
          tx,
          contexto,
          d.reglas,
          DECLARACIONES_DE_CONSULTAS_DE_COBRANZA_A_CUENTA.saldoAFavorDelCliente.accion,
        );
        if (!previo.ok) return previo;
        if ((await tx.partes.obtener(contexto.empresaId, entrada.clienteId)) === null) {
          return err("CLIENTE_NO_ENCONTRADO");
        }
        return leerSaldoAFavor(tx, contexto, entrada.clienteId);
      },
    );
  };
}
