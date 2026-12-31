import { errorDeCodigo } from "../../../../../../../../../src/capacidades/experiencia/respuesta";
import { errorConElPermisoQueFalta } from "../../../../../../../servidor/permisos-de-la-persona";
import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { pendientesDeFacturar } from "../../../../../../../servidor/facturar-tickets";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import {
  armarLosPendientes,
  pedidoDeLosPendientes,
} from "../../../../../../../ui/plantillas/facturacion/modelo-de-pendientes";
import { PantallaDePendientesDeFacturar } from "../../../../../../../ui/plantillas/facturacion/PantallaDePendientesDeFacturar";

type PropsDePagina = Readonly<{
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

// `/facturacion/comprobantes/pendientes`: las ventas sin comprobante vigente y las estadías y señas sin facturar de la sucursal con la que trabaja la persona (la elegida en el Listado, o la única
// abierta; sin ninguna, el servidor lo dice y nunca lista «todas»). Los permisos los exige cada consulta adentro (`ventas.ver`; las estadías, `comprobantes.emitir`). El título es el del armazón (el
// único `h1`); «Comprobantes» queda marcado en la barra.
export default async function PaginaDePendientesDeFacturar({ searchParams }: PropsDePagina) {
  const params = await searchParams;
  return pantallaDeOperacion(
    { titulo: "fiscal.pantalla.pendientes_titulo", actual: "comprobantes" },
    async ({ contexto }) => {
      const respuesta = await pendientesDeFacturar(contexto, pedidoDeLosPendientes(params));
      if (!respuesta.ok) {
        return (
          <PantallaDePendientesDeFacturar
            pendientes={null}
            error={<ErrorDelDetalle error={respuesta.error} />}
          />
        );
      }
      // Sin permiso para facturar, las estadías y señas no se listan: se dice cuál pedir (DEC-PAN-138).
      const falta =
        respuesta.dato.estadiasSinPermiso === true
          ? await errorConElPermisoQueFalta(contexto, errorDeCodigo("SIN_PERMISO"), [
              "comprobantes.emitir",
            ])
          : null;
      return (
        <PantallaDePendientesDeFacturar
          pendientes={armarLosPendientes({}, respuesta.dato)}
          error={falta === null ? undefined : <ErrorDelDetalle error={falta} />}
        />
      );
    },
  );
}
