import type { ContextoOperativo } from "../../../contexto/contexto";
import { ok } from "../../../primitivas/resultado/resultado";
import { prepararCaso, type R } from "../casos-de-uso/comun";
import type { DependenciasDePresupuestos } from "../casos-de-uso/contrato";
import type { ImagenGuardada, PlantillaGuardada } from "../persistencia/repositorio-de-plantillas";
import { DECLARACIONES_DE_CONSULTAS as D } from "./declaraciones";

const LECTURA = { aislamiento: "read committed", soloLectura: true } as const;

export type ImagenDeLaPlantilla = Readonly<{
  id: string;
  /** Enlace de descarga de 60 s, o `null` si el almacén no está disponible. */
  enlace: string | null;
}>;

export type PlantillaVigente = Readonly<{
  plantilla: PlantillaGuardada;
  firma: ImagenDeLaPlantilla;
}>;

/** La plantilla que rige hoy (guard `presupuestos.configurar_documento`: tiene los datos bancarios), o `null` si no hay. */
export function armarVerPlantillaDePresupuesto(dependencias: DependenciasDePresupuestos) {
  const enlaceDe = (imagen: ImagenGuardada): ImagenDeLaPlantilla => {
    let enlace: string | null = null;
    try {
      enlace =
        dependencias.almacen?.firmarDescarga({
          clave: imagen.clave,
          tipoDeContenido: imagen.tipo,
          nombreParaMostrar: `firma.${imagen.tipo === "image/png" ? "png" : "jpg"}`,
        }) ?? null;
    } catch {
      // Sin sus variables de entorno no hay enlace; la plantilla se ve igual.
    }
    return { id: imagen.id, enlace };
  };
  return async function verPlantillaDePresupuesto(
    contexto: ContextoOperativo,
  ): Promise<R<PlantillaVigente | null>> {
    const { empresaId } = contexto;
    return dependencias.transacciones.ejecutar(
      { contexto, ...LECTURA },
      async (tx): Promise<R<PlantillaVigente | null>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, [
          D.verPlantillaDePresupuesto.accion,
        ]);
        if (!previo.ok) return previo;
        const repo = tx.plantillasDePresupuesto;
        const plantilla = await repo.vigente(empresaId);
        if (plantilla === null) return ok(null);
        const firma = await repo.imagenPorId(empresaId, plantilla.firmaId);
        // La clave foránea lo garantiza: que falte es un defecto.
        if (firma === null) throw new Error("la imagen de la firma no se puede leer");
        return ok({ plantilla, firma: enlaceDe(firma) });
      },
    );
  };
}

/** La razón social de los Datos fiscales, para proponerla como «Titular de la cuenta» (DEC-VEN-136): solo a quien puede cambiar los datos de cobro. */
export function armarVerTitularPropuesto(dependencias: DependenciasDePresupuestos) {
  return async function verTitularPropuesto(
    contexto: ContextoOperativo,
  ): Promise<R<string | null>> {
    return dependencias.transacciones.ejecutar(
      { contexto, ...LECTURA },
      async (tx): Promise<R<string | null>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, [
          D.verTitularPropuesto.accion,
        ]);
        if (!previo.ok) return previo;
        return ok(await tx.membreteDePresupuesto.razonSocial(contexto.empresaId, contexto.ahora));
      },
    );
  };
}
