import type { ContextoOperativo } from "../../../contexto/contexto";
import type { SucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { cuentaAbiertaPorAncla } from "../../ventas/publico";
import { celdasDeMesa, type CasillaDeMesa } from "../dominio/celdas";
import {
  formaDeMesa,
  numeroDeMesa,
  tamanoDeMesa,
  type FormaDeMesa,
  type TamanoDeMesa,
} from "../dominio/mesa";
import type { Mesa } from "../persistencia/repositorio-de-mesas";
import type { TxDeSalon } from "./contrato";
import type { ErrorDeSalon } from "./errores";
import { ANCLA_DE_MESA } from "./cuenta-de-mesa";

type R<S> = Resultado<S, ErrorDeSalon>;

/**
 * Las sillas de una mesa NUEVA que se crea desde el plano: el dominio de capacidad no calcula un valor por defecto, así que son 4 (SUPUESTO declarado en el PR, DEC-SAL-015; se corrigen en la pantalla de la mesa). Las mesas existentes
 * conservan las suyas.
 */
export const SILLAS_DE_UNA_MESA_NUEVA_DEL_PLANO = 4;

/**
 * Un cambio de una mesa dentro del guardado del plano (etapa 2 del plano vivo): se CREA (con su forma y su tamaño de la lista), se CAMBIA (de lugar y/o de número; forma, tamaño y sillas no cambian) o se QUITA (se
 * desactiva). El id de una mesa nueva lo manda la pantalla: es la idempotencia del alta.
 */
export type CambioDeMesaDelPlano =
  | Readonly<{
      accion: "CREAR_MESA";
      mesaId: string;
      numero: number;
      forma: string;
      tamano: string;
      columna: number;
      fila: number;
    }>
  | Readonly<{
      accion: "CAMBIAR_MESA";
      mesaId: string;
      versionEsperada: number;
      numero: number;
      columna: number;
      fila: number;
    }>
  | Readonly<{ accion: "QUITAR_MESA"; mesaId: string; versionEsperada: number }>;

export type TrabajoDeMesa =
  | Readonly<{
      tipo: "CREAR";
      id: string;
      numero: number;
      forma: FormaDeMesa;
      tamano: TamanoDeMesa;
      columna: number;
      fila: number;
      casillas: readonly CasillaDeMesa[];
    }>
  | Readonly<{
      tipo: "CAMBIAR";
      mesa: Mesa;
      numero: number;
      columna: number;
      fila: number;
      casillas: readonly CasillaDeMesa[];
    }>
  | Readonly<{ tipo: "QUITAR"; mesa: Mesa }>;

const esEntero = (n: unknown): n is number => Number.isSafeInteger(n);

/**
 * Valida los cambios de mesas de un guardado del plano, todo antes de escribir (decisión del padre 11/12/2026): la mesa es de la sucursal, la versión es la esperada, la posición entra en 14 × 9 con su forma y su
 * tamaño de siempre, el número es de 1 a 99 y no se repite entre las mesas de la sucursal (también las desactivadas), y NO se cambia ni se quita una mesa con cuenta abierta, unida o dividida (`MESA_CON_CUENTA`, el
 * rechazo de siempre: sin texto nuevo por caso). Lo que ya está igual (cambiar a lo que tiene, quitar lo ya quitado, crear la misma mesa con los mismos datos) no se escribe: va a `yaEstaban`.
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
    if (cambio.accion === "CREAR_MESA") {
      const numero = numeroDeMesa(cambio.numero);
      if (!numero.ok) return numero;
      const forma = formaDeMesa(cambio.forma);
      if (!forma.ok) return forma;
      const tamano = tamanoDeMesa(cambio.tamano);
      if (!tamano.ok) return tamano;
      if (!esEntero(cambio.columna) || !esEntero(cambio.fila)) return err("PLANO_PEDIDO_INVALIDO");
      const casillas = celdasDeMesa({
        forma: forma.valor,
        tamano: tamano.valor,
        columna: cambio.columna,
        fila: cambio.fila,
      });
      if (!casillas.ok) return casillas;
      if (mesa !== undefined) {
        const igual =
          mesa.sucursalId === sucursal &&
          mesa.activa &&
          mesa.numero === numero.valor &&
          mesa.forma === forma.valor &&
          mesa.tamano === tamano.valor &&
          mesa.columna === cambio.columna &&
          mesa.fila === cambio.fila;
        if (!igual) return err("MESA_ID_EN_USO");
        yaEstaban.set(mesa.id, mesa);
        continue;
      }
      trabajos.push({
        tipo: "CREAR",
        id: cambio.mesaId,
        numero: numero.valor,
        forma: forma.valor,
        tamano: tamano.valor,
        columna: cambio.columna,
        fila: cambio.fila,
        casillas: casillas.valor,
      });
      continue;
    }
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
      const numero = numeroDeMesa(cambio.numero);
      if (!numero.ok) return numero;
      if (!esEntero(cambio.columna) || !esEntero(cambio.fila)) return err("PLANO_PEDIDO_INVALIDO");
      const casillas = celdasDeMesa({
        forma: mesa.forma,
        tamano: mesa.tamano,
        columna: cambio.columna,
        fila: cambio.fila,
      });
      if (!casillas.ok) return casillas;
      if (
        mesa.activa &&
        mesa.numero === numero.valor &&
        mesa.columna === cambio.columna &&
        mesa.fila === cambio.fila
      ) {
        yaEstaban.set(mesa.id, mesa);
        continue;
      }
      if (!mesa.activa) return err("MESA_INACTIVA");
      if (mesa.version !== cambio.versionEsperada) return err("VERSION_DESACTUALIZADA");
      trabajos.push({
        tipo: "CAMBIAR",
        mesa,
        numero: numero.valor,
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
  // Los números que quedarían, entre TODAS las mesas de la sucursal (también las desactivadas: su número sigue reservado): ninguno se repite.
  if (trabajos.length > 0) {
    const numeros = new Map<string, number>(
      (await tx.mesas.listar(contexto.empresaId, sucursal, true)).map((m) => [m.id, m.numero]),
    );
    for (const t of trabajos) {
      if (t.tipo === "CREAR") numeros.set(t.id, t.numero);
      else if (t.tipo === "CAMBIAR") numeros.set(t.mesa.id, t.numero);
    }
    if (new Set(numeros.values()).size !== numeros.size) return err("NUMERO_DE_MESA_EN_USO");
  }
  return ok({ trabajos, yaEstaban });
}
