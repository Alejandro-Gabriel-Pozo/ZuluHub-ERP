import type { ContextoOperativo } from "../../../contexto/contexto";
import type { SucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { cuentaAbiertaPorAncla } from "../../ventas/publico";
import { celdasDeMesa, type CasillaDeMesa } from "../dominio/celdas";
import type { Mesa } from "../persistencia/repositorio-de-mesas";
import type { TxDeSalon } from "./contrato";
import type { ErrorDeSalon } from "./errores";
import { ANCLA_DE_MESA } from "./cuenta-de-mesa";

type R<S> = Resultado<S, ErrorDeSalon>;

/** Un cambio de una mesa dentro del guardado del plano: se mueve (solo la posición: forma, tamaño, número y sillas no cambian) o se quita (se desactiva). */
export type CambioDeMesaDelPlano =
  | Readonly<{
      accion: "MOVER_MESA";
      mesaId: string;
      versionEsperada: number;
      columna: number;
      fila: number;
    }>
  | Readonly<{ accion: "QUITAR_MESA"; mesaId: string; versionEsperada: number }>;

export type TrabajoDeMesa =
  | Readonly<{
      tipo: "MOVER";
      mesa: Mesa;
      columna: number;
      fila: number;
      casillas: readonly CasillaDeMesa[];
    }>
  | Readonly<{ tipo: "QUITAR"; mesa: Mesa }>;

const esEntero = (n: unknown): n is number => Number.isSafeInteger(n);

/**
 * Valida los cambios de mesas de un guardado del plano, todo antes de escribir (etapa 2 del plano vivo, PR 3; decisión del padre 11/12/2026): la mesa es de la sucursal y está activa, la versión es la esperada,
 * la posición entra en 14 × 9 con su forma y su tamaño de siempre, y NO se mueve ni se quita una mesa con cuenta abierta, unida o dividida (`MESA_CON_CUENTA`, el rechazo de siempre: sin texto nuevo por caso).
 * Lo que ya está igual (mover a donde está, quitar lo ya quitado) no se escribe: devuelve `yaExistia`.
 */
export async function validarMesasDelPlano(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  sucursal: SucursalId,
  cambios: readonly CambioDeMesaDelPlano[],
): Promise<R<{ trabajos: TrabajoDeMesa[]; yaEstaban: ReadonlyMap<string, Mesa> }>> {
  const trabajos: TrabajoDeMesa[] = [];
  const yaEstaban = new Map<string, Mesa>();
  if (cambios.length === 0) return ok({ trabajos, yaEstaban });
  const mesas = new Map(
    (
      await tx.mesas.obtenerVarias(
        contexto.empresaId,
        cambios.map((c) => c.mesaId),
      )
    ).map((m) => [m.id, m] as const),
  );
  for (const cambio of cambios) {
    const mesa = mesas.get(cambio.mesaId);
    if (mesa === undefined || mesa.sucursalId !== sucursal) return err("MESA_NO_ENCONTRADA");
    if (!esEntero(cambio.versionEsperada)) return err("PLANO_PEDIDO_INVALIDO");
    if (cambio.accion === "QUITAR_MESA") {
      if (!mesa.activa) {
        yaEstaban.set(mesa.id, mesa);
        continue;
      }
      if (mesa.version !== cambio.versionEsperada) return err("VERSION_DESACTUALIZADA");
      trabajos.push({ tipo: "QUITAR", mesa });
    } else {
      const casillas = celdasDeMesa({
        forma: mesa.forma,
        tamano: mesa.tamano,
        columna: cambio.columna,
        fila: cambio.fila,
      });
      if (!esEntero(cambio.columna) || !esEntero(cambio.fila)) return err("PLANO_PEDIDO_INVALIDO");
      if (!casillas.ok) return casillas;
      if (mesa.activa && mesa.columna === cambio.columna && mesa.fila === cambio.fila) {
        yaEstaban.set(mesa.id, mesa);
        continue;
      }
      if (!mesa.activa) return err("MESA_INACTIVA");
      if (mesa.version !== cambio.versionEsperada) return err("VERSION_DESACTUALIZADA");
      trabajos.push({
        tipo: "MOVER",
        mesa,
        columna: cambio.columna,
        fila: cambio.fila,
        casillas: casillas.valor,
      });
    }
    const abierta = await cuentaAbiertaPorAncla(tx, contexto.empresaId, {
      tipo: ANCLA_DE_MESA,
      id: mesa.id,
    });
    if (abierta !== null) return err("MESA_CON_CUENTA");
  }
  return ok({ trabajos, yaEstaban });
}
