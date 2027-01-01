import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { importeAJson, type ImporteJson } from "../../../primitivas/dinero/importe";
import { esUuidCanonico } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { CLASE_DE_LA_SENA, movimientosDeLasPartes } from "../../saldos_de_partes/publico";
import { CLASE_DEL_CARGO_DE_FACTURA } from "../dominio/cargo-de-factura";
import { CLASE_DE_LA_NOTA_DE_CREDITO_DE_VENTA } from "../dominio/nota-de-credito-de-venta";
import { asientoVisible } from "./cargos-para-el-reparto";
import { prepararCaso } from "./comun";
import { DECLARACIONES_DE_SENAS_APLICADAS } from "./declaraciones-de-cobranza-a-cuenta";
import type { TxDeDeshacerSena } from "./deshacer-sena-aplicada";
import type { DependenciasDeCobranzaACuenta } from "./cobranza-a-cuenta";
import type { ApoyoDeLaCompensacion, DocumentoDeUnCargo } from "./puertos-de-compensacion";
import { MOVIMIENTOS_MAXIMOS_DEL_CLIENTE } from "./saldo-a-favor-del-cliente";

export type SenaAplicadaDelCliente = Readonly<{
  senaId: string;
  cargoId: string;
  /** Lo que la seña cubre hoy de esa factura. */
  importe: ImporteJson;
  /** La fecha de negocio de la seña. */
  fecha: string;
  /** La factura que la seña cubre; `null` si no se puede nombrar. */
  factura: DocumentoDeUnCargo | null;
  /** Con una nota de crédito aplicada a la factura no se deshace (lo vuelve a decidir el servidor al deshacer). */
  conNotaDeCredito: boolean;
}>;

export type ErrorAlVerSenasAplicadas =
  | "CUENTA_DEMASIADO_GRANDE"
  | "CLIENTE_NO_ENCONTRADO"
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDePersistencia;

export type DependenciasDeSenasAplicadas<Tx extends TxDeDeshacerSena> =
  DependenciasDeCobranzaACuenta<Tx> & Readonly<{ apoyo: ApoyoDeLaCompensacion<Tx> }>;

/**
 * Las señas aplicadas hoy a facturas en cuenta de un cliente, para poder deshacerlas. Con la acción de VER la cuenta (DEC-CCL-058: sin ella no se muestra el detalle de lo cobrado) y solo lo de las
 * sucursales que ve quien la pide: tienen que verse la seña Y la factura. Solo lectura, en una sola foto.
 */
export function armarSenasAplicadasDelCliente<Tx extends TxDeDeshacerSena>(
  d: DependenciasDeSenasAplicadas<Tx>,
) {
  return async function senasAplicadasDelCliente(
    contexto: ContextoOperativo,
    entrada: Readonly<{ clienteId: string }>,
  ): Promise<Resultado<readonly SenaAplicadaDelCliente[], ErrorAlVerSenasAplicadas>> {
    const { clienteId } = entrada;
    if (!esUuidCanonico(clienteId)) return err("CLIENTE_NO_ENCONTRADO");
    return d.transacciones.ejecutar(
      { contexto, aislamiento: "serializable", soloLectura: true },
      async (
        tx,
      ): Promise<
        Resultado<
          readonly SenaAplicadaDelCliente[],
          Exclude<ErrorAlVerSenasAplicadas, ErrorDePersistencia>
        >
      > => {
        const previo = await prepararCaso(
          tx,
          contexto,
          d.reglas,
          DECLARACIONES_DE_SENAS_APLICADAS.senasAplicadasDelCliente.accion,
        );
        if (!previo.ok) return previo;
        const empresa = contexto.empresaId;
        if ((await tx.partes.obtener(empresa, clienteId)) === null) {
          return err("CLIENTE_NO_ENCONTRADO");
        }
        const libro = await movimientosDeLasPartes(
          tx,
          contexto,
          [clienteId],
          "A_COBRAR",
          MOVIMIENTOS_MAXIMOS_DEL_CLIENTE,
        );
        if (libro.length > MOVIMIENTOS_MAXIMOS_DEL_CLIENTE) return err("CUENTA_DEMASIADO_GRANDE");
        const pares = [];
        for (const m of libro) {
          if (m.clase !== CLASE_DE_LA_SENA || m.naturaleza !== "ORIGINAL" || m.anulado) continue;
          for (const par of await tx.imputaciones.paresVigentesDe(empresa, m.asientoId)) {
            if (par.saldanteId !== m.asientoId || par.importe.unidades <= 0n) continue;
            const cargo = await tx.asientos.obtener(empresa, par.saldadoId);
            if (cargo === null || cargo.clase !== CLASE_DEL_CARGO_DE_FACTURA) continue;
            if (
              !(await asientoVisible(tx, contexto, m.asientoId)) ||
              !(await asientoVisible(tx, contexto, cargo.id))
            ) {
              continue;
            }
            const sena = await tx.asientos.obtener(empresa, m.asientoId);
            if (sena !== null) pares.push({ sena, cargo, importe: par.importe });
          }
        }
        // Sin señas aplicadas no hay nada que nombrar: no se lee fiscal ni ventas.
        if (pares.length === 0) return ok([]);
        const documentos = await d.apoyo.documentosDeLosCargos(
          tx,
          empresa,
          pares.map(({ cargo }) => ({
            asientoId: cargo.id,
            origenTipo: cargo.origenTipo,
            origenId: cargo.origenId,
          })),
        );
        const salida: SenaAplicadaDelCliente[] = [];
        for (const { sena, cargo, importe } of pares) {
          const coberturas = await tx.historialDeCargos.delCargo(empresa, cargo.id);
          salida.push({
            senaId: sena.id,
            cargoId: cargo.id,
            importe: importeAJson(importe),
            fecha: sena.fechaNegocio,
            factura: documentos.get(cargo.id) ?? null,
            conNotaDeCredito: coberturas.some(
              (c) => c.vigente && c.clase === CLASE_DE_LA_NOTA_DE_CREDITO_DE_VENTA,
            ),
          });
        }
        return ok(
          salida.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.senaId.localeCompare(b.senaId)),
        );
      },
    );
  };
}
