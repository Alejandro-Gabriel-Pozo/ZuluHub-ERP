import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { servicioAbiertoDeLaPagina } from "../servidor/servicios";
import { ErrorDelDetalle } from "../ui/patrones/ErrorDelDetalle";
import { FranjaDelServicio } from "../ui/plantillas/servicio/FranjaDelServicio.cliente";
import { textosDelServicio } from "../ui/plantillas/servicio/textos-del-servicio";
import { abrirServicioAccion, cerrarServicioAccion } from "../app/s/app/acciones-de-servicio";

/**
 * La franja «abrir/cerrar el servicio» (SAL-SRV, D7) que comparten la venta rápida y el salón: lee el servicio abierto de la sucursal elegida (`servicio.ver`, la fija el servidor) y arma la franja con las
 * acciones de servidor. Si la lectura no se puede hacer (sin permiso, sin sucursal, un fallo), sale el error genérico en su lugar y la pantalla de al lado sigue: la franja nunca la rompe.
 */
export async function FranjaDelServicioDeLaPagina({
  contexto,
}: Readonly<{ contexto: ContextoOperativo }>) {
  const leido = await servicioAbiertoDeLaPagina(contexto);
  if (!leido.ok) return <ErrorDelDetalle error={leido.error} />;
  return (
    <FranjaDelServicio
      servicio={leido.dato}
      acciones={{ abrir: abrirServicioAccion, cerrar: cerrarServicioAccion }}
      textos={textosDelServicio()}
    />
  );
}
