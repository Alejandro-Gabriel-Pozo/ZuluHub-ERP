import { texto } from "../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLasExcepciones } from "../../../../../../servidor/excepciones-de-negativo";
import { puedeLaAccion } from "../../../../../../servidor/permisos-de-la-persona";
import { puedeEnStock } from "../../../../../../servidor/ofertas-de-stock";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import {
  armarLasExcepciones,
  leerLasExcepciones,
} from "../../../../../../ui/plantillas/stock/excepciones/modelo-de-excepciones";
import { PantallaDeExcepciones } from "../../../../../../ui/plantillas/stock/excepciones/PantallaDeExcepciones";
import { pestanasDeStock } from "../../../../../../ui/plantillas/stock/pestanas-de-stock";
import { PestanasDeStock } from "../../../../../../ui/plantillas/stock/PestanasDeStock";

type PropsDePagina = Readonly<{
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

// `/stock/excepciones`: el stock que quedó en negativo en el día (DEC-STK-025), de la sucursal elegida en el dispositivo. Solo lectura y solo con `stock.ver`: sin el permiso, el servidor devuelve el
// genérico. El día viaja en la dirección (por defecto, hoy en Argentina); la sucursal la fija el servidor. Cantidades como texto decimal y la pantalla no calcula.
export default async function PaginaDeExcepciones({ searchParams }: PropsDePagina) {
  const params = await searchParams;
  return pantallaDeOperacion({ titulo: "stock.excepciones.pantalla" }, async ({ contexto }) => {
    const cargado = await cargarLasExcepciones(contexto, leerLasExcepciones(params));
    if (!cargado.ok) return <ErrorDelDetalle error={cargado.error} />;
    return (
      <>
        <PestanasDeStock
          pestanas={pestanasDeStock("excepciones", await puedeEnStock(contexto, "costos.ver"))}
        />
        <PantallaDeExcepciones
          vista={armarLasExcepciones(
            cargado.dato,
            (numero) => texto({}, "ventas.ticket.numero", { numero: String(numero) }),
            await puedeLaAccion(contexto, "ventas.ver"),
          )}
          textos={{
            fecha: texto({}, "fiscal.pantalla.rotulo_fecha"),
            aplicar: texto({}, "fiscal.pantalla.listado_aplicar"),
            articulo: texto({}, "stock.accion.articulo"),
            deposito: texto({}, "compras.compra.deposito"),
            existencia: texto({}, "stock.pantalla.existencia"),
            vacio: texto({}, "stock.excepciones.vacio"),
            platosCompartidos: texto({}, "stock.excepciones.platos_compartidos"),
          }}
        />
      </>
    );
  });
}
