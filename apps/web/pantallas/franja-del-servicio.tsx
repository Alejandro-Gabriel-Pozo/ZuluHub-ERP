import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { servicioAbiertoDeLaPagina } from "../servidor/servicios";
import { ErrorDelDetalle } from "../ui/patrones/ErrorDelDetalle";
import { FranjaDelServicio } from "../ui/plantillas/servicio/FranjaDelServicio.cliente";
import { quePintaLaFranja } from "../ui/plantillas/servicio/modelo-del-servicio";
import { textosDelServicio } from "../ui/plantillas/servicio/textos-del-servicio";
import { abrirServicioAccion, cerrarServicioAccion } from "../app/s/app/acciones-de-servicio";

/**
 * La franja «abrir/cerrar el servicio» (SAL-SRV, D7) que comparten la venta rápida y el salón: lee el servicio abierto de la sucursal elegida (`servicio.ver`, la fija el servidor) y arma la franja con las
 * acciones de servidor. Si la lectura no se puede hacer (sin permiso, sin sucursal, un fallo), sale el error genérico en su lugar y la pantalla de al lado sigue: la franja nunca la rompe.
 * Con `soloParaAbrir` (la ficha de la mesa) la franja aparece únicamente si NO hay servicio abierto, con su único botón «Abrir servicio»: con servicio abierto, o si no se pudo leer, no dibuja nada
 * (esa pantalla ya tiene su propio error; «Cerrar servicio» vive en el salón y en la venta rápida). El permiso lo sigue decidiendo el servidor al tocar el botón.
 */
export async function FranjaDelServicioDeLaPagina({
  contexto,
  soloParaAbrir = false,
  conOtraAccionPrincipal = false,
}: Readonly<{
  contexto: ContextoOperativo;
  soloParaAbrir?: boolean;
  conOtraAccionPrincipal?: boolean;
}>) {
  const leido = await servicioAbiertoDeLaPagina(contexto);
  const pinta = quePintaLaFranja(leido, soloParaAbrir);
  if (pinta === "NADA") return null;
  if (!leido.ok) return <ErrorDelDetalle error={leido.error} />;
  return (
    <FranjaDelServicio
      servicio={leido.dato}
      acciones={{ abrir: abrirServicioAccion, cerrar: cerrarServicioAccion }}
      textos={textosDelServicio()}
      conOtraAccionPrincipal={conOtraAccionPrincipal}
    />
  );
}
