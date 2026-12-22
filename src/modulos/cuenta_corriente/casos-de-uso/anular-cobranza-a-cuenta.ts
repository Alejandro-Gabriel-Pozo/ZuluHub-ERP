import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { esUuidCanonico, type PersonaId } from "../../../primitivas/identificadores/marca";
import { exigirClave } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  ERRORES_DEL_LIBRO,
  anularAsientoEnTx,
  traducirErroresDelLibro,
  type ErrorDelLibro,
} from "../../saldos_de_partes/publico";
import {
  DETALLE_DE_LA_ANULACION_DE_LA_COBRANZA_A_CUENTA,
  ORDEN_DE_LA_COBRANZA,
  ORDEN_DEL_EXCEDENTE,
  claveDeLaAnulacionDeLaCobranzaACuenta,
  claveDelIngresoDeLaCobranza,
} from "../dominio/cobranza-a-cuenta";
import {
  UNICAS_DE_LA_COBRANZA,
  asientosDeLaCobranza,
  type TxDeCobranzaACuenta,
} from "./cobrar-al-cliente-en-tx";
import type { DependenciasDeCobranzaACuenta } from "./cobranza-a-cuenta";
import { prepararCaso, repetirSiOtroGano } from "./comun";
import { DECLARACIONES_DE_COBRANZA_A_CUENTA } from "./declaraciones-de-cobranza-a-cuenta";
import type { CodigoDeCajaParaCuentaCorriente } from "./puertos-de-caja";

export type EntradaDeAnularCobranzaACuenta = Readonly<{
  claveDeIdempotencia: string;
  /** El `ingresoId` que devolvió `cobrarACuenta`. */
  ingresoId: string;
  motivo: string;
}>;

export type SalidaDeAnularCobranzaACuenta = Readonly<{ yaExistia: boolean }>;

type ErrorPropioAlAnular =
  | CodigoDeCajaParaCuentaCorriente
  | ErrorDelLibro
  | "CLAVE_DE_IDEMPOTENCIA_INVALIDA"
  | "COBRANZA_NO_ENCONTRADA"
  /** El saldo a favor de la cobranza ya se aplicó a una deuda: primero se deshace la aplicación. */
  | "CREDITO_YA_APLICADO";

export type ErrorAlAnularCobranzaACuenta =
  ErrorPropioAlAnular | MotivoDeRechazo | EmpresaNoOpera | ErrorDePersistencia;

/**
 * Anular una cobranza a cuenta (T1b; brief §3.1.4; DEC-CCL-013): en UNA transacción serializable, el espejo de sus asientos (que deshace la imputación: los cargos vuelven a estar abiertos) y la
 * anulación del ingreso de Caja (todos sus cobros, con el piso de efectivo: si esa plata ya salió de la caja, `CAJA_SIN_EFECTIVO_SUFICIENTE` y no se escribe nada). Exige
 * `cuenta_corriente.anular_cobranza_a_cuenta` y motivo. Bloqueada si el saldo a favor ya se aplicó (`CREDITO_YA_APLICADO`). Es la ÚNICA puerta para anular ese ingreso: Caja lo rechaza por la
 * suya. Idempotente por la clave: repetir devuelve `yaExistia`.
 */
export function armarAnularCobranzaACuenta<Tx extends TxDeCobranzaACuenta>(
  d: DependenciasDeCobranzaACuenta<Tx>,
) {
  return async function anularCobranzaACuenta(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularCobranzaACuenta,
  ): Promise<Resultado<SalidaDeAnularCobranzaACuenta, ErrorAlAnularCobranzaACuenta>> {
    return traducirErroresDelLibro(
      await repetirSiOtroGano(
        () =>
          d.transacciones.ejecutar(
            { contexto },
            async (
              tx,
            ): Promise<
              Resultado<
                SalidaDeAnularCobranzaACuenta,
                ErrorPropioAlAnular | MotivoDeRechazo | EmpresaNoOpera
              >
            > => {
              const previo = await prepararCaso(
                tx,
                contexto,
                d.reglas,
                DECLARACIONES_DE_COBRANZA_A_CUENTA.anularCobranzaACuenta.accion,
              );
              if (!previo.ok) return previo;
              const persona: PersonaId = previo.valor.persona;
              const clave = exigirClave(entrada.claveDeIdempotencia);
              if (!clave.ok) return err("CLAVE_DE_IDEMPOTENCIA_INVALIDA");
              if (!esUuidCanonico(entrada.ingresoId)) return err("COBRANZA_NO_ENCONTRADA");
              const { cobranza, credito } = await asientosDeLaCobranza(
                tx,
                contexto,
                entrada.ingresoId,
              );
              if (cobranza === null && credito === null) return err("COBRANZA_NO_ENCONTRADA");

              if (credito !== null) {
                const estado = await tx.saldos.estadoDeAsiento(contexto.empresaId, credito.id);
                if (estado !== null && !estado.anulado && estado.imputado.unidades > 0n) {
                  return err("CREDITO_YA_APLICADO");
                }
              }
              // El libro primero (sus claves salen del pedido: repetir devuelve los espejos hechos), después la caja.
              let yaExistia = true;
              for (const [orden, asiento] of [
                [ORDEN_DE_LA_COBRANZA, cobranza],
                [ORDEN_DEL_EXCEDENTE, credito],
              ] as const) {
                if (asiento === null) continue;
                const espejo = await anularAsientoEnTx(tx, contexto, {
                  asientoId: asiento.id,
                  detalle: DETALLE_DE_LA_ANULACION_DE_LA_COBRANZA_A_CUENTA,
                  clave: claveDeLaAnulacionDeLaCobranzaACuenta(clave.valor, orden),
                });
                if (!espejo.ok) return espejo;
                yaExistia = yaExistia && espejo.valor.yaExistia;
              }
              const enCaja = await d.caja.anularIngresoEnTx(tx, contexto, persona, {
                clave: claveDelIngresoDeLaCobranza(clave.valor),
                ingresoId: entrada.ingresoId,
                motivo: entrada.motivo,
              });
              if (!enCaja.ok) return enCaja;
              if (!yaExistia) {
                await tx.auditoria.registrar({
                  empresaId: contexto.empresaId,
                  actorPersonaId: persona,
                  entidad: "cobranza_a_cuenta",
                  entidadId: entrada.ingresoId,
                  accion: "COBRANZA_A_CUENTA_ANULADA",
                  despues: { motivo: entrada.motivo },
                });
              }
              return ok({ yaExistia });
            },
          ),
        UNICAS_DE_LA_COBRANZA,
      ),
      ERRORES_DEL_LIBRO,
    );
  };
}
