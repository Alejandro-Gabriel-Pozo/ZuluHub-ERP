import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { camposDeHuellaDeCorreccion, esElMismoPrecio, leerCorreccion } from "../dominio/correccion";
import { decidirPorHuella, huellaDeComando } from "../dominio/huella";
import { autorizar, exigirAlcanceDeSucursal, traducir } from "./comun";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { EntradaDeCorregirCompra } from "./correcciones";
import type { ErrorDeCompras } from "./errores";
import { ajustarElCostoDeLoRecibido, costoConElPrecio } from "./tomar-el-costo";

type R<S> = Resultado<S, ErrorDeCompras>;

/** La misma forma que «Corregir» una compra; de la línea solo se corrige el precio (el «precio por» es el de la factura de la que se tomó). */
export type EntradaDeCorregirCostoRecibido = Pick<
  EntradaDeCorregirCompra,
  "clave" | "recepcionId" | "linea" | "correccionesVistas" | "precio" | "motivo"
>;

export type SalidaDeCorregirCostoRecibido = Readonly<{
  recepcionId: string;
  linea: number;
  numero: number;
  yaExistia: boolean;
}>;

/**
 * «Corregir el costo» de lo recibido en una recepción separada (DEC-COM-238; dueño 29/12: antes de migrar el hotel): el costo que la línea tomó de la factura estaba mal y se corrige el precio, con motivo,
 * sin anular nada. Es la corrección de precio de una compra llevada a la recepción separada: una fila nueva (la toma no se edita), la diferencia de costo sobre lo que QUEDA en cada depósito (lo consumido
 * conserva el suyo), la oferta del proveedor y la auditoría, todo en UNA transacción. Guards `compras.corregir` y `stock.ajustar` y la sucursal de la recepción en el alcance. Dos personas a la vez: la
 * recepción y el saldo de la línea se bloquean (el orden de «tomar el costo» y «corregir lo recibido») y `correccionesVistas` hace que la segunda reciba `CORRECCION_DESACTUALIZADA`. Misma clave y mismo
 * contenido devuelve lo hecho sin escribir; otro contenido, `CLAVE_REUTILIZADA`. Una línea sin costo tomado se rechaza (`COSTO_SIN_FACTURA_UNICA`).
 */
export function armarCorregirCostoRecibido(dependencias: DependenciasDeCompras) {
  return async function corregirCostoRecibido(
    contexto: ContextoOperativo,
    entrada: EntradaDeCorregirCostoRecibido,
  ): Promise<R<SalidaDeCorregirCostoRecibido>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    const pedido = leerCorreccion(entrada);
    if (!pedido.ok) return pedido;
    const p = pedido.valor;
    // Solo el precio: cualquier otra cosa se rechaza, nunca se ignora en silencio.
    if (p.precio === null || p.precioPor !== null) return err("PRECIO_POR_INVALIDO");
    if (p.cantidad !== null || p.pesoReal !== null) {
      return err("CORRECCION_DE_CANTIDAD_NO_DISPONIBLE");
    }
    const precioNuevo = p.precio;
    const huella = huellaDeComando("corregir_costo_recibido", camposDeHuellaDeCorreccion(p), []);

    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx: TxDeCompras): Promise<R<SalidaDeCorregirCostoRecibido>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, ["compras.corregir"]);
          if (!permiso.ok) return permiso;
          const recepcion = await tx.recepcionesSeparadas.bloquearSeparada(
            empresaId,
            p.recepcionId,
          );
          if (recepcion === null || recepcion.nivel !== "RECEPCION_SEPARADA") {
            return err("RECEPCION_NO_ENCONTRADA");
          }
          const alcance = await exigirAlcanceDeSucursal(
            tx,
            contexto,
            sucursalId(recepcion.sucursalId),
          );
          if (!alcance.ok) return alcance;

          const previa = await tx.correccionesDeCompra.porClave(empresaId, p.clave);
          if (previa !== null) {
            return decidirPorHuella(previa.huella, huella) === "REPETIDA"
              ? ok({
                  recepcionId: previa.recepcionId,
                  linea: previa.linea,
                  numero: previa.numero,
                  yaExistia: true,
                })
              : err("CLAVE_REUTILIZADA");
          }
          if (recepcion.estado === "ANULADA") return err("RECEPCION_YA_ANULADA");
          if (recepcion.estado !== "CONFIRMADA") return err("RECEPCION_NO_CONFIRMADA");

          const linea = (await tx.recepciones.lineasDe(empresaId, recepcion.id)).find(
            (l) => l.numero === p.linea,
          );
          if (linea === undefined) return err("LINEA_NO_ENCONTRADA");
          const saldo = await tx.correccionesDeLoRecibido.saldoBloqueado(
            empresaId,
            recepcion.id,
            linea.numero,
          );
          if (saldo === null) return err("LINEA_NO_ENCONTRADA");

          const delaLinea = (
            await tx.correccionesDeCompra.deLaRecepcion(empresaId, recepcion.id)
          ).filter((c) => c.linea === linea.numero);
          if ((delaLinea.at(-1)?.numero ?? 0) !== p.correccionesVistas) {
            return err("CORRECCION_DESACTUALIZADA");
          }
          const precioVigente = delaLinea.filter((c) => c.precioNuevo !== null).at(-1)?.precioNuevo;
          if (precioVigente === undefined || precioVigente === null) {
            return err("COSTO_SIN_FACTURA_UNICA");
          }
          if (esElMismoPrecio(precioVigente, precioNuevo)) return err("SIN_CAMBIOS");

          const conElPrecio = (precio: string) =>
            costoConElPrecio(tx, contexto, dependencias, linea, delaLinea, precio);
          const costoAntes = await conElPrecio(precioVigente);
          if (!costoAntes.ok) return costoAntes;
          const costoDespues = await conElPrecio(precioNuevo);
          if (!costoDespues.ok) return costoDespues;

          const entradas = (
            await tx.recepcionesSeparadas.entradasDe(empresaId, recepcion.id)
          ).filter((e) => e.linea === linea.numero);
          if (entradas.length > 0) {
            const stock = await autorizar(tx, contexto, dependencias.reglas, ["stock.ajustar"]);
            if (!stock.ok) return stock;
          }

          const numero = p.correccionesVistas + 1;
          const guardada = await tx.correccionesDeCompra.insertar(empresaId, {
            recepcionId: recepcion.id,
            linea: linea.numero,
            numero,
            precioAnterior: precioVigente,
            precioNuevo,
            cantidadAnterior: null,
            cantidadNueva: null,
            pesoRealAnterior: null,
            pesoRealNuevo: null,
            precioPorTipo: null,
            unidadDePrecioId: null,
            motivo: p.motivo,
            clave: p.clave,
            huella,
            registradoPor: persona,
          });
          if (!guardada) {
            throw new Error(
              "la corrección del costo chocó con una restricción única bajo el bloqueo de la línea",
            );
          }

          await tx.ofertasDeProveedor.corregirPrecioDeCompra(empresaId, {
            compraId: recepcion.id,
            proveedorId: recepcion.proveedorId,
            productoId: linea.productoId,
            presentacionId: linea.presentacionId,
            ultimoPrecio: precioNuevo,
            ultimoCostoPorUnidadDeStock: costoDespues.valor,
          });

          const ajustes = await ajustarElCostoDeLoRecibido(tx, contexto, dependencias, {
            recepcionId: recepcion.id,
            productoId: linea.productoId,
            entradas,
            recibida: saldo.recibida,
            costoAnterior: costoAntes.valor,
            costoNuevo: costoDespues.valor,
          });
          if (!ajustes.ok) return ajustes;

          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "COMPRA_CORREGIDA",
            entidad: "recepcion",
            entidadId: recepcion.id,
            antes: { linea: linea.numero, precio: precioVigente, costoPorUnidad: costoAntes.valor },
            despues: {
              tipo: "COSTO_CORREGIDO",
              linea: linea.numero,
              numero,
              precio: precioNuevo,
              costoPorUnidad: costoDespues.valor,
              motivo: p.motivo,
              ajustes: ajustes.valor,
            },
          });
          return ok({ recepcionId: recepcion.id, linea: linea.numero, numero, yaExistia: false });
        },
      ),
    );
  };
}
