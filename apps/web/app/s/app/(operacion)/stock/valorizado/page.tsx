import { texto } from "../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarElValorizado } from "../../../../../../servidor/valorizado-de-stock";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { leerLaLectura } from "../../../../../../ui/plantillas/stock/lectura/modelo-de-lectura";
import { pestanasDeStock } from "../../../../../../ui/plantillas/stock/pestanas-de-stock";
import { PestanasDeStock } from "../../../../../../ui/plantillas/stock/PestanasDeStock";
import { armarElValorizado } from "../../../../../../ui/plantillas/stock/valorizado/modelo-de-valorizado";
import { PantallaDeValorizado } from "../../../../../../ui/plantillas/stock/valorizado/PantallaDeValorizado";

type PropsDePagina = Readonly<{
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

// `/stock/valorizado`: el stock valorizado de hoy del depósito elegido de la sucursal elegida en el dispositivo (DEC-STK-009). Solo lectura y solo con `costos.ver`: sin el permiso, el servidor devuelve el
// genérico. El depósito y la página viajan en la dirección; la sucursal la fija el servidor, nunca la dirección. Los importes llegan como texto decimal y la pantalla no calcula nada.
export default async function PaginaDeValorizado({ searchParams }: PropsDePagina) {
  const params = await searchParams;
  return pantallaDeOperacion({ titulo: "stock.valorizado.pantalla" }, async ({ contexto }) => {
    const cargado = await cargarElValorizado(contexto, leerLaLectura(params));
    if (!cargado.ok) return <ErrorDelDetalle error={cargado.error} />;
    return (
      <>
        <PestanasDeStock pestanas={pestanasDeStock("valorizado", true)} />
        <PantallaDeValorizado
          vista={armarElValorizado(cargado.dato)}
          textos={{
            depositos: texto({}, "stock.pantalla.depositos"),
            total: texto({}, "ventas.venta.total"),
            existencia: texto({}, "stock.pantalla.existencia"),
            costoPorUnidad: texto({}, "stock.accion.costo_por_unidad"),
            valor: texto({}, "stock.carga.valor"),
            sinCosto: texto({}, "stock.accion.sin_costo"),
            siguiente: texto({}, "fiscal.pantalla.config_cert_siguiente"),
          }}
        />
      </>
    );
  });
}
