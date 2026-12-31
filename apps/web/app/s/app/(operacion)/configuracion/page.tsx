import { pantallaDeOperacion } from "../../../../../pantallas/operacion";
import { cargarLaConfiguracion } from "../../../../../servidor/configuracion";
import { ErrorDelDetalle } from "../../../../../ui/patrones/ErrorDelDetalle";
import { armarLasFunciones } from "../../../../../ui/plantillas/configuracion/modelo-de-configuracion";
import { PantallaDeConfiguracion } from "../../../../../ui/plantillas/configuracion/PantallaDeConfiguracion";
import { cambiarFuncionAccion } from "../../acciones-de-configuracion";

// `/configuracion`: lo que el negocio enciende o apaga (DEC-RES-156). El servidor decide quién la ve y qué puede cambiar.
export default async function PaginaDeConfiguracion() {
  return pantallaDeOperacion({ titulo: "configuracion.titulo" }, async ({ contexto }) => {
    const leida = await cargarLaConfiguracion(contexto);
    if (!leida.ok) return <ErrorDelDetalle error={leida.error} />;
    return (
      <PantallaDeConfiguracion
        funciones={armarLasFunciones(leida.dato).map((f) => ({
          ...f,
          accion: cambiarFuncionAccion.bind(
            null,
            f.clave,
            f.cambio.encendido,
            f.cambio.numeroVisto,
          ),
        }))}
      />
    );
  });
}
