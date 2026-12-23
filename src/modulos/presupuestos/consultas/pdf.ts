import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { dibujarDocumento, materialDelDocumento } from "../casos-de-uso/armar-documento";
import type { MaterialDelDocumento } from "../casos-de-uso/armar-documento";
import { esId, prepararCaso, type R } from "../casos-de-uso/comun";
import type { DependenciasDePresupuestos } from "../casos-de-uso/contrato";
import { DECLARACIONES_DE_CONSULTAS as D } from "./declaraciones";

const LECTURA = { aislamiento: "read committed", soloLectura: true } as const;

/** El firmado se baja por un enlace de 60 s; el borrador se dibuja al pedirlo y no se guarda. */
export type PdfDePresupuesto =
  | Readonly<{ tipo: "EMITIDO"; numero: number; enlace: string }>
  | Readonly<{ tipo: "BORRADOR"; numero: number; bytes: Uint8Array }>;

type Leido =
  | Readonly<{ numero: number; clave: string }>
  | Readonly<{ numero: number; material: MaterialDelDocumento }>;

/**
 * El PDF de un presupuesto (guard `presupuestos.ver` y la sucursal en el alcance): el firmado, tal como se emitió, o el borrador sin firma de uno en BORRADOR. Uno sin firmar que ya no es borrador
 * (anulado antes de firmar) no tiene PDF.
 */
export function armarObtenerPdfDePresupuesto(dependencias: DependenciasDePresupuestos) {
  return async function obtenerPdfDePresupuesto(
    contexto: ContextoOperativo,
    entrada: Readonly<{ presupuestoId: string }>,
  ): Promise<R<PdfDePresupuesto>> {
    if (!esId(entrada.presupuestoId)) return err("IDENTIFICADOR_INVALIDO");
    const { empresaId } = contexto;
    const leido = await dependencias.transacciones.ejecutar(
      { contexto, ...LECTURA },
      async (tx): Promise<R<Leido>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, [
          D.obtenerPdfDePresupuesto.accion,
        ]);
        if (!previo.ok) return previo;
        const p = await tx.presupuestos.porId(empresaId, entrada.presupuestoId);
        if (p === null) return err("PRESUPUESTO_NO_ENCONTRADO");
        const alcance = exigirSucursal(
          await tx.autorizacion.sucursalesDelActor(contexto),
          aSucursalId(p.sucursalId),
        );
        if (!alcance.ok) return alcance;
        const emision = await tx.emisionesDePresupuesto.delPresupuesto(empresaId, p.id);
        if (emision !== null) return ok({ numero: p.numero, clave: emision.clave });
        if (p.estado !== "BORRADOR") return err("ESTADO_NO_LO_PERMITE");
        const material = await materialDelDocumento(tx, contexto, p);
        return material.ok ? ok({ numero: p.numero, material: material.valor }) : material;
      },
    );
    if (!leido.ok) return leido;
    const dato = leido.valor;
    if ("material" in dato) {
      const bytes = await dibujarDocumento(dependencias, dato.material, null, contexto.ahora);
      return bytes.ok ? ok({ tipo: "BORRADOR", numero: dato.numero, bytes: bytes.valor }) : bytes;
    }
    try {
      const enlace = dependencias.almacen?.firmarDescarga({
        clave: dato.clave,
        tipoDeContenido: "application/pdf",
        nombreParaMostrar: `Presupuesto-${dato.numero}.pdf`,
      });
      return enlace === undefined
        ? err("ALMACEN_NO_DISPONIBLE")
        : ok({ tipo: "EMITIDO", numero: dato.numero, enlace });
    } catch {
      return err("ALMACEN_NO_DISPONIBLE");
    }
  };
}
