import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLaPlantilla } from "../../../../../../servidor/plantilla-de-presupuesto";
import { nuevaClaveDePresupuesto } from "../../../../../../servidor/presupuestos";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { FormularioDeLaPlantilla } from "../../../../../../ui/plantillas/presupuestos/FormularioDeLaPlantilla.cliente";
import { guardarPlantillaAccion } from "../../../acciones-de-presupuestos";

// `/presupuestos/plantilla` (P4a): la plantilla del documento y el firmante. La versión que se ve y la clave de este guardado viajan ligadas: un doble clic es una sola versión.
export default async function PaginaDeLaPlantillaDePresupuesto() {
  return pantallaDeOperacion({ titulo: "presupuestos.plantilla.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarLaPlantilla(contexto);
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const vigente = respuesta.dato;
    return (
      <FormularioDeLaPlantilla
        key={vigente?.version ?? 0}
        inicial={vigente?.datos ?? null}
        cabecera={vigente?.cabecera ?? null}
        firma={vigente?.firma ?? null}
        accion={guardarPlantillaAccion.bind(null, {
          claveDeGuardado: nuevaClaveDePresupuesto(),
          versionEsperada: vigente?.version ?? 0,
          cabeceraId: vigente?.cabecera?.id ?? null,
          firmaId: vigente?.firma.id ?? null,
        })}
      />
    );
  });
}
