import { errorDeCodigo } from "../../../../../../../../src/capacidades/experiencia/respuesta";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  cargarLasRetencionesIncompletas,
  hoyDeLaCuenta,
  nuevaClaveDeCuenta,
} from "../../../../../../servidor/cuenta-del-proveedor";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeRetencionesIncompletas } from "../../../../../../ui/plantillas/compras/cuenta/PantallaDeRetencionesIncompletas";
import { textosDeCuenta } from "../../../../../../ui/plantillas/compras/cuenta/textos-de-cuenta";
import { direccionDeLasRetencionesIncompletas } from "../../../../../../ui/plantillas/compras/rutas-de-compras";
import { completarLosDatosAccion } from "../../../acciones-de-cuenta-del-proveedor";

// `/compras/retenciones-incompletas`: las retenciones vigentes del período a las que les falta algún dato del certificado (Compras CP-2c-2). De la dirección solo salen el período y el cursor, que el servidor valida; la empresa, la persona
// y los permisos los decide el servidor (`comprobantes_de_proveedor.pagar` y alcance sobre todas las sucursales: lo que no se puede mostrar sale como el genérico). Mirar no escribe. «Completar datos» liga la retención, la versión que se
// ve y la clave del intento con `.bind` (Next los cifra): no viajan en un campo.
export default async function PaginaDeRetencionesIncompletas({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parametros = await searchParams;
  const textos = textosDeCuenta();
  return pantallaDeOperacion(
    { titulo: "compras.cuenta.retenciones_incompletas", actual: "retenciones-incompletas" },
    async ({ contexto }) => {
      const hoy = hoyDeLaCuenta();
      if (hoy === null)
        return <ErrorDelDetalle error={errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA")} />;
      const lista = await cargarLasRetencionesIncompletas(contexto, parametros);
      if (!lista.ok) return <ErrorDelDetalle error={lista.error} />;
      const ruta = direccionDeLasRetencionesIncompletas(lista.dato.periodo, null);
      return (
        <PantallaDeRetencionesIncompletas
          pagina={lista.dato}
          hoy={hoy}
          completar={(retencionId, versionVista) =>
            completarLosDatosAccion.bind(
              null,
              retencionId,
              versionVista,
              nuevaClaveDeCuenta(),
              ruta,
            )
          }
          textos={textos}
        />
      );
    },
  );
}
