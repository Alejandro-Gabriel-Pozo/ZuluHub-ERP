import { VolverALaReserva } from "../../../../../../ui/plantillas/reservas/VolverALaReserva.cliente";
import { rutaDeLaReserva } from "../../../../../../ui/plantillas/reservas/rutas-de-reservas";
import { errorDeCodigo } from "../../../../../../../../src/capacidades/experiencia/respuesta";
import { FranjaDelServicioDeLaPagina } from "../../../../../../pantallas/franja-del-servicio";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cobroDeLaPagina } from "../../../../../../servidor/cobrar";
import { sucursalDelPedido } from "../../../../../../servidor/sucursal-elegida";
import { clientesParaVenderDeLaPagina } from "../../../../../../servidor/vender-a-cuenta";
import { venderLaVentaALaHabitacionAccion } from "../../../acciones-de-cargar-a-la-habitacion";
import { cargaDeLaPagina } from "../../../../../../servidor/cargar-a-la-habitacion";
import { ProveedorDeCargaALaHabitacion } from "../../../../../../ui/plantillas/cobrar/useVentaSinCobro.cliente";
import {
  ofertaConNombreDelPermiso,
  puedeLaAccion,
} from "../../../../../../servidor/permisos-de-la-persona";
import { ProveedorDelPermisoDeDevolver } from "../../../../../../ui/patrones/PermisoDeDevolver.cliente";
import { accionesDeLaPantallaDeCaja } from "../../../../../../servidor/ofertas-de-caja";
import {
  cargarLaVentaRapida,
  cargarLasPromocionesParaVender,
} from "../../../../../../servidor/venta-rapida";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { RUTA_DE_LA_CAJA } from "../../../../../../ui/plantillas/caja/lista-de-caja";
import { textosDeCobrar } from "../../../../../../ui/plantillas/cobrar/textos-de-cobrar";
import { textosDeVenderACuenta } from "../../../../../../ui/plantillas/cobrar/textos-de-vender-a-cuenta";
import { textosDeLaVenta } from "../../../../../../ui/plantillas/venta/modelo-de-venta-rapida";
import { textosDeVentaDePromocion } from "../../../../../../ui/plantillas/venta/textos-de-venta-de-promocion";
import { VentaRapidaConRecuperacion } from "../../../../../../ui/plantillas/venta/VentaRapidaConRecuperacion.cliente";
import {
  anularElTicketAccion,
  cobrarLaVentaAccion,
  papelDelTicketAccion,
  verLaVentaDeLaCuentaAccion,
} from "../../../acciones-de-cobrar";
import {
  venderLaVentaACuentaAccion,
  verElClienteParaVenderAccion,
} from "../../../acciones-de-vender-a-cuenta";
import {
  cotizarElCarritoAccion,
  verElCobroDeLaVentaAccion,
} from "../../../acciones-de-venta-rapida";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// `/ventas/venta-rapida`: la venta rápida del mostrador (maqueta `venta-rapida-v4.html`): armar la cuenta y cobrarla (hoja de cobro, `ui/plantillas/cobrar/`). Muestra lo que el servidor ofrece en la sucursal elegida en este
// dispositivo (`productos.ver`, dentro del alcance de la persona); la cuenta se cotiza en el servidor (`ventas.ver`). Cuando hay más productos que los que una carga trae (`incompleta`) no se
// muestra una lista que parezca completa: no hay texto aprobado para avisarlo, así que cierra con el genérico (SUPUESTO, DEC-0479).
export default async function PaginaDeLaVentaRapida({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Desde la reserva llegan dos ids (`rutaDeCargarALaHabitacion`): la habitación que se elige sola y la reserva a la que se vuelve. Nunca una dirección.
  const { estadia, reserva } = await searchParams;
  return pantallaDeOperacion({ titulo: "ventas.venta.titulo" }, async ({ contexto }) => {
    // «Volver» a la reserva de la que se vino: también si la venta no abre.
    const volver =
      typeof reserva === "string" && ES_UUID.test(reserva) ? (
        <VolverALaReserva href={rutaDeLaReserva(reserva)} />
      ) : null;
    const conVolver = (error: Parameters<typeof ErrorDelDetalle>[0]["error"]) => (
      <>
        {volver}
        <ErrorDelDetalle error={error} />
      </>
    );
    const venta = await cargarLaVentaRapida(contexto);
    if (!venta.ok) return conVolver(venta.error);
    if (venta.dato.incompleta) return conVolver(errorDeCodigo("VENTAS_ACCION_NO_PERMITIDA"));
    // Las promociones: si la lectura falla, la venta se arma igual sin ellas (no se apaga el mostrador por una lectura caída).
    const promociones = await cargarLasPromocionesParaVender(contexto);
    // La hoja de cobro: si la lectura falla, sale cerrada (el genérico) y la venta se arma igual (nunca se asume una caja).
    const cobro = await cobroDeLaPagina(contexto);
    // «Vender a cuenta corriente»: solo si la persona puede cargar a cuenta (lo decide el servidor: sin el permiso, o con el módulo cerrado, la lectura sale en el genérico) y hay clientes que elegir.
    const clientes = await clientesParaVenderDeLaPagina(contexto);
    const permisoDeDevolver = await ofertaConNombreDelPermiso(contexto, "devoluciones.registrar");
    const leida = await cargaDeLaPagina(contexto, venderLaVentaALaHabitacionAccion);
    // Solo se elige sola si el servidor la ofrece: es de esta sucursal y tiene el huésped en la casa.
    // El campo de importe solo para quien puede cambiarlo (DEC-VEN-196); el servidor lo vuelve a exigir al cargar.
    const cambioDeImporte = (await puedeLaAccion(contexto, "estadias.cambiar_importe_al_cargar"))
      ? { cotizar: cotizarElCarritoAccion, productos: venta.dato.productos }
      : undefined;
    const carga =
      leida === undefined
        ? leida
        : {
            ...leida,
            cambioDeImporte,
            ...(typeof estadia === "string" ? { elegidaDeEntrada: estadia } : {}),
          };
    const sucursal = await sucursalDelPedido(contexto);
    return (
      <ProveedorDelPermisoDeDevolver permiso={permisoDeDevolver}>
        <ProveedorDeCargaALaHabitacion carga={carga}>
          {volver}
          <FranjaDelServicioDeLaPagina contexto={contexto} conOtraAccionPrincipal />
          <VentaRapidaConRecuperacion
            quien={`${contexto.personaId ?? ""}:${sucursal.ok ? sucursal.dato.efectiva : ""}`}
            preguntar={verLaVentaDeLaCuentaAccion}
            secciones={venta.dato.secciones}
            productos={venta.dato.productos}
            textos={textosDeLaVenta()}
            promociones={
              promociones.ok
                ? { lista: promociones.dato, textos: textosDeVentaDePromocion() }
                : undefined
            }
            cotizar={cotizarElCarritoAccion}
            cobro={{
              // Si la lectura falla, la venta se arma igual y cobrar queda cerrado (la jornada se asume abierta: no se apaga la venta por una lectura caída).
              preparado: cobro.ok ? cobro.dato : { estado: "NO_PERMITIDO" },
              releer: verElCobroDeLaVentaAccion,
              textos: textosDeCobrar(),
              cobrar: cobrarLaVentaAccion,
              anular: anularElTicketAccion,
              imprimir: papelDelTicketAccion,
              aCuenta:
                clientes.ok && clientes.dato.clientes.length > 0
                  ? {
                      clientes: clientes.dato.clientes,
                      verCliente: verElClienteParaVenderAccion,
                      confirmar: venderLaVentaACuentaAccion,
                      textos: textosDeVenderACuenta(),
                    }
                  : undefined,
              // «Abrir caja» solo a quien puede abrirla (DEC-0502); la pantalla de Caja vuelve a autorizar.
              rutaParaAbrirLaCaja: (await accionesDeLaPantallaDeCaja(contexto)).abrir
                ? RUTA_DE_LA_CAJA
                : null,
            }}
          />
        </ProveedorDeCargaALaHabitacion>
      </ProveedorDelPermisoDeDevolver>
    );
  });
}
