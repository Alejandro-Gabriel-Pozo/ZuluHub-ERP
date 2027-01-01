import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { importeATexto, type ImporteJson } from "../../../primitivas/dinero/importe";
import { esUuidCanonico } from "../../../primitivas/identificadores/marca";
import { exigirClave } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { motivoDeSenaDeshechaDesdeTexto } from "../../../primitivas/texto/motivo-de-sena-deshecha";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  CLASE_DE_LA_SENA,
  ERRORES_DEL_LIBRO,
  deshacerImputacionEnTx,
  traducirErroresDelLibro,
  type ErrorDelLibro,
  type LecturaDelHistorialDeUnCargo,
} from "../../saldos_de_partes/publico";
import { CLASE_DEL_CARGO_DE_FACTURA } from "../dominio/cargo-de-factura";
import { claveDeLaAplicacion } from "../dominio/cobranza-a-cuenta";
import { CLASE_DE_LA_NOTA_DE_CREDITO_DE_VENTA } from "../dominio/nota-de-credito-de-venta";
import { asientoVisible } from "./cargos-para-el-reparto";
import type { DependenciasDeCobranzaACuenta, TxDeCobranzaACuenta } from "./cobranza-a-cuenta";
import { prepararCaso, repetirSiOtroGano } from "./comun";
import { DECLARACIONES_DE_COBRANZA_A_CUENTA } from "./declaraciones-de-cobranza-a-cuenta";
import { importePositivo } from "./saldo-a-favor";

export type TxDeDeshacerSena = TxDeCobranzaACuenta &
  Readonly<{ historialDeCargos: LecturaDelHistorialDeUnCargo }>;

export type EntradaDeDeshacerSenaAplicada = Readonly<{
  /** La genera la pantalla al abrir el formulario: repetir el pedido no deshace dos veces. */
  claveDeIdempotencia: string;
  /** El asiento de la seña y el del cargo de la factura, del MISMO cliente. */
  senaId: string;
  cargoId: string;
  /** Lo que la seña cubre hoy de ese cargo (lo muestra la pantalla): se deshace entero. */
  importe: ImporteJson;
  motivo: string;
}>;

export type SalidaDeDeshacerSenaAplicada = Readonly<{ yaExistia: boolean }>;

type ErrorPropio =
  | ErrorDelLibro
  | "CLAVE_DE_IDEMPOTENCIA_INVALIDA"
  | "MOTIVO_INVALIDO"
  | "SENA_NO_APLICADA"
  | "CARGO_NO_ENCONTRADO"
  /** La factura ya tiene una nota de crédito aplicada: lo de la seña se resuelve con ella, no acá. */
  | "FACTURA_CON_NOTA_DE_CREDITO";

export type ErrorAlDeshacerSenaAplicada =
  ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDePersistencia;

/**
 * Deshacer lo que una SEÑA sin factura propia cubrió de una factura cargada a la cuenta (dueño, 31/12/2026: se puede deshacer y usarlo o no es decisión del negocio). En UNA transacción serializable:
 * el guard `cuenta_corriente.deshacer_sena_aplicada`, el motivo, el cargo de factura y la seña del mismo cliente y de sus sucursales, y la imputación negativa del libro (registro nuevo; nada se borra).
 * El cliente vuelve a deber ese importe y la seña queda libre para devolver o para otra factura. Idempotente por la clave; dos a la vez: una falla en la base (no se deshace más de lo imputado).
 */
export function armarDeshacerSenaAplicada<Tx extends TxDeDeshacerSena>(
  d: DependenciasDeCobranzaACuenta<Tx>,
) {
  return async function deshacerSenaAplicada(
    contexto: ContextoOperativo,
    entrada: EntradaDeDeshacerSenaAplicada,
  ): Promise<Resultado<SalidaDeDeshacerSenaAplicada, ErrorAlDeshacerSenaAplicada>> {
    return traducirErroresDelLibro(
      await repetirSiOtroGano(
        () =>
          d.transacciones.ejecutar(
            { contexto },
            async (
              tx,
            ): Promise<
              Resultado<
                SalidaDeDeshacerSenaAplicada,
                ErrorPropio | MotivoDeRechazo | EmpresaNoOpera
              >
            > => {
              const previo = await prepararCaso(
                tx,
                contexto,
                d.reglas,
                DECLARACIONES_DE_COBRANZA_A_CUENTA.deshacerSenaAplicada.accion,
              );
              if (!previo.ok) return previo;
              const clave = exigirClave(entrada.claveDeIdempotencia);
              if (!clave.ok) return err("CLAVE_DE_IDEMPOTENCIA_INVALIDA");
              const motivo = motivoDeSenaDeshechaDesdeTexto(entrada.motivo);
              if (!motivo.ok) return err("MOTIVO_INVALIDO");
              const importe = importePositivo(entrada.importe);
              if (!importe.ok) return importe;

              const cargo = esUuidCanonico(entrada.cargoId)
                ? await tx.asientos.obtener(contexto.empresaId, entrada.cargoId)
                : null;
              if (
                cargo === null ||
                cargo.clase !== CLASE_DEL_CARGO_DE_FACTURA ||
                cargo.naturaleza !== "ORIGINAL" ||
                !(await asientoVisible(tx, contexto, cargo.id))
              ) {
                return err("CARGO_NO_ENCONTRADO");
              }
              const sena = esUuidCanonico(entrada.senaId)
                ? await tx.asientos.obtener(contexto.empresaId, entrada.senaId)
                : null;
              if (
                sena === null ||
                sena.clase !== CLASE_DE_LA_SENA ||
                sena.naturaleza !== "ORIGINAL" ||
                sena.parteId !== cargo.parteId ||
                !(await asientoVisible(tx, contexto, sena.id))
              ) {
                return err("SENA_NO_APLICADA");
              }

              const pedido = {
                saldanteId: sena.id,
                saldadoId: cargo.id,
                importe: importe.valor,
                clave: claveDeLaAplicacion(clave.valor),
              };
              // La repetición del mismo pedido se reconoce antes de mirar el estado de hoy: ya no hay nada aplicado y no es un error.
              const repetido =
                (await tx.imputaciones.porClave(contexto.empresaId, pedido.clave)).length > 0;
              if (!repetido) {
                const coberturas = await tx.historialDeCargos.delCargo(
                  contexto.empresaId,
                  cargo.id,
                );
                if (
                  coberturas.some(
                    (c) => c.vigente && c.clase === CLASE_DE_LA_NOTA_DE_CREDITO_DE_VENTA,
                  )
                ) {
                  return err("FACTURA_CON_NOTA_DE_CREDITO");
                }
                const aplicada = coberturas.find((c) => c.asientoId === sena.id && c.vigente);
                if (
                  aplicada === undefined ||
                  aplicada.importe.unidades !== importe.valor.unidades
                ) {
                  return err("SENA_NO_APLICADA");
                }
              }
              const r = await deshacerImputacionEnTx(tx, contexto, pedido);
              if (!r.ok) return r;
              if (!r.valor.yaExistia) {
                await tx.auditoria.registrar({
                  empresaId: contexto.empresaId,
                  actorPersonaId: previo.valor.persona,
                  entidad: "cobranza_a_cuenta",
                  entidadId: sena.id,
                  accion: "SENA_APLICADA_DESHECHA",
                  despues: {
                    cargoId: cargo.id,
                    importe: importeATexto(importe.valor),
                    motivo: motivo.valor,
                  },
                });
              }
              return ok({ yaExistia: r.valor.yaExistia });
            },
          ),
        ["imputacion_de_saldo_clave_uk"],
      ),
      ERRORES_DEL_LIBRO,
    );
  };
}
