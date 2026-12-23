import { createHash } from "node:crypto";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { DocumentoDePresupuesto } from "../dominio/documento";
import { TOPE_DE_BYTES_DE_LA_FIRMA } from "../dominio/imagen-de-plantilla";
import type { ImagenGuardada } from "../persistencia/repositorio-de-plantillas";
import type { Presupuesto } from "../persistencia/repositorio-de-presupuestos";
import type { DependenciasDePresupuestos, TxDePresupuestos } from "./contrato";
import type { ErrorDePresupuestos } from "./errores";

/** Lo leído dentro de la transacción; las imágenes se bajan DESPUÉS, fuera de ella. */
export type MaterialDelDocumento = Readonly<{
  documento: Omit<DocumentoDePresupuesto, "logo" | "firma" | "emitidoEn" | "creadoEn">;
  plantillaId: string;
  firma: ImagenGuardada;
}>;

/** El presupuesto en su revisión vigente y la plantilla que rige hoy. Sin plantilla no hay documento. */
export async function materialDelDocumento(
  tx: TxDePresupuestos,
  contexto: ContextoOperativo,
  p: Presupuesto,
): Promise<Resultado<MaterialDelDocumento, "FALTA_PLANTILLA">> {
  const { empresaId } = contexto;
  const plantillas = tx.plantillasDePresupuesto;
  const vigente = await plantillas.vigente(empresaId);
  if (vigente === null) return err("FALTA_PLANTILLA");
  const firma = await plantillas.imagenPorId(empresaId, vigente.firmaId);
  const membrete = await tx.membreteDePresupuesto.leer(
    empresaId,
    sucursalId(p.sucursalId),
    contexto.ahora,
  );
  const cliente = (await tx.presupuestos.nombresDeClientes(empresaId, [p.parteId])).get(p.parteId);
  // Las claves foráneas lo garantizan: que falte es un defecto.
  if (firma === null || cliente === undefined) throw new Error("el documento no se puede leer");
  const detalle = await tx.presupuestos.detalle(empresaId, p.id, p.revision);
  return ok({
    plantillaId: vigente.id,
    firma,
    documento: {
      numero: p.numero,
      cliente,
      titulo: p.titulo,
      subtitulo: p.subtitulo,
      destinatario: p.destinatario,
      servicioDesde: p.servicioDesde,
      servicioHasta: p.servicioHasta,
      validezHasta: p.validezHasta,
      total: p.total,
      secciones: detalle.secciones.map((s, i) => ({
        titulo: s.titulo,
        descripcion: s.descripcion,
        renglones: detalle.renglones.filter((r) => r.seccion === i + 1),
      })),
      membrete,
      plantilla: vigente,
    },
  });
}

/**
 * Baja la imagen de la firma (comprobando que sea la registrada) y dibuja el PDF. Va FUERA de la transacción. Con `emitidoEn` nulo es el borrador: sin firma. Cualquier falla del almacén o del dibujo
 * sale con nombre y no deja nada escrito.
 */
export async function dibujarDocumento(
  dependencias: DependenciasDePresupuestos,
  material: MaterialDelDocumento,
  emitidoEn: Date | null,
  creadoEn: Date,
): Promise<Resultado<Uint8Array, Extract<ErrorDePresupuestos, "ALMACEN_NO_DISPONIBLE">>> {
  const { almacen, armarPdf } = dependencias;
  if (almacen === undefined || armarPdf === undefined) return err("ALMACEN_NO_DISPONIBLE");
  const bajarLaFirma = async (imagen: ImagenGuardada): Promise<Uint8Array | null> => {
    const leido = await almacen.leer({
      clave: imagen.clave,
      maximoEnBytes: TOPE_DE_BYTES_DE_LA_FIRMA,
    });
    if (leido.tipo !== "LEIDO") return null;
    const huella = createHash("sha256").update(leido.bytes).digest("hex");
    return huella === imagen.huellaSha256 ? leido.bytes : null;
  };
  try {
    const firma = emitidoEn === null ? null : await bajarLaFirma(material.firma);
    if (emitidoEn !== null && firma === null) return err("ALMACEN_NO_DISPONIBLE");
    return ok(await armarPdf({ ...material.documento, logo: null, firma, emitidoEn, creadoEn }));
  } catch {
    // Sin sus variables de entorno el almacén no se arma; un PDF que no se puede dibujar (una imagen rota, un carácter sin glifo) tampoco sale a medias.
    return err("ALMACEN_NO_DISPONIBLE");
  }
}
