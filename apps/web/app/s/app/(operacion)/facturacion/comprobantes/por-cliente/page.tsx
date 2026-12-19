import { redirect } from "next/navigation";
import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { cargarLosComprobantesDeUnCliente } from "../../../../../../../servidor/facturacion";
import { cargarLaParte } from "../../../../../../../servidor/directorio";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { nombreDeLaFicha } from "../../../../../../../ui/plantillas/clientes/modelo-de-formulario-de-parte";
import { PantallaDeListadoDeComprobantes } from "../../../../../../../ui/plantillas/facturacion/PantallaDeListadoDeComprobantes";
import {
  armarElListadoDeUnCliente,
  direccionDeLosComprobantesDeUnCliente,
} from "../../../../../../../ui/plantillas/facturacion/modelo-de-comprobantes-de-un-cliente";
import { errorParaElListado } from "../../../../../../../ui/plantillas/facturacion/modelo-del-listado";

type PropsDePagina = Readonly<{
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

const primero = (valor: string | string[] | undefined): string =>
  (Array.isArray(valor) ? valor[0] : valor) ?? "";

// `/facturacion/comprobantes/por-cliente?cliente=<id>`: los comprobantes de UN cliente en todas las sucursales que la persona ve. El cliente y la página viajan en la dirección; las sucursales las
// resuelve el servidor desde el alcance de la persona (nunca la dirección). El título es el del listado de comprobantes (el único `h1`) y el nombre del cliente va debajo, como dato.
export default async function PaginaDeLosComprobantesDeUnCliente({ searchParams }: PropsDePagina) {
  const params = await searchParams;
  const cliente = primero(params["cliente"]);
  const despues = primero(params["despues"]);
  return pantallaDeOperacion(
    { titulo: "fiscal.pantalla.listado_titulo", actual: "comprobantes" },
    async ({ contexto }) => {
      const pagina = await cargarLosComprobantesDeUnCliente(contexto, {
        clienteId: cliente,
        ...(despues === "" ? {} : { despuesDe: despues }),
      });
      // Una clave de página que no sirve (vieja, tocada a mano) no se muestra como error: se vuelve a la primera página.
      if (!pagina.ok && pagina.error.codigo === "FISCAL_FILTRO_INVALIDO" && despues !== "") {
        redirect(direccionDeLosComprobantesDeUnCliente(cliente, null));
      }
      // El nombre es un dato de la ficha: si la persona no puede leerla (o está anonimizada) no se muestra, y la lista sigue su camino.
      const ficha = await cargarLaParte(cliente);
      const nombre = ficha.ok && !ficha.dato.anonimizada ? nombreDeLaFicha(ficha.dato) : null;
      return (
        <div>
          {nombre === null ? null : <p>{nombre}</p>}
          {pagina.ok ? (
            <PantallaDeListadoDeComprobantes
              eleccionDeSucursal={null}
              filtros={null}
              listado={armarElListadoDeUnCliente(pagina.dato, cliente)}
            />
          ) : (
            <ErrorDelDetalle error={errorParaElListado(pagina.error)} />
          )}
        </div>
      );
    },
  );
}
