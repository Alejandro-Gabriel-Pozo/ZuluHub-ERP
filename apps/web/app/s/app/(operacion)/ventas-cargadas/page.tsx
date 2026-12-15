import { redirect } from "next/navigation";
import { errorDeCodigo } from "../../../../../../../src/capacidades/experiencia/respuesta";
import { pantallaDeOperacion } from "../../../../../pantallas/operacion";
import { ofertasDeVentasCargadas } from "../../../../../servidor/ofertas-de-venta_sin_emision";
import { sucursalDelPedido } from "../../../../../servidor/sucursal-elegida";
import {
  cargarLaListaDeComprobantes,
  cargarLosPuntosDeVentaExternos,
} from "../../../../../servidor/ventas-cargadas";
import { ErrorDelDetalle } from "../../../../../ui/patrones/ErrorDelDetalle";
import { paginaSiguienteDe } from "../../../../../ui/patrones/paginacion-por-cursor";
import { formatearPuntoDeVenta } from "../../../../../ui/patrones/formato-fiscal";
import { Pila } from "../../../../../ui/primitivas/Pila";
import { FiltrosDeLaLista } from "../../../../../ui/plantillas/ventas-cargadas/FiltrosDeLaLista.cliente";
import { ListaDeComprobantesCargados } from "../../../../../ui/plantillas/ventas-cargadas/ListaDeComprobantesCargados";
import {
  armarLasTarjetas,
  direccionDeLaLista,
  leerLaPagina,
  leerLosFiltros,
  pedidoALaLista,
} from "../../../../../ui/plantillas/ventas-cargadas/modelo-de-comprobantes-cargados";
import { PantallaDeComprobantesDeVentaCargados } from "../../../../../ui/plantillas/ventas-cargadas/PantallaDeComprobantesDeVentaCargados.cliente";
import {
  RUTA_DE_CARGAR_COMPROBANTE,
  RUTA_DE_IMPORTAR_COMPROBANTES,
  direccionDeExportar,
  RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA,
  RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS,
} from "../../../../../ui/plantillas/ventas-cargadas/rutas-de-ventas-cargadas";
import { textosDeComprobantesCargados } from "../../../../../ui/plantillas/ventas-cargadas/textos-de-comprobantes-cargados";
import { textosDeVentasCargadas } from "../../../../../ui/plantillas/ventas-cargadas/textos-de-ventas-cargadas";

type PropsDePagina = Readonly<{
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

// `/ventas-cargadas`: «Comprobantes de venta cargados», la LISTA (CVC-3b-2; DEC-CVC-036: ya no es provisoria) con el botón «Administrar» de 3a-2 arriba, que no cambia. Se ve con `ventas_cargadas.ver` (los tres roles);
// sin esa acción (o con el módulo todavía en desarrollo, o sin poder leer los permisos) sale «sin permiso». Los filtros (sucursal, punto de venta externo, desde, hasta, estado) y la página viajan en la dirección y actúan
// al cambiar; la sucursal que vale la verifica el servidor contra el alcance (nunca «todas»). Una clave de página que no sirve (vieja o tocada a mano) vuelve a la primera. Lista vacía: sin texto.
export default async function PaginaDeComprobantesDeVentaCargados({ searchParams }: PropsDePagina) {
  const params = await searchParams;
  return pantallaDeOperacion({ titulo: "roles.modulo.venta_sin_emision" }, async ({ contexto }) => {
    const ofertas = await ofertasDeVentasCargadas(contexto);
    if (!ofertas.ver) return <ErrorDelDetalle error={errorDeCodigo("SIN_PERMISO")} />;
    const filtros = leerLosFiltros(params);
    const despues = leerLaPagina(params);
    const lista = await cargarLaListaDeComprobantes(contexto, (dispositivo) =>
      pedidoALaLista(filtros, despues, dispositivo),
    );
    if (!lista.ok && despues !== null) redirect(direccionDeLaLista(filtros, null));
    const puntos = await cargarLosPuntosDeVentaExternos(contexto);
    const sucursales = await sucursalDelPedido(contexto);
    const elegibles = sucursales.ok ? sucursales.dato.elegibles : [];
    const textos = textosDeComprobantesCargados();
    return (
      <Pila separacion={4}>
        <PantallaDeComprobantesDeVentaCargados
          ofertas={ofertas}
          textos={textosDeVentasCargadas()}
          rutas={{
            puntos: RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS,
            conceptos: RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA,
            cargar: RUTA_DE_CARGAR_COMPROBANTE,
            importar: RUTA_DE_IMPORTAR_COMPROBANTES,
            exportar: lista.ok ? direccionDeExportar(filtros, lista.dato.sucursal.id) : null,
          }}
        />
        <FiltrosDeLaLista
          filtros={filtros}
          sucursalActiva={lista.ok ? lista.dato.sucursal.id : filtros.sucursal}
          sucursales={elegibles.map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
          puntos={
            puntos.ok
              ? puntos.dato.map((p) => ({ valor: p.id, etiqueta: formatearPuntoDeVenta(p.numero) }))
              : []
          }
          textos={textos}
        />
        {lista.ok ? (
          <ListaDeComprobantesCargados
            nombre={textosDeVentasCargadas().titulo}
            tarjetas={armarLasTarjetas(lista.dato)}
            siguiente={paginaSiguienteDe(lista.dato.siguiente, textos.paginaSiguiente, (sigue) =>
              direccionDeLaLista(filtros, sigue),
            )}
          />
        ) : (
          <ErrorDelDetalle error={lista.error} />
        )}
      </Pila>
    );
  });
}
