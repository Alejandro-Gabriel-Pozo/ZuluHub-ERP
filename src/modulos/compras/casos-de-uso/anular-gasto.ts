import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../dominio/identificadores";
import { motivoDeAnulacionDesdeTexto } from "../dominio/registrar-compra";
import { anularElComprobanteDeProveedor } from "./anular-comprobante";
import { autorizar, exigirAlcanceDelComprobante, traducir } from "./comun";
import type { DependenciasDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";

type R<S> = Resultado<S, ErrorDeCompras>;

export type EntradaDeAnularGasto = Readonly<{ comprobanteId: string; motivo: string }>;

/**
 * Anular un GASTO «a pagar» (Compras, tramo GS-3; diseño del 03/12/2026 §3). Guard `gastos.anular` (gerente y administrador). El motivo es obligatorio y queda con quién y cuándo; la factura queda libre para
 * volver a cargarse (la única de duplicados mira solo las no anuladas) y nada se borra: el cargo se espeja en el libro. Primero se anulan los pagos vigentes (`COMPROBANTE_YA_PAGADO`, con el id del pago: anular un
 * gasto pagado en silencio dejaría la salida de caja sin su deuda). Un gasto ya anulado es `COMPROBANTE_ANULADO` y no escribe (anular dos veces deja UNA anulación). El comprobante se bloquea: anularlo, pagarlo,
 * ajustar su imputación o conciliarlo a la vez se serializan (gana el primero y el otro ve el estado nuevo). No toca stock (un gasto no tiene). El alcance es el de la imputación (`alcanzaAlGasto`).
 * Un comprobante que no es un gasto (una factura de mercadería, una nota, uno de otra empresa) sale como `COMPROBANTE_NO_ENCONTRADO`: la factura de N3/N4 se anula con `anularFactura`, que no cambia.
 */
export function armarAnularGasto(dependencias: DependenciasDeCompras) {
  return async function anularGasto(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularGasto,
  ): Promise<R<Readonly<{ anulada: true }>>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.comprobanteId)) return err("COMPROBANTE_NO_ENCONTRADO");
    const motivo = motivoDeAnulacionDesdeTexto(entrada.motivo);
    if (!motivo.ok) return motivo;
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<Readonly<{ anulada: true }>>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, ["gastos.anular"]);
          if (!permiso.ok) return permiso;
          const comprobante = await tx.comprobantesDeProveedor.bloquear(
            empresaId,
            entrada.comprobanteId,
          );
          if (
            comprobante === null ||
            comprobante.clase !== "FACTURA" ||
            (await tx.gastos.periodoDe(empresaId, comprobante.id)) === null
          ) {
            return err("COMPROBANTE_NO_ENCONTRADO");
          }
          const alcance = await exigirAlcanceDelComprobante(tx, contexto, comprobante.id);
          if (!alcance.ok) return alcance;
          return anularElComprobanteDeProveedor(tx, contexto, dependencias, comprobante, {
            persona,
            motivo: motivo.valor,
            accion: "GASTO_ANULADO",
          });
        },
      ),
    );
  };
}
