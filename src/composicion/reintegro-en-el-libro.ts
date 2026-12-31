import { importeCero, restar, sumar, type Importe } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import {
  CLASE_DEL_REINTEGRO,
  DETALLE_DE_LA_ANULACION_DEL_REINTEGRO,
  ORDEN_DEL_REINTEGRO,
  ORIGEN_DEL_REINTEGRO,
  claveDeLaImputacionDelReintegro,
  claveDelAsientoDelReintegro,
  claveDelEspejoDelReintegro,
  esCreditoReintegrable,
  origenDelLibroDelCredito,
  type LibroDeReintegros,
} from "../modulos/compras/publico";
import {
  anularAsientoEnTx,
  compararCentros,
  conSigno,
  distribuirPorCentroDeCosto,
  imputarEnTx,
  registrarAsientoEnTx,
  type AsientoGuardado,
  type CentroDeCosto,
  type Reparto,
} from "../modulos/saldos_de_partes/publico";
import {
  centavos,
  codigoDelLibro,
  comoImporte,
  comoTxDeSaldos,
} from "./libro-de-proveedores-apoyo";

type Salida<K extends keyof LibroDeReintegros> = ReturnType<LibroDeReintegros[K]>;

/**
 * El reintegro del proveedor en el libro de saldos (Compras CP-4a): UN asiento `REINTEGRO_DE_PROVEEDOR` (+) por el total, imputado contra cada crédito pedido. Dentro de la transacción de Compras, que ya autorizó. Lo que el
 * reintegro suma por sucursal lo heredan los créditos, cada uno en proporción a SU reparto (con la regla de centavos del libro, `distribuirPorCentroDeCosto`): así `aPagar − aFavor = saldo` también por sucursal.
 * Los créditos se toman en el orden del pedido (tipo, id y orden), el mismo para todos: dos reintegros que cruzan los mismos créditos se turnan, sin abrazo mortal. El tope de cada crédito lo impone la base.
 */
export function crearLibroDeReintegros(): LibroDeReintegros {
  return {
    async registrarReintegro(tx, contexto, entrada): Salida<"registrarReintegro"> {
      const tx2 = comoTxDeSaldos(tx);
      const { empresaId } = contexto;
      // 1. Cada crédito: del proveedor, vigente, reintegrable y con lo pedido abierto (leído ahora; el tope de verdad lo impone la base al imputar).
      const leidos: { asiento: AsientoGuardado; importe: Importe }[] = [];
      for (const c of entrada.creditos) {
        const asiento = await tx2.asientos.porOrigen(
          empresaId,
          origenDelLibroDelCredito(c.tipo),
          c.id,
          c.orden,
        );
        if (
          asiento === null ||
          asiento.parteId !== entrada.proveedorId ||
          asiento.sentido !== "A_PAGAR"
        ) {
          return { ok: false, error: "CREDITO_NO_ENCONTRADO" };
        }
        // El saldo a favor es el asiento que resta: un ajuste «Debemos más» tiene la misma clase y no es un crédito.
        if (
          !esCreditoReintegrable({ origenTipo: asiento.origenTipo, clase: asiento.clase }) ||
          asiento.importe.unidades >= 0n
        ) {
          return { ok: false, error: "CREDITO_NO_REINTEGRABLE" };
        }
        const estado = await tx2.saldos.estadoDeAsiento(empresaId, asiento.id);
        if (estado === null || estado.anulado) return { ok: false, error: "CREDITO_NO_ENCONTRADO" };
        const pedido = comoImporte(centavos(c.importe));
        if (restar(estado.tope, estado.imputado).unidades < pedido.unidades) {
          return { ok: false, error: "APLICACION_EXCEDE_LO_DISPONIBLE" };
        }
        leidos.push({ asiento, importe: pedido });
      }

      // 2. El reparto por sucursal del reintegro: lo de cada crédito, en proporción al reparto de ese crédito; todo junto, en el orden fijo de los centros.
      const porCentro = new Map<CentroDeCosto, Importe>();
      for (const { asiento, importe } of leidos) {
        // El crédito resta (su reparto va en negativo): sus pesos son las magnitudes.
        const pesos = conSigno(await tx2.asientos.distribucionDe(empresaId, asiento.id), "-");
        const parte = distribuirPorCentroDeCosto({
          importe,
          imputaciones: [],
          pendientePorCentro: pesos.map((p) => ({
            centroDeCosto: p.centroDeCosto,
            pendiente: p.importe,
          })),
        });
        if (!parte.ok) {
          throw new Error(
            `el reparto por centro de costo del reintegro no es válido: ${parte.error}`,
          );
        }
        for (const r of parte.valor) {
          porCentro.set(
            r.centroDeCosto,
            sumar(porCentro.get(r.centroDeCosto) ?? importeCero(ARS), r.importe),
          );
        }
      }
      const distribucion: Reparto[] = [...porCentro.entries()]
        .sort(([a], [b]) => compararCentros(a, b))
        .map(([centroDeCosto, importe]) => ({ centroDeCosto, importe }));

      // 3. El asiento (suma) y, por cada crédito, su imputación contra él.
      const asiento = await registrarAsientoEnTx(tx2, contexto, {
        parteId: entrada.proveedorId,
        sentido: "A_PAGAR",
        clase: CLASE_DEL_REINTEGRO,
        importe: comoImporte(centavos(entrada.total)),
        origen: { tipo: ORIGEN_DEL_REINTEGRO, id: entrada.reintegroId, orden: ORDEN_DEL_REINTEGRO },
        venceEl: null,
        clave: claveDelAsientoDelReintegro(entrada.reintegroId),
        hechoEn: entrada.hechoEn,
        distribucion,
      });
      if (!asiento.ok) return { ok: false, error: codigoDelLibro(asiento.error) };
      for (const [i, { asiento: credito, importe }] of leidos.entries()) {
        const imputacion = await imputarEnTx(tx2, contexto, {
          saldanteId: credito.id,
          repartos: [{ saldadoId: asiento.valor.asientoId, importe }],
          clave: claveDeLaImputacionDelReintegro(entrada.reintegroId, i + 1),
        });
        if (!imputacion.ok) {
          // Otro reintegro (o una aplicación) a la vez se llevó lo abierto del crédito: lo dice el tope de la base.
          return {
            ok: false,
            error:
              imputacion.error === "CREDITO_INSUFICIENTE"
                ? "APLICACION_EXCEDE_LO_DISPONIBLE"
                : codigoDelLibro(imputacion.error),
          };
        }
      }
      return { ok: true, valor: { centros: distribucion.map((r) => r.centroDeCosto) } };
    },

    async anularReintegro(tx, contexto, entrada): Salida<"anularReintegro"> {
      const tx2 = comoTxDeSaldos(tx);
      const asiento = await tx2.asientos.porOrigen(
        contexto.empresaId,
        ORIGEN_DEL_REINTEGRO,
        entrada.reintegroId,
        ORDEN_DEL_REINTEGRO,
      );
      if (asiento === null) return { ok: false, error: "REINTEGRO_NO_ENCONTRADO" };
      // Anular el asiento deshace antes lo que tiene imputado (los créditos vuelven a estar abiertos) y deja su espejo.
      const espejo = await anularAsientoEnTx(tx2, contexto, {
        asientoId: asiento.id,
        detalle: DETALLE_DE_LA_ANULACION_DEL_REINTEGRO,
        clave: claveDelEspejoDelReintegro(entrada.reintegroId),
      });
      if (!espejo.ok) {
        return {
          ok: false,
          error:
            espejo.error === "ASIENTO_YA_ANULADO"
              ? "REINTEGRO_YA_ANULADO"
              : codigoDelLibro(espejo.error),
        };
      }
      return { ok: true, valor: null };
    },

    async centrosDeCostoDelReintegro(tx, contexto, entrada): Salida<"centrosDeCostoDelReintegro"> {
      const tx2 = comoTxDeSaldos(tx);
      const asiento = await tx2.asientos.porOrigen(
        contexto.empresaId,
        ORIGEN_DEL_REINTEGRO,
        entrada.reintegroId,
        ORDEN_DEL_REINTEGRO,
      );
      if (asiento === null) return { ok: false, error: "REINTEGRO_NO_ENCONTRADO" };
      const reparto = await tx2.asientos.distribucionDe(contexto.empresaId, asiento.id);
      return { ok: true, valor: reparto.map((r) => r.centroDeCosto) };
    },
  };
}
