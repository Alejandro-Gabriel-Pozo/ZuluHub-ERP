import { cantidadATexto } from "../../../primitivas/cantidad/cantidad";
import { cantidadConSignoDesdeTexto } from "../../../primitivas/cantidad/con-signo";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { convertirCantidad } from "../../../primitivas/unidades/convertir-cantidad";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { huellaDeAbrirOrden, huellaDelProductoDeLaOrden } from "../dominio/huella";
import { abrirSinMover } from "./abrir-sin-mover";
import type { EntradaDeAbrirOrden, SalidaDeAbrirOrden } from "./abrir-tipos";
import { conciliarAlAbrir, repiteLaConciliacion } from "./conciliar-al-abrir";
import { pasosDelCierre } from "./cierre-comun";
import { traducir } from "./comun";
import type { DependenciasDeProduccion, TxDeProduccion } from "./contrato";
import type { ErrorDeProduccion } from "./errores";

type R<S> = Resultado<S, ErrorDeProduccion>;

export type {
  EntradaDeAbrirOrden,
  EsperadoDeOrden,
  FaltanteDeOrden,
  SalidaDeAbrirOrden,
} from "./abrir-tipos";

/**
 * Abrir una orden de producción: la tanda ENTRA AL STOCK al abrir (DEC-PRO-107), todo en UNA transacción. Primero lo de siempre (`abrirSinMover`: permiso `transformaciones.abrir`, perilla, las
 * dos sucursales en el alcance, depósitos, receta vigente escalada, esperados sellados, número de la base); después los pasos del cierre (`pasosDelCierre`, los mismos de `cerrarOrden`): consumo FEFO
 * de lo esperado, costo = Σ consumido ÷ lo pedido (el rinde de la receta escalada; no se carga «lo obtenido»), entrada del producto con lote `OP-<número>` y el vencimiento, y la orden CERRADA. El
 * control de existencia negativa lo decide el MOVIMIENTO, bajo el bloqueo del saldo (la evaluación de faltantes solo informa): sin confirmar el aviso vuelve y no queda NADA (ni orden, ni número, ni
 * movimientos, ni auditoría); confirmado entra y queda UNA excepción auditada por insumo negativo, con quién y cuándo. Las claves de los dos movimientos salen del `id` de la orden (el `id` que manda la
 * pantalla es la clave): repetir la apertura devuelve la orden hecha (`yaExistia`) sin consumir, producir ni auditar de nuevo; el mismo `id` con otro contenido (o vencimiento), `ID_REUTILIZADO`.
 */
export function armarAbrirOrden(dependencias: DependenciasDeProduccion) {
  return async function abrirOrden(
    contexto: ContextoOperativo,
    entrada: EntradaDeAbrirOrden,
  ): Promise<R<SalidaDeAbrirOrden>> {
    const { empresaId } = contexto;
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeAbrirOrden>> => {
        const preparada = await abrirSinMover(
          tx,
          contexto,
          dependencias,
          entrada,
          "ENTRA_AL_STOCK",
        );
        if (!preparada.ok) return preparada;
        const { orden, salida, obtenido, vence, persona } = preparada.valor;
        if (!preparada.valor.nueva) {
          // Repetir con el mismo `id` y OTRA respuesta no pisa la conciliación guardada: `ID_REUTILIZADO`.
          const repite = await repiteLaConciliacion(
            tx,
            contexto,
            orden.id,
            entrada.conciliacion,
            preparada.valor.unidadDeStockDelProducto,
          );
          if (!repite.ok) return repite;
          return ok(salida);
        }
        // PRO-1: ANTES de que la tanda nueva entre (y de consumir), se concilia lo que quedó de la anterior: la tanda se suma sobre lo contado.
        const conciliada = await conciliarAlAbrir(tx, contexto, {
          orden,
          unidadDeStock: preparada.valor.unidadDeStockDelProducto,
          respuesta: entrada.conciliacion,
        });
        if (!conciliada.ok) return conciliada;

        const guardados = await tx.ordenesDeProduccion.renglonesDe(empresaId, orden.id);
        const reales = guardados.map((r) => {
          const u = cantidadConSignoDesdeTexto(r.cantidadEsperada);
          if (!u.ok) throw new RangeError("producción: cantidad esperada inválida");
          return { numero: r.numero, articuloId: r.articuloId, unidades: u.valor.unidades };
        });
        const obtenidoEnStock = convertirCantidad(
          obtenido.cantidad,
          obtenido.unidadId,
          preparada.valor.unidadDeStockDelProducto,
        );
        if (!obtenidoEnStock.ok) {
          return err(
            obtenidoEnStock.error === "FUERA_DE_RANGO"
              ? "CANTIDAD_INVALIDA"
              : obtenidoEnStock.error,
          );
        }
        if (obtenidoEnStock.valor.unidades <= 0n) return err("CANTIDAD_INVALIDA");

        const pasos = await pasosDelCierre(tx, contexto, {
          orden,
          accion: "transformaciones.abrir",
          persona,
          clave: orden.id,
          huellaDelConsumo: huellaDeAbrirOrden(
            orden.id,
            orden.productoId,
            cantidadATexto(obtenido.cantidad),
            obtenido.unidadId,
            orden.depositoId,
            orden.depositoDestinoId,
          ),
          huellaDelProducto: huellaDelProductoDeLaOrden(
            orden.id,
            cantidadATexto(obtenido.cantidad),
            obtenido.unidadId,
            vence,
          ),
          aConsumir: reales,
          confirmaciones: preparada.valor.confirmaciones,
          obtenidoEnStock: obtenidoEnStock.valor,
          vence,
          reales,
        });
        if (!pasos.ok) return pasos;
        const { cerrada } = pasos.valor;
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: contexto.personaId,
          accion: "ORDEN_DE_PRODUCCION_ABIERTA",
          entidad: "orden_de_produccion",
          entidadId: orden.id,
          antes: null,
          despues: {
            numero: orden.numero,
            productoId: orden.productoId,
            cantidadEsperada: orden.cantidadEsperada,
            depositoId: orden.depositoId,
            depositoDestinoId: orden.depositoDestinoId,
            composicionId: orden.composicionId,
            entroAlStock: true,
            estado: "CERRADA",
            cantidadObtenida: cerrada.cantidadObtenida,
            costoUnitario: cerrada.costoUnitario,
            costoEstado: cerrada.costoEstado,
            loteId: cerrada.loteId,
            vence: cerrada.vence,
            ...(conciliada.valor === null
              ? {}
              : {
                  conciliacion: {
                    respuesta: conciliada.valor.conciliacion.respuesta,
                    estado: conciliada.valor.conciliacion.estado,
                    saldoTeorico: conciliada.valor.conciliacion.saldoTeorico,
                    cantidadContada: conciliada.valor.conciliacion.cantidadContada,
                    diferencia: conciliada.valor.conciliacion.diferencia,
                    movimientoId: conciliada.valor.conciliacion.movimientoId,
                  },
                }),
          },
        });
        return ok({ ...salida, entroAlStock: true });
      },
    );
    return traducir(resultado);
  };
}

export type { TxDeProduccion };
