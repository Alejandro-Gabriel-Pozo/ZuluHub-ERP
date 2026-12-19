import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { esUuidCanonico, sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  ERRORES_DEL_LIBRO,
  anularAsientoEnTx,
  detalleDesdeTexto,
  traducirErroresDelLibro,
  type ErrorDelLibro,
} from "../../saldos_de_partes/publico";
import {
  DETALLE_DE_LA_ANULACION_DE_LA_COMPENSACION,
  claveDeLaAnulacionDeLaCompensacion,
} from "../dominio/compensacion";
import { prepararCaso, repetirSiOtroGano } from "./comun";
import {
  UNICAS_DE_LA_COMPENSACION,
  type DependenciasDeCompensacion,
  type TxDeCompensacion,
} from "./compensar-cuentas";
import { DECLARACIONES_DE_COMPENSACION } from "./declaraciones-de-compensacion";

export type EntradaDeAnularCompensacion = Readonly<{
  /** La genera la pantalla al abrir el formulario: repetirla no anula dos veces. Es un UUID. */
  claveDeIdempotencia: string;
  /** La `claveDeIdempotencia` con que se compensó (el UUID del pedido). */
  compensacionId: string;
  motivo: string;
}>;

export type SalidaDeAnularCompensacion = Readonly<{ yaExistia: boolean }>;

type ErrorPropio =
  | ErrorDelLibro
  | ErrorDeAlcance
  | "CLAVE_DE_IDEMPOTENCIA_INVALIDA"
  | "COMPENSACION_NO_ENCONTRADA"
  | "MOTIVO_INVALIDO";

export type ErrorAlAnularCompensacion =
  ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDePersistencia;

/**
 * Anular una compensación (C; DEC-CCL-023): en UNA transacción serializable, con el MISMO alcance de sucursal que al compensar, el espejo de sus DOS asientos (que deshace las imputaciones: las facturas de los dos lados vuelven a estar abiertas por lo
 * compensado). Nada se borra. Exige `cuenta_corriente.compensar` y motivo (que queda en la auditoría). La base impone que se anule ENTERA (los dos lados o ninguno) y que una factura compensada no se anule antes
 * que su compensación. Idempotente por la clave: repetir devuelve `yaExistia`; otra clave sobre una ya anulada dice `ASIENTO_YA_ANULADO`.
 */
export function armarAnularCompensacion<Tx extends TxDeCompensacion>(
  d: DependenciasDeCompensacion<Tx>,
) {
  return async function anularCompensacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularCompensacion,
  ): Promise<Resultado<SalidaDeAnularCompensacion, ErrorAlAnularCompensacion>> {
    return traducirErroresDelLibro(
      await repetirSiOtroGano(
        () =>
          d.transacciones.ejecutar(
            { contexto },
            async (
              tx,
            ): Promise<
              Resultado<SalidaDeAnularCompensacion, ErrorPropio | MotivoDeRechazo | EmpresaNoOpera>
            > => {
              const previo = await prepararCaso(
                tx,
                contexto,
                d.reglas,
                DECLARACIONES_DE_COMPENSACION.anularCompensacion.accion,
              );
              if (!previo.ok) return previo;
              if (!esUuidCanonico(entrada.claveDeIdempotencia)) {
                return err("CLAVE_DE_IDEMPOTENCIA_INVALIDA");
              }
              const motivo = detalleDesdeTexto(entrada.motivo);
              if (!motivo.ok || motivo.valor === null) return err("MOTIVO_INVALIDO");
              const compensacion = await tx.compensaciones.deLaClave(
                contexto.empresaId,
                entrada.compensacionId,
              );
              if (compensacion === null) return err("COMPENSACION_NO_ENCONTRADA");

              // Mismo alcance que al compensar: quien anula tiene que poder operar en TODAS las sucursales que la compensación tocó (sus dos asientos llevan los centros de costo de las facturas).
              const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
              for (const asientoId of [
                compensacion.asientoACobrarId,
                compensacion.asientoAPagarId,
              ]) {
                for (const r of await tx.asientos.distribucionDe(contexto.empresaId, asientoId)) {
                  if (r.centroDeCosto === null) continue;
                  const dentro = exigirSucursal(alcance, sucursalId(r.centroDeCosto));
                  if (!dentro.ok) return dentro;
                }
              }

              // Los dos espejos, siempre en el mismo orden (A_COBRAR y después A_PAGAR); sus claves salen de la clave de la anulación.
              let yaExistia = true;
              for (const [lado, asientoId] of [
                ["A_COBRAR", compensacion.asientoACobrarId],
                ["A_PAGAR", compensacion.asientoAPagarId],
              ] as const) {
                const espejo = await anularAsientoEnTx(tx, contexto, {
                  asientoId,
                  detalle: DETALLE_DE_LA_ANULACION_DE_LA_COMPENSACION,
                  clave: claveDeLaAnulacionDeLaCompensacion(entrada.claveDeIdempotencia, lado),
                });
                if (!espejo.ok) return espejo;
                yaExistia = yaExistia && espejo.valor.yaExistia;
              }
              if (!yaExistia) {
                await tx.auditoria.registrar({
                  empresaId: contexto.empresaId,
                  actorPersonaId: previo.valor.persona,
                  entidad: "compensacion_de_saldo",
                  entidadId: compensacion.clave,
                  accion: "cuenta_corriente.compensacion_anulada",
                  despues: { motivo: motivo.valor },
                });
              }
              return ok({ yaExistia });
            },
          ),
        UNICAS_DE_LA_COMPENSACION,
      ),
      ERRORES_DEL_LIBRO,
    );
  };
}
