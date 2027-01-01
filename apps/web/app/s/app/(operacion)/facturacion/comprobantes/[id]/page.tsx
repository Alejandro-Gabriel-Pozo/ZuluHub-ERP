import type { ClaveAccion } from "../../../../../../../../../src/capacidades/modulos/catalogo";
import { errorDeCodigo } from "../../../../../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { reservaDeEstaFactura } from "../../../../../../../servidor/reserva-de-la-factura";
import { FORMA_DE_ID } from "../../../../../../../pantallas/comprobante-por-id";
import { conTitulo, pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { cargarComoSeCubrio } from "../../../../../../../servidor/cobertura-de-factura";
import { verElComprobante } from "../../../../../../../servidor/facturacion";
import { puedeEmitirNotasDeCredito } from "../../../../../../../servidor/modulos";
import { ofertaConNombreDelPermiso } from "../../../../../../../servidor/permisos-de-la-persona";
import {
  AccionesDelComprobante,
  type AccionDeGestion,
  type OfertaDeGestion,
} from "../../../../../../../ui/plantillas/facturacion/AccionesDelComprobante.cliente";
import { gestionDelComprobante } from "../../../../../../../ui/plantillas/facturacion/gestion-del-comprobante";
import {
  descartarComprobanteAccion,
  reintentarComprobanteAccion,
  resincronizarSerieAccion,
} from "../../../../acciones-de-facturacion";
import { BloqueDeCobertura } from "../../../../../../../ui/plantillas/facturacion/BloqueDeCobertura";
import { armarLaCobertura } from "../../../../../../../ui/plantillas/facturacion/modelo-de-cobertura";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import {
  accionDeAnularDelDetalle,
  porQueNoSeAnula,
} from "../../../../../../../ui/plantillas/facturacion/modelo-de-anulacion";
import {
  accionDeImprimirDelDetalle,
  armarElDetalle,
} from "../../../../../../../ui/plantillas/facturacion/modelo-del-detalle";
import { PantallaDeDetalleDeComprobante } from "../../../../../../../ui/plantillas/facturacion/PantallaDeDetalleDeComprobante";

// El detalle también es del módulo: «Comprobantes» queda marcado en la barra.
const OPCIONES = { titulo: "fiscal.pantalla.titulo", actual: "comprobantes" } as const;

// Detalle de un comprobante. El servidor decide empresa y permiso; el id es lo único que viene de la URL. Ofrece «Anular con nota de
// crédito» si la persona puede (acción de emitir notas de crédito, también con el módulo en solo lectura) y el comprobante es una
// factura o una nota de débito: habilitado si está Autorizada, apagado con su motivo si no (D-10, D-70). A una nota de crédito, nunca.
export default async function PaginaDeDetalleDeComprobante({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return pantallaDeOperacion(OPCIONES, async ({ contexto }) => {
    if (!FORMA_DE_ID.test(id)) {
      return <ErrorDelDetalle error={errorDeCodigo("FISCAL_COMPROBANTE_NO_ENCONTRADO")} />;
    }
    const respuesta = await verElComprobante({ comprobanteId: id });
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const dato = respuesta.dato;
    // A una nota de crédito no se le ofrece nada (ni se pregunta por los permisos); a los demás, solo si la persona puede emitir notas.
    const puedeAnular =
      porQueNoSeAnula(dato) !== "FISCAL_ASOCIADO_NO_ASOCIABLE" &&
      (await puedeEmitirNotasDeCredito(contexto));
    const gestiona = gestionDelComprobante({
      estado: dato.estado,
      serieBloqueada: dato.serie?.estado === "BLOQUEADA",
    });
    const oferta = async (
      corresponde: boolean,
      accion: ClaveAccion,
      enviar: AccionDeGestion,
    ): Promise<OfertaDeGestion | null> =>
      corresponde
        ? { ...(await ofertaConNombreDelPermiso(contexto, accion)), accion: enviar }
        : null;
    const gestion =
      !gestiona.descartar && !gestiona.resincronizar && !gestiona.reintentar ? null : (
        <AccionesDelComprobante
          resincronizar={await oferta(
            gestiona.resincronizar,
            "series.resincronizar",
            resincronizarSerieAccion.bind(
              null,
              { puntoDeVentaId: dato.puntoDeVentaId, tipo: dato.tipo, ambiente: dato.ambiente },
              dato.id,
            ),
          )}
          reintentar={await oferta(
            gestiona.reintentar,
            "comprobantes.reintentar",
            reintentarComprobanteAccion.bind(null, { comprobanteId: dato.id }),
          )}
          descartar={await oferta(
            gestiona.descartar,
            "comprobantes.descartar",
            descartarComprobanteAccion.bind(null, {
              comprobanteId: dato.id,
              versionEsperada: dato.version,
            }),
          )}
        />
      );
    // Con qué se cubrió: solo una factura autorizada puede haber dejado deuda. Si no se puede leer, el resto del comprobante se sigue viendo, con el error dicho.
    const cubierta =
      dato.estado === "AUTORIZADO" && dato.clase === "FACTURA"
        ? await cargarComoSeCubrio(dato.id)
        : null;
    const cobertura =
      cubierta === null ? null : !cubierta.ok ? (
        <ErrorDelDetalle error={cubierta.error} />
      ) : cubierta.dato === null ? null : (
        <BloqueDeCobertura cobertura={armarLaCobertura(cubierta.dato, id)} />
      );
    // La factura de una estadía lleva de vuelta a su reserva, a quien puede verla; «Volver» desde allá regresa acá.
    const reservaId =
      dato.origenTipo === "RESERVA" ? await reservaDeEstaFactura(contexto, dato.id) : null;
    // El título real es el único h1 (el de un error sigue siendo el genérico del catálogo).
    return conTitulo(
      armarElDetalle(dato, {}).titulo,
      <PantallaDeDetalleDeComprobante
        detalle={dato}
        anular={accionDeAnularDelDetalle({}, dato, puedeAnular)}
        imprimir={accionDeImprimirDelDetalle({}, dato)}
        gestion={gestion}
        cobertura={cobertura}
        reserva={
          reservaId === null
            ? null
            : {
                href: `/reservas/reserva?id=${reservaId}&factura=${dato.id}`,
                texto: texto({}, "reservas.reserva.ver_reserva"),
              }
        }
      />,
    );
  });
}
