import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  CLASES_DE_REFERENCIA,
  nombreDeDescarga,
} from "../../../primitivas/archivos/referencia-de-presupuesto";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import { esId, prepararCaso, type R } from "../casos-de-uso/comun";
import type { DependenciasDePresupuestos, TxDePresupuestos } from "../casos-de-uso/contrato";
import type { Presupuesto } from "../persistencia/repositorio-de-presupuestos";
import type { Referencia } from "../persistencia/repositorio-de-referencias";
import { DECLARACIONES_DE_CONSULTAS as D } from "./declaraciones";

const LECTURA = { aislamiento: "read committed", soloLectura: true } as const;

async function visible(
  dependencias: DependenciasDePresupuestos,
  tx: TxDePresupuestos,
  contexto: ContextoOperativo,
  accion: ClaveAccion,
  presupuestoId: string,
): Promise<R<Presupuesto>> {
  const previo = await prepararCaso(tx, contexto, dependencias.reglas, [accion]);
  if (!previo.ok) return previo;
  const p = await tx.presupuestos.porId(contexto.empresaId, presupuestoId);
  if (p === null) return err("PRESUPUESTO_NO_ENCONTRADO");
  const alcance = exigirSucursal(
    await tx.autorizacion.sucursalesDelActor(contexto),
    aSucursalId(p.sucursalId),
  );
  return alcance.ok ? ok(p) : alcance;
}

/** La orden de compra y el expediente que rigen (guard `presupuestos.ver` y la sucursal en el alcance); `null` si nunca se cargó nada. */
export function armarVerReferenciasDePresupuesto(dependencias: DependenciasDePresupuestos) {
  return async function verReferenciasDePresupuesto(
    contexto: ContextoOperativo,
    entrada: Readonly<{ presupuestoId: string }>,
  ): Promise<R<Readonly<{ ordenDeCompra: Referencia | null; expediente: Referencia | null }>>> {
    if (!esId(entrada.presupuestoId)) return err("IDENTIFICADOR_INVALIDO");
    return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
      const p = await visible(
        dependencias,
        tx,
        contexto,
        D.verReferenciasDePresupuesto.accion,
        entrada.presupuestoId,
      );
      if (!p.ok) return p;
      const repo = tx.referenciasDePresupuesto;
      return ok({
        ordenDeCompra: await repo.vigente(contexto.empresaId, p.valor.id, "ORDEN_DE_COMPRA"),
        expediente: await repo.vigente(contexto.empresaId, p.valor.id, "EXPEDIENTE"),
      });
    });
  };
}

/** El enlace de 60 s para bajar el archivo que rige de esa clase (mismo permiso y alcance). */
export function armarObtenerArchivoDeReferencia(dependencias: DependenciasDePresupuestos) {
  return async function obtenerArchivoDeReferencia(
    contexto: ContextoOperativo,
    entrada: Readonly<{ presupuestoId: string; clase: string }>,
  ): Promise<R<Readonly<{ enlace: string }>>> {
    const clase = CLASES_DE_REFERENCIA.find((c) => c === entrada.clase);
    if (!esId(entrada.presupuestoId) || clase === undefined) return err("IDENTIFICADOR_INVALIDO");
    return dependencias.transacciones.ejecutar(
      { contexto, ...LECTURA },
      async (tx): Promise<R<Readonly<{ enlace: string }>>> => {
        const p = await visible(
          dependencias,
          tx,
          contexto,
          D.obtenerArchivoDeReferencia.accion,
          entrada.presupuestoId,
        );
        if (!p.ok) return p;
        const vigente = await tx.referenciasDePresupuesto.vigente(
          contexto.empresaId,
          p.valor.id,
          clase,
        );
        if (vigente === null || vigente.archivo === null) return err("PRESUPUESTO_NO_ENCONTRADO");
        try {
          // Firmar el enlace es puro: no habla con el almacén.
          const enlace = dependencias.almacen?.firmarDescarga({
            clave: vigente.archivo.clave,
            tipoDeContenido: vigente.archivo.tipo,
            nombreParaMostrar: nombreDeDescarga(clase, p.valor.numero, vigente.archivo.tipo),
          });
          return enlace === undefined ? err("ALMACEN_NO_DISPONIBLE") : ok({ enlace });
        } catch {
          return err("ALMACEN_NO_DISPONIBLE");
        }
      },
    );
  };
}
