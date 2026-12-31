import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { decidirPorHuella, huellaDeComando } from "../dominio/huella";
import { esUuid } from "../dominio/identificadores";
import { motivoDeAnulacionDesdeTexto } from "../dominio/registrar-compra";
import type { PagoACuentaGuardado } from "../persistencia/repositorio-de-pagos-a-cuenta";
import { autorizar, exigirAlcanceDelComprobante, traducir } from "./comun";
import type { DependenciasDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import { devolverElEfectivo, type ConIngresoDeCaja } from "./devolver-el-efectivo";
import { alcanceDelPagoExistente, exigirAlcanceDeLosCentros } from "./pago-a-cuenta-comun";

type R<S> = Resultado<S, ErrorDeCompras>;

export type EntradaDeAnularPagoACuenta = Readonly<{
  /** Un UUID que genera la pantalla al abrir: es la idempotencia de la anulación. */
  clave: string;
  pagoId: string;
  motivo: string;
  /** Solo si la caja de la que salió el efectivo ya está cerrada: la caja abierta donde entra. */
  devolverEnCajaId?: string | undefined;
}>;
export type SalidaDeAnularPagoACuenta = Readonly<{ anulado: true; yaExistia: boolean }>;

/**
 * Anular un pago a cuenta o un anticipo (Compras CP-2a): queda el espejo del pago y el de TODAS sus retenciones (nada se borra), con quién, cuándo y por qué; las imputaciones que hizo al pagar se deshacen y la deuda de las
 * facturas vuelve. Anular el pago no puede dejar sin efecto el certificado de una retención ante ARCA: eso es manual. Guard `comprobantes_de_proveedor.anular_pago`. Si el pago sacó efectivo de una caja, la anulación lo devuelve
 * en la misma transacción (con la caja en cierre no se anula nada; ya cerrada, hay que indicar en qué caja abierta entra la plata, `devolverElEfectivo`). Un saldo a favor del pago ya aplicado a otra factura frena con `ANTICIPO_APLICADO`: primero se deshace esa aplicación.
 * Repetición: el mismo pedido (misma clave y mismo motivo) devuelve lo hecho (`yaExistia`) aunque el estado haya cambiado; la misma clave con otro contenido es `CLAVE_REUTILIZADA`; otra clave sobre un pago ya anulado es `PAGO_YA_ANULADO` y no escribe. Dos anulaciones a la vez dejan UNA (la única del espejo en la base). ORDEN DE BLOQUEO: los comprobantes que imputó, por id ascendente,
 * y después la parte del libro.
 */
export function armarAnularPagoACuenta(dependencias: DependenciasDeCompras & ConIngresoDeCaja) {
  return async function anularPagoACuenta(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularPagoACuenta,
  ): Promise<R<SalidaDeAnularPagoACuenta>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    const motivo = motivoDeAnulacionDesdeTexto(entrada.motivo);
    if (!motivo.ok) return motivo;
    if (!esUuid(entrada.clave)) return err("IDENTIFICADOR_INVALIDO");
    if (!esUuid(entrada.pagoId)) return err("PAGO_NO_ENCONTRADO");
    // La caja elegida es parte del pedido; sin ella la huella es la de siempre.
    const huella = huellaDeComando(
      "anular_pago_a_cuenta",
      entrada.devolverEnCajaId === undefined
        ? [entrada.pagoId, motivo.valor]
        : [entrada.pagoId, motivo.valor, entrada.devolverEnCajaId],
      [],
    );
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeAnularPagoACuenta>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "comprobantes_de_proveedor.anular_pago",
          ]);
          if (!permiso.ok) return permiso;
          const pago: PagoACuentaGuardado | null = await tx.pagosACuentaDeProveedor.obtener(
            empresaId,
            entrada.pagoId,
          );
          // Una fila espejo no es un pago que se pueda anular.
          if (pago === null || pago.anulaA !== null) return err("PAGO_NO_ENCONTRADO");
          // La clave del pedido es la del espejo: repetirlo devuelve lo hecho, aunque el estado haya cambiado.
          const previa = await tx.pagosACuentaDeProveedor.porClave(empresaId, entrada.clave);
          if (previa !== null) {
            if (
              previa.anulaA !== pago.id ||
              decidirPorHuella(previa.huella, huella) !== "REPETIDA"
            ) {
              return err("CLAVE_REUTILIZADA");
            }
            const dentro = await alcanceDelPagoExistente(tx, contexto, dependencias, pago.id);
            return dentro.ok ? ok({ anulado: true, yaExistia: true }) : dentro;
          }
          if ((await tx.pagosACuentaDeProveedor.espejoDe(empresaId, pago.id)) !== null) {
            return err("PAGO_YA_ANULADO");
          }
          const retenciones = (
            await tx.pagosACuentaDeProveedor.retencionesDe(empresaId, pago.id)
          ).map((r) => r.numero);
          const imputados =
            await dependencias.libroDeProveedores.comprobantesImputadosPorElPagoACuenta(
              tx,
              contexto,
              { pagoId: pago.id, retenciones },
            );
          if (!imputados.ok) return err(imputados.error);
          // Los comprobantes que imputó, por id ascendente: la factura se bloquea antes que el libro (orden único).
          for (const id of imputados.valor) {
            const comprobante = await tx.comprobantesDeProveedor.bloquear(empresaId, id);
            if (comprobante === null) return err("COMPROBANTE_NO_ENCONTRADO");
            const alcance = await exigirAlcanceDelComprobante(tx, contexto, comprobante.id);
            if (!alcance.ok) return alcance;
          }
          const centros = await dependencias.libroDeProveedores.centrosDeCostoDelPagoACuenta(
            tx,
            contexto,
            { pagoId: pago.id, retenciones },
          );
          if (!centros.ok) return err(centros.error);
          const alcance = await exigirAlcanceDeLosCentros(tx, contexto, centros.valor);
          if (!alcance.ok) return alcance;
          const enElLibro = await dependencias.libroDeProveedores.anularPagoACuenta(tx, contexto, {
            pagoId: pago.id,
            retenciones,
          });
          if (!enElLibro.ok) return err(enElLibro.error);
          if (pago.cajaId !== null) {
            const medios = await tx.pagosACuentaDeProveedor.mediosDe(empresaId, pago.id);
            const devuelto = await devolverElEfectivo(dependencias, tx, contexto, {
              pagoId: pago.id,
              motivo: motivo.valor,
              cajaDeOrigenId: pago.cajaId,
              devolverEnCajaId: entrada.devolverEnCajaId,
              efectivo: medios.find((l) => l.medio === "EFECTIVO")?.importe ?? "0.00",
            });
            if (!devuelto.ok) return devuelto;
          }
          await tx.pagosACuentaDeProveedor.anular(empresaId, pago, {
            por: persona,
            motivo: motivo.valor,
            clave: entrada.clave,
            huella,
          });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "PAGO_A_CUENTA_ANULADO",
            entidad: "pago_a_proveedor",
            entidadId: pago.id,
            antes: { estado: "VIGENTE", tipo: pago.tipo, importe: pago.importe },
            despues: {
              estado: "ANULADO",
              motivo: motivo.valor,
              retenciones: retenciones.length,
              ...(entrada.devolverEnCajaId === undefined
                ? {}
                : { devolverEnCajaId: entrada.devolverEnCajaId }),
            },
          });
          return ok({ anulado: true, yaExistia: false });
        },
      ),
    );
  };
}
