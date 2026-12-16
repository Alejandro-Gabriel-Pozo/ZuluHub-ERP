import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import {
  importeAJson,
  importeDesdeJson,
  type Importe,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { esUuidCanonico } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { repartirLaCobranza } from "../dominio/cobranza-a-cuenta";
import { cargosParaElReparto } from "./cargos-para-el-reparto";
import type { DependenciasDeCobranzaACuenta, TxDeCobranzaACuenta } from "./cobranza-a-cuenta";
import { prepararCaso } from "./comun";
import { DECLARACIONES_DE_CONSULTAS_DE_COBRANZA_A_CUENTA } from "./declaraciones-de-cobranza-a-cuenta";

export type EntradaDePrevisualizarCobranzaACuenta = Readonly<{
  clienteId: string;
  total: ImporteJson;
}>;

export type VistaPreviaDeLaCobranza = Readonly<{
  /** A qué cargo (el asiento del libro) y cuánto, lo más antiguo primero, con lo que le falta saldar hoy. */
  imputaciones: readonly Readonly<{
    cargoId: string;
    pendiente: ImporteJson;
    seImputa: ImporteJson;
  }>[];
  imputado: ImporteJson;
  aFavor: ImporteJson;
}>;

export type ErrorAlPrevisualizarCobranzaACuenta =
  | "IMPORTE_INVALIDO"
  | "CLIENTE_NO_ENCONTRADO"
  | "DEUDA_FUERA_DE_ALCANCE"
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDePersistencia;

/**
 * La vista previa de una cobranza a cuenta (T1b-2a, pantalla «Cobrar a cuenta»): cómo se repartiría `total` entre las deudas abiertas del cliente HOY y cuánto quedaría a su favor. Solo
 * lectura y con la MISMA lectura y la MISMA regla que el cobro (`cargosParaElReparto` y `repartirLaCobranza`): la pantalla no reparte. Exige la acción de cobrar a cuenta. No promete nada:
 * el cobro vuelve a leer y a repartir en su propia transacción (si alguien cobró en el medio, el resultado lo dice).
 */
export function armarPrevisualizarCobranzaACuenta<Tx extends TxDeCobranzaACuenta>(
  d: DependenciasDeCobranzaACuenta<Tx>,
) {
  return async function previsualizarCobranzaACuenta(
    contexto: ContextoOperativo,
    entrada: EntradaDePrevisualizarCobranzaACuenta,
  ): Promise<Resultado<VistaPreviaDeLaCobranza, ErrorAlPrevisualizarCobranzaACuenta>> {
    let total: Importe;
    try {
      total = importeDesdeJson(entrada.total);
    } catch {
      return err("IMPORTE_INVALIDO");
    }
    if (total.moneda !== ARS || total.unidades <= 0n) return err("IMPORTE_INVALIDO");
    if (!esUuidCanonico(entrada.clienteId)) return err("CLIENTE_NO_ENCONTRADO");
    return d.transacciones.ejecutar(
      { contexto, aislamiento: "read committed", soloLectura: true },
      async (
        tx,
      ): Promise<
        Resultado<
          VistaPreviaDeLaCobranza,
          Exclude<ErrorAlPrevisualizarCobranzaACuenta, ErrorDePersistencia>
        >
      > => {
        const previo = await prepararCaso(
          tx,
          contexto,
          d.reglas,
          DECLARACIONES_DE_CONSULTAS_DE_COBRANZA_A_CUENTA.previsualizarCobranzaACuenta.accion,
        );
        if (!previo.ok) return previo;
        if ((await tx.partes.obtener(contexto.empresaId, entrada.clienteId)) === null) {
          return err("CLIENTE_NO_ENCONTRADO");
        }
        const leidos = await cargosParaElReparto(tx, contexto, entrada.clienteId);
        if (!leidos.ok) return leidos;
        const reparto = repartirLaCobranza(total, leidos.valor.cargos);
        if (!reparto.ok) return reparto;
        const pendientes = new Map(leidos.valor.cargos.map((c) => [c.id, c.pendiente]));
        return ok({
          imputaciones: reparto.valor.imputaciones.map((i) => ({
            cargoId: i.cargoId,
            pendiente: importeAJson(pendientes.get(i.cargoId) ?? i.importe),
            seImputa: importeAJson(i.importe),
          })),
          imputado: importeAJson(reparto.valor.imputado),
          aFavor: importeAJson(reparto.valor.excedente),
        });
      },
    );
  };
}
