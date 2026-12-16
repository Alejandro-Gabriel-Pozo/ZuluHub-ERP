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
import { creditosAbiertos } from "../../saldos_de_partes/publico";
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
}>;

export type ErrorAlVerSaldoAFavor =
  "CLIENTE_NO_ENCONTRADO" | MotivoDeRechazo | EmpresaNoOpera | ErrorDePersistencia;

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
        const abiertos = (
          await creditosAbiertos(tx, contexto, entrada.clienteId, "A_COBRAR")
        ).filter((c) => creditoAplicable(c.clase) && c.pendiente.unidades > 0n);
        abiertos.sort(
          (a, b) =>
            a.registradoEn.getTime() - b.registradoEn.getTime() ||
            a.asientoId.localeCompare(b.asientoId),
        );
        let total = importeCero(ARS);
        for (const c of abiertos) total = sumar(total, c.pendiente);
        return ok({
          creditos: abiertos.map((c) => ({
            creditoId: c.asientoId,
            registradoEn: c.registradoEn.toISOString(),
            pendiente: importeAJson(c.pendiente),
          })),
          total: importeAJson(total),
        });
      },
    );
  };
}
