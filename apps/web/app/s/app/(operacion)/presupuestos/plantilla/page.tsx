import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  cargarElTitularPropuesto,
  cargarLaPlantilla,
} from "../../../../../../servidor/plantilla-de-presupuesto";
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
    // Solo si no hay titular guardado se propone la razón social.
    const propuesto =
      (vigente?.datos.titular ?? "") === "" ? await cargarElTitularPropuesto(contexto) : "";
    return (
      <FormularioDeLaPlantilla
        key={vigente?.version ?? 0}
        inicial={vigente?.datos ?? null}
        titularPropuesto={propuesto}
        firma={vigente?.firma ?? null}
        accion={guardarPlantillaAccion.bind(null, {
          claveDeGuardado: nuevaClaveDePresupuesto(),
          versionEsperada: vigente?.version ?? 0,
          firmaId: vigente?.firma.id ?? null,
        })}
      />
    );
  });
}
