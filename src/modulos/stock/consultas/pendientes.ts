import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  cantidadConSignoATexto,
  cantidadConSignoDesdeTexto,
  sumarConSigno,
} from "../../../primitivas/cantidad/con-signo";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { esUuid } from "../persistencia/filas";
import { jornadasDe } from "../casos-de-uso/lectura-de-lotes";
import { depositoDeVentaDe } from "../casos-de-uso/lectura-de-venta";
import { sePuedeRecalcular } from "../casos-de-uso/pendientes";
import type { EntidadDePendiente } from "../persistencia/pendientes-de-descontar";
import type { Lector, RDeConsulta } from "./comun";

/** Cuántos pendientes se muestran de una vez, los más viejos primero; si hay más se dice (nunca una lista que parezca completa y no lo sea). */
export const TOPE_DE_PENDIENTES = 100;

export type PendienteParaMostrar = Readonly<{
  id: string;
  entidad: EntidadDePendiente;
  entidadId: string;
  /** El día de negocio en que se vendió (AAAA-MM-DD). */
  fecha: string;
  nombre: string | null;
  /** Texto decimal exacto, en la unidad de venta. */
  cantidad: string;
  motivo: string;
  sePuedeDescontar: boolean;
  /** El día de negocio de la sucursal (AAAA-MM-DD) de un conteo del depósito de venta posterior a la venta (puede que ya esté contado); `null` si no hubo. */
  conteoPosterior: string | null;
}>;

export type PendientesDeLaSucursal = Readonly<{
  filas: readonly PendienteParaMostrar[];
  hayMas: boolean;
}>;

function total(cantidades: readonly string[]): string {
  let suma = cantidadConSignoDesdeTexto("0");
  for (const texto of cantidades) {
    const una = cantidadConSignoDesdeTexto(texto);
    if (suma.ok && una.ok) suma = sumarConSigno(suma.valor, una.valor);
  }
  return suma.ok ? cantidadConSignoATexto(suma.valor) : "";
}

export function armarConsultasDePendientes(leer: Lector) {
  return {
    /** «Ventas sin descontar» de una sucursal (DEC-STK-030): guard `stock.ver` y alcance del actor; una sucursal fuera del alcance da la lista vacía. SOLO LEE. */
    pendientesDeDescontar: (
      contexto: ContextoOperativo,
      entrada: Readonly<{ sucursalId: string }>,
    ): Promise<RDeConsulta<PendientesDeLaSucursal>> =>
      leer(contexto, "stock.ver", async (tx, alcance): Promise<PendientesDeLaSucursal> => {
        const sucursal = entrada.sucursalId;
        const enAlcance = alcance === "TODAS" || alcance.some((s) => s === sucursal);
        if (typeof sucursal !== "string" || !esUuid(sucursal) || !enAlcance) {
          return { filas: [], hayMas: false };
        }
        const leidos = await tx.pendientesDeStock.pendientes(
          contexto.empresaId,
          sucursalId(sucursal),
          TOPE_DE_PENDIENTES + 1,
        );
        const deposito = await depositoDeVentaDe(tx, contexto, sucursal);
        const filas: PendienteParaMostrar[] = [];
        for (const p of leidos.slice(0, TOPE_DE_PENDIENTES)) {
          const conteo =
            deposito === null
              ? null
              : await tx.pendientesDeStock.ultimoConteoAplicadoDespues(
                  contexto.empresaId,
                  deposito.depositoId,
                  p.anotadoEn,
                );
          const delConteo =
            conteo === null ? null : await jornadasDe(tx, [sucursalId(sucursal)], conteo);
          filas.push({
            id: p.id,
            entidad: p.entidad,
            entidadId: p.entidadId,
            fecha: p.fecha,
            nombre: p.nombre,
            cantidad: total(p.cantidades),
            motivo: p.motivo,
            sePuedeDescontar: sePuedeRecalcular(p),
            conteoPosterior: delConteo?.get(sucursal) ?? null,
          });
        }
        return { filas, hayMas: leidos.length > TOPE_DE_PENDIENTES };
      }),
  };
}
