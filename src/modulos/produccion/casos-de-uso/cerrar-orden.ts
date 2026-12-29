import type { ContextoOperativo } from "../../../contexto/contexto";
import { cantidadATexto, cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { cantidadConSignoDesdeTexto } from "../../../primitivas/cantidad/con-signo";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { convertirCantidad } from "../../../primitivas/unidades/convertir-cantidad";
import { UNIDADES, type CodigoDeUnidad } from "../../../primitivas/unidades/unidades";
import {
  fechaCivilValida,
  leerCantidad,
  type ControlDeStock,
  CONTROL_DE_NEGATIVO,
} from "../../stock/publico";
import { completarConsumos } from "../dominio/esperados";
import { huellaDeCerrarOrden, huellaDelProductoDeLaOrden } from "../dominio/huella";
import { esUuid } from "../dominio/identificadores";
import { autorizar, exigirAlcanceDeLasDosSucursales, traducir } from "./comun";
import type { DependenciasDeProduccion, TxDeProduccion } from "./contrato";
import {
  mermaYSalida,
  pasosDelCierre,
  type ConsumoRealDeEntrada,
  type EntradaDeCerrarOrden,
  type SalidaDeCerrarOrden,
} from "./cierre-comun";
import type { ErrorDeProduccion } from "./errores";

type R<S> = Resultado<S, ErrorDeProduccion>;

const esUnidad = (texto: unknown): texto is CodigoDeUnidad =>
  typeof texto === "string" && Object.hasOwn(UNIDADES, texto);
const MAXIMO_DE_CONSUMOS = 500;

/**
 * Cerrar una orden de producción (E6 §3.2 y §3.3): consumo de ingredientes + producto con lote y costo + estado, UNA transacción. Guard
 * `transformaciones.cerrar`, las dos sucursales en el alcance. Toma la fila de la orden `FOR UPDATE` (dos cierres o un cierre y una cancelación a
 * la vez se encolan y el segundo relee el estado). Cierra con lo REAL que carga la persona, nunca con la receta: los esperados sellados no se
 * releen. Orden: 1) el consumo (`SALIDA CONSUMO_DE_TRANSFORMACION`, origen `TRANSFORMACION:<orden>`, FEFO por ingrediente, control de existencia
 * negativa); 2) el costo = Σ lo consumido × el costo congelado de cada renglón ÷ lo obtenido, redondeado UNA vez (`SIN_COSTO` si algún ingrediente no
 * tenía); 3) el producto (`ENTRADA PRODUCTO_DE_TRANSFORMACION`, destino, lote `OP-<número>` con el vencimiento, el costo declarado); 4) lo real de
 * cada renglón; 5) recién ahí la orden pasa a `CERRADA` (la base exige los dos movimientos en la misma transacción) y se audita. Si algo falla (un
 * ingrediente bloqueado por el control, un vencimiento que falta) no queda NADA. Repetición: la orden ya cerrada con el mismo contenido devuelve lo hecho
 * (`yaExistia`) aunque venga otra clave; la misma clave con otro contenido es `CLAVE_REUTILIZADA`; otro contenido con otra clave, `ORDEN_YA_CERRADA`.
 */
export function armarCerrarOrden(dependencias: DependenciasDeProduccion) {
  return async function cerrarOrden(
    contexto: ContextoOperativo,
    entrada: EntradaDeCerrarOrden,
  ): Promise<R<SalidaDeCerrarOrden>> {
    const { empresaId } = contexto;
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCerrarOrden>> => {
        const permiso = await autorizar(tx, contexto, dependencias.reglas, [
          "transformaciones.cerrar",
        ]);
        if (!permiso.ok) return permiso;
        const persona = contexto.personaId;
        if (persona === null) return err("SIN_PERMISO");

        // ---- lo que llega (lista de permitidos) ----
        if (typeof entrada.ordenId !== "string" || !esUuid(entrada.ordenId))
          return err("ORDEN_NO_ENCONTRADA");
        if (typeof entrada.clave !== "string" || !esUuid(entrada.clave))
          return err("IDENTIFICADOR_INVALIDO");
        if (!esUnidad(entrada.unidadId)) return err("IDENTIFICADOR_INVALIDO");
        const obtenido = leerCantidad(entrada.obtenido);
        if (!obtenido.ok) return obtenido;
        const vence = entrada.vence ?? null;
        if (vence !== null && !fechaCivilValida(vence)) return err("IDENTIFICADOR_INVALIDO");
        if (!Array.isArray(entrada.consumos) || entrada.consumos.length > MAXIMO_DE_CONSUMOS) {
          return err("RENGLONES_INVALIDOS");
        }
        const confirmaciones: ControlDeStock[] = [];
        for (const c of (entrada.confirmaciones ?? []) as unknown[]) {
          if (c !== CONTROL_DE_NEGATIVO) return err("IDENTIFICADOR_INVALIDO");
          confirmaciones.push(CONTROL_DE_NEGATIVO);
        }
        const leidos: {
          productoId: string;
          unidades: bigint;
          texto: string;
          unidadId: CodigoDeUnidad;
        }[] = [];
        for (const crudo of entrada.consumos as readonly unknown[]) {
          const c = (typeof crudo === "object" && crudo !== null ? crudo : {}) as Record<
            string,
            unknown
          >;
          const productoId = c["productoId"];
          if (typeof productoId !== "string" || !esUuid(productoId) || !esUnidad(c["unidadId"])) {
            return err("IDENTIFICADOR_INVALIDO");
          }
          const real = leerCantidad(c["cantidadReal"], true);
          if (!real.ok) return real;
          leidos.push({
            productoId: productoId.toLowerCase(),
            unidades: real.valor.unidades,
            texto: cantidadATexto(real.valor),
            unidadId: c["unidadId"],
          });
        }

        // ---- la orden, con su bloqueo ----
        const orden = await tx.ordenesDeProduccion.bloquear(
          empresaId,
          entrada.ordenId.toLowerCase(),
        );
        if (orden === null) return err("ORDEN_NO_ENCONTRADA");
        const origen = await tx.depositos.obtener(empresaId, orden.depositoId);
        const destino = await tx.depositos.obtener(empresaId, orden.depositoDestinoId);
        if (origen === null || destino === null) return err("DEPOSITO_NO_ENCONTRADO");
        const alcance = await exigirAlcanceDeLasDosSucursales(tx, contexto, [
          origen.sucursalId,
          destino.sucursalId,
        ]);
        if (!alcance.ok) return alcance;

        const huella = huellaDeCerrarOrden(
          orden.id,
          cantidadATexto(obtenido.valor),
          entrada.unidadId,
          vence,
          leidos.map((c) => [c.productoId, c.texto, c.unidadId]),
        );
        if (orden.estado === "CANCELADA") return err("ORDEN_CANCELADA");
        if (orden.estado === "ANULADA") return err("ORDEN_ANULADA");
        if (orden.estado === "CERRADA") {
          const consumo =
            orden.movimientoDeConsumoId === null
              ? null
              : await tx.movimientosDeStock.obtener(empresaId, orden.movimientoDeConsumoId);
          if (consumo === null) throw new Error("producción: la orden cerrada no tiene su consumo");
          if (consumo.huella === huella) {
            const lote =
              orden.loteId === null
                ? null
                : ((await tx.lotesDeStock.obtener(empresaId, orden.loteId))?.codigo ?? null);
            return ok(mermaYSalida(orden, lote, [], true));
          }
          return err(consumo.clave === entrada.clave ? "CLAVE_REUTILIZADA" : "ORDEN_YA_CERRADA");
        }

        // ---- lo real contra lo esperado ----
        const articulos = await tx.articulosDeStock.porProductos(
          empresaId,
          leidos.map((c) => c.productoId),
        );
        const articuloDe = new Map(articulos.map((a) => [a.productoId, a]));
        const reales: { articuloId: string; composicionId: null; unidades: bigint }[] = [];
        for (const c of leidos) {
          const articulo = articuloDe.get(c.productoId);
          if (articulo === undefined) return err("CONSUMO_FUERA_DE_LA_ORDEN");
          if (!esUnidad(articulo.unidadDeStockId))
            throw new RangeError("producción: unidad de stock desconocida");
          const enStock = convertirCantidad(
            cantidadDesdeTexto(c.texto),
            c.unidadId,
            articulo.unidadDeStockId,
          );
          if (!enStock.ok)
            return err(enStock.error === "FUERA_DE_RANGO" ? "CANTIDAD_INVALIDA" : enStock.error);
          reales.push({
            articuloId: articulo.id,
            composicionId: null,
            unidades: enStock.valor.unidades,
          });
        }
        const guardados = await tx.ordenesDeProduccion.renglonesDe(empresaId, orden.id);
        const esperados = guardados.map((r) => {
          const u = cantidadConSignoDesdeTexto(r.cantidadEsperada);
          if (!u.ok) throw new RangeError("producción: cantidad esperada inválida");
          return {
            articuloId: r.articuloId,
            composicionId: r.composicionId,
            unidades: u.valor.unidades,
          };
        });
        const completados = completarConsumos(esperados, reales);
        if (!completados.ok) return err(completados.error);
        const aConsumir = completados.valor.filter((r) => r.unidades > 0n);
        if (aConsumir.length === 0) return err("CANTIDAD_INVALIDA");
        const productoArticulo = await tx.articulosDeStock.porIds(empresaId, [orden.articuloId]);
        const articuloDelProducto = productoArticulo[0];
        if (articuloDelProducto === undefined || !esUnidad(articuloDelProducto.unidadDeStockId)) {
          return err("PRODUCTO_NO_SE_PRODUCE");
        }
        const obtenidoEnStock = convertirCantidad(
          cantidadDesdeTexto(cantidadATexto(obtenido.valor)),
          entrada.unidadId,
          articuloDelProducto.unidadDeStockId,
        );
        if (!obtenidoEnStock.ok) {
          return err(
            obtenidoEnStock.error === "FUERA_DE_RANGO"
              ? "CANTIDAD_INVALIDA"
              : obtenidoEnStock.error,
          );
        }
        if (obtenidoEnStock.valor.unidades <= 0n) return err("CANTIDAD_INVALIDA");

        // ---- 1) a 5): el consumo, el costo, el producto con su lote, lo real y la orden CERRADA (pasos comunes con abrir) ----
        const pasos = await pasosDelCierre(tx, contexto, {
          orden,
          accion: "transformaciones.cerrar",
          persona,
          clave: entrada.clave,
          huellaDelConsumo: huella,
          huellaDelProducto: huellaDelProductoDeLaOrden(
            orden.id,
            cantidadATexto(obtenido.valor),
            entrada.unidadId,
            vence,
          ),
          aConsumir,
          confirmaciones,
          obtenidoEnStock: obtenidoEnStock.valor,
          vence,
          reales: completados.valor.map((r, i) => {
            const numero = guardados[i]?.numero;
            if (numero === undefined)
              throw new Error("producción: un renglón de la orden desapareció");
            return { numero, unidades: r.unidades };
          }),
        });
        if (!pasos.ok) return pasos;
        const { cerrada } = pasos.valor;
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: contexto.personaId,
          accion: "ORDEN_DE_PRODUCCION_CERRADA",
          entidad: "orden_de_produccion",
          entidadId: orden.id,
          antes: { estado: "ABIERTA" },
          despues: {
            estado: "CERRADA",
            cantidadObtenida: cerrada.cantidadObtenida,
            costoUnitario: cerrada.costoUnitario,
            costoEstado: cerrada.costoEstado,
            loteId: cerrada.loteId,
            vence: cerrada.vence,
          },
        });
        return ok(mermaYSalida(cerrada, pasos.valor.lote, pasos.valor.excepciones, false));
      },
    );
    return traducir(resultado);
  };
}

export type { ConsumoRealDeEntrada, EntradaDeCerrarOrden, SalidaDeCerrarOrden, TxDeProduccion };
