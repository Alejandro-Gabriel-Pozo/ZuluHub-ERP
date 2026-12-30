import { textosDeCobrar } from "../../../../../../../ui/plantillas/cobrar/textos-de-cobrar";
import { LARGO_MAXIMO_DE_LA_EXPLICACION } from "../../../../../../../../../src/modulos/cierre/publico";
import { errorDeCodigo } from "../../../../../../../../../src/capacidades/experiencia/respuesta";
import { FranjaDelServicioDeLaPagina } from "../../../../../../../pantallas/franja-del-servicio";
import { conTitulo, pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import {
  puedeAdministrarImpresoras,
  puedeCambiarDeMesa,
  puedeEnviarAComandas,
  puedeImprimir,
  puedeReimprimir,
} from "../../../../../../../servidor/modulos";
import {
  cargarElMapaDeMesas,
  cargarLaCapacidadDelSalon,
  cargarLaFichaDeLaMesa,
  nuevoIdDeCuentaDeMesa,
} from "../../../../../../../servidor/salon";
import {
  puedeCerrarSinConsumo,
  puedeCobrarLaMesa,
  puedeDividirCuentas,
  puedeUnirMesas,
} from "../../../../../../../servidor/ofertas-de-salon";
import {
  cargarLaVentaRapida,
  cargarLasPromocionesParaVender,
} from "../../../../../../../servidor/venta-rapida";
import { armarLosTextosDeImprimir } from "../../../../../../../ui/patrones/papel/textos-de-imprimir";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import {
  armarLaMesa,
  mesasLibresParaElCambio,
  mesasParaUnir,
  textosDeLaMesa,
} from "../../../../../../../ui/plantillas/salon/modelo-de-la-mesa";
import { armarLaCapacidadDeLaMesa } from "../../../../../../../ui/plantillas/salon/modelo-de-la-capacidad";
import { RUTA_DE_IMPRESORAS } from "../../../../../../../ui/plantillas/salon/modelo-de-impresoras";
import { textosDeDividir } from "../../../../../../../ui/plantillas/salon/textos-de-dividir";
import { PantallaDeLaMesa } from "../../../../../../../ui/plantillas/salon/PantallaDeLaMesa.cliente";
import { textosDeVentaDePromocion } from "../../../../../../../ui/plantillas/venta/textos-de-venta-de-promocion";
import { textosDeLaVenta } from "../../../../../../../ui/plantillas/venta/modelo-de-venta-rapida";
import {
  agregarAlPedidoAccion,
  agregarPromocionAlPedidoAccion,
  anularItemEnviadoAccion,
  corregirComensalesAccion,
  dividirCuentaAccion,
  cambiarDeMesaAccion,
  cerrarSinConsumoAccion,
  cambiarNotaAccion,
  cambiarSalidaAccion,
  unirMesasAccion,
  declararImpresionAccion,
  enviarACocinaAccion,
  imprimirDocumentoAccion,
  imprimirCuentaAccion,
  liberarMesaAccion,
  papelDelDocumentoAccion,
  pedirQueSalgaAccion,
  quitarSinEnviarAccion,
  reimprimirDocumentoAccion,
  tomarPedidoAccion,
} from "../../../../acciones-de-salon";
import { VolverAlSalon } from "../../../../../../../ui/plantillas/salon/VolverAlSalon.cliente";
import { cotizarElCarritoAccion } from "../../../../acciones-de-venta-rapida";

type PropsDePagina = Readonly<{ params: Promise<{ mesaId: string }> }>;

// `/salon/cuenta/[mesaId]` (SAL-B; maquetas `salon.html` y `salida.html`): la ficha de una mesa de la sucursal con la que se trabaja. La empresa, la persona y la sucursal las pone el servidor (nunca la dirección: de ella
// solo se lee el id de la mesa, que el servidor valida contra el mapa de la sucursal; una mesa de otra sucursal o que no existe da el genérico). El permiso (`mesas.ver`), la perilla `salon` y el módulo los decide la
// consulta. Lo que se ofrece para agregar es lo de la venta rápida (`productos.ver`); si no se puede leer, la mesa se muestra sin «agregar». «Cambiar de mesa» solo se ofrece a quien puede (`salon.cambiar_mesa`).
// Sin servicio abierto, arriba se ofrece «Abrir servicio» (la franja del salón, sin «Cerrar»). El id de la cuenta de «Tomar pedido» lo fija esta página una vez (recargar es otro intento). SAL-C suma la cocina: enviar, pedir que salga, anular un ítem enviado, imprimir y copiar (cada botón solo a quien puede).
export default async function PaginaDeLaMesa({ params }: PropsDePagina) {
  const { mesaId } = await params;
  return pantallaDeOperacion({ titulo: "salon.texto.grupo_salon" }, async ({ contexto }) => {
    const ficha = await cargarLaFichaDeLaMesa({ mesaId });
    if (!ficha.ok) {
      return (
        <>
          <VolverAlSalon />
          <ErrorDelDetalle error={ficha.error} />
        </>
      );
    }
    const mesa = armarLaMesa({}, ficha.dato);
    const conCuenta = mesa.modo === "CON_CUENTA";
    // En una mesa dividida también se agrega y se envía, sobre una cuenta sin cobrar (DEC-SAL-016); unir, dividir y cambiar de mesa siguen siendo solo de la mesa con una cuenta.
    const conPedido = conCuenta || mesa.cuentasHijas.some((c) => !c.cobrada);
    const venta = conPedido ? await cargarLaVentaRapida(contexto) : null;
    const promociones = conPedido ? await cargarLasPromocionesParaVender(contexto) : null;
    const catalogo =
      venta?.ok === true && !venta.dato.incompleta
        ? {
            secciones: venta.dato.secciones,
            productos: venta.dato.productos,
            textos: textosDeLaVenta(),
            cotizar: cotizarElCarritoAccion,
            textosDeCero: textosDeCobrar(),
            // Si la lectura de promociones falla, la mesa se arma igual sin ellas (no se apaga la venta por una lectura caída).
            ...(promociones?.ok === true
              ? {
                  promociones: {
                    lista: promociones.dato,
                    textos: textosDeVentaDePromocion(),
                    accion: agregarPromocionAlPedidoAccion,
                  },
                }
              : {}),
          }
        : null;
    const libres =
      conCuenta && (await puedeCambiarDeMesa(contexto))
        ? await cargarElMapaDeMesas({ filtro: "LIBRES" })
        : null;
    // Lo que la persona puede hacer con la cocina: solo ayudas que apagan o quitan botones (el servidor decide cada acción).
    const cocina = {
      enviar: conPedido && (await puedeEnviarAComandas(contexto)),
      imprimir: conPedido && (await puedeImprimir(contexto)),
      reimprimir: conCuenta && (await puedeReimprimir(contexto)),
      cobrar: (conCuenta || mesa.cuentasHijas.length > 0) && (await puedeCobrarLaMesa(contexto)),
      unir: conCuenta && (await puedeUnirMesas(contexto)),
      dividir: conCuenta && (await puedeDividirCuentas(contexto)),
      cerrarSinConsumo: conPedido && (await puedeCerrarSinConsumo(contexto)),
    };
    // Las mesas a las que se puede unir esta: solo si se ofrece unir; si no se pudo leer el mapa, no se ofrece.
    const mapa = cocina.unir ? await cargarElMapaDeMesas({ filtro: "TODAS" }) : null;
    const paraUnir = mapa?.ok === true ? mesasParaUnir({}, mapa.dato.mesas, mesaId) : null;
    // Sillas y comensales de cada mesa (para proponer la suma al unir): una ayuda, si no se pudo leer se arma sin las demás mesas.
    const deLaSucursal = await cargarLaCapacidadDelSalon(contexto);
    const capacidad = armarLaCapacidadDeLaMesa(
      ficha.dato,
      deLaSucursal.ok ? deLaSucursal.dato.mesas : [],
    );
    const configurarImpresoras = conPedido && (await puedeAdministrarImpresoras(contexto));
    return conTitulo(
      mesa.titulo,
      <>
        <FranjaDelServicioDeLaPagina contexto={contexto} soloParaAbrir />
        {venta !== null && catalogo === null ? (
          <ErrorDelDetalle
            error={venta.ok ? errorDeCodigo("VENTAS_ACCION_NO_PERMITIDA") : venta.error}
          />
        ) : null}
        <PantallaDeLaMesa
          mesaId={mesaId}
          mesa={mesa}
          textos={textosDeLaMesa()}
          textosDeDividir={textosDeDividir()}
          acciones={{
            tomarPedido: tomarPedidoAccion,
            corregirComensales: corregirComensalesAccion,
            agregar: agregarAlPedidoAccion,
            cambiarSalida: cambiarSalidaAccion,
            cambiarNota: cambiarNotaAccion,
            quitar: quitarSinEnviarAccion,
            liberar: liberarMesaAccion,
            cambiarDeMesa: cambiarDeMesaAccion,
            unir: unirMesasAccion,
            dividir: dividirCuentaAccion,
            cerrarSinConsumo: cerrarSinConsumoAccion,
            imprimirCuenta: imprimirCuentaAccion,
            enviar: enviarACocinaAccion,
            pedirQueSalga: pedirQueSalgaAccion,
            anular: anularItemEnviadoAccion,
            imprimir: imprimirDocumentoAccion,
            reimprimir: reimprimirDocumentoAccion,
            declarar: declararImpresionAccion,
            papel: papelDelDocumentoAccion,
          }}
          textosDeImprimir={armarLosTextosDeImprimir()}
          puede={cocina}
          mesasParaUnir={paraUnir}
          largoMaximoDelMotivo={LARGO_MAXIMO_DE_LA_EXPLICACION}
          capacidad={capacidad}
          rutaDeImpresoras={configurarImpresoras ? RUTA_DE_IMPRESORAS : null}
          cuentaNuevaId={nuevoIdDeCuentaDeMesa()}
          mesasLibres={
            libres?.ok === true
              ? mesasLibresParaElCambio({}, libres.dato.mesas, mesaId)
              : libres === null
                ? null
                : []
          }
          catalogo={catalogo}
        />
      </>,
    );
  });
}
