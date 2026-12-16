import { redirect } from "next/navigation";
import { errorDeCodigo } from "../../../../../../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { pantallaDeOperacion } from "../../../../../../../../pantallas/operacion";
import { cargarLosPuntosDeVenta } from "../../../../../../../../servidor/configuracion-fiscal";
import { diagnosticarLaActivacion } from "../../../../../../../../servidor/facturacion";
import { accionesDePuntosDeVenta } from "../../../../../../../../servidor/modulos";
import { ActivarFacturacion } from "../../../../../../../../ui/plantillas/configuracion-fiscal/ActivarFacturacion.cliente";
import {
  RUTAS_DE_CONFIGURACION,
  rutaDeUnPuntoDeVenta,
} from "../../../../../../../../ui/plantillas/configuracion-fiscal/lista-de-lo-que-falta";
import { ConMigas } from "../../../../../../../../ui/plantillas/configuracion-fiscal/MigasDeConfiguracion";
import { armarActivarFacturacion } from "../../../../../../../../ui/plantillas/configuracion-fiscal/modelo-de-activar-facturacion";
import { tituloDelPuntoDeVenta } from "../../../../../../../../ui/plantillas/configuracion-fiscal/modelo-de-puntos-de-venta";
import { ErrorDelDetalle } from "../../../../../../../../ui/patrones/ErrorDelDetalle";
import { cambiarAmbienteAccion } from "../../../../../acciones-de-facturacion";
import { editarPuntoDeVentaAccion } from "../../../../../acciones-de-config-fiscal";

type PropsDePagina = Readonly<{ params: Promise<{ id: string }> }>;

// `/configuracion-fiscal/puntos-de-venta/[id]/activar`: «Activar facturación» (DEC-FIS-049). Al abrirse el servidor revisa, SIN escribir, los tres
// pasos para pasar el punto de venta de pruebas a producción. El id de la dirección es lo único que viene del navegador: se busca entre los
// puntos de venta del emisor de la empresa (uno ajeno o inexistente es «no encontrado»), y el diagnóstico vuelve a validar permiso y empresa.
// Uno que ya está en producción no tiene qué activar: vuelve a su detalle.
export default async function PaginaDeActivarFacturacion({ params }: PropsDePagina) {
  const { id } = await params;
  return pantallaDeOperacion({ titulo: "fiscal.pantalla.activar_titulo" }, async ({ contexto }) => {
    const puntos = await cargarLosPuntosDeVenta(contexto);
    if (!puntos.ok) return <ErrorDelDetalle error={puntos.error} />;
    const punto = puntos.dato.items.find((p) => p.id === id);
    if (punto === undefined) {
      return <ErrorDelDetalle error={errorDeCodigo("FISCAL_PUNTO_DE_VENTA_NO_ENCONTRADO")} />;
    }
    if (punto.ambiente === "PRODUCCION") redirect(rutaDeUnPuntoDeVenta(punto.id));
    const diagnostico = await diagnosticarLaActivacion(contexto, { puntoDeVentaId: punto.id });
    if (!diagnostico.ok) return <ErrorDelDetalle error={diagnostico.error} />;
    const acciones = await accionesDePuntosDeVenta(contexto);
    return (
      <ConMigas
        tramos={[
          { texto: texto({}, "fiscal.pantalla.config_titulo"), href: RUTAS_DE_CONFIGURACION.lista },
          {
            texto: texto({}, "fiscal.pantalla.config_puntos_de_venta"),
            href: RUTAS_DE_CONFIGURACION.puntosDeVenta,
          },
          { texto: tituloDelPuntoDeVenta(punto.numero), href: rutaDeUnPuntoDeVenta(punto.id) },
        ]}
      >
        <ActivarFacturacion
          armado={armarActivarFacturacion(diagnostico.dato)}
          punto={{ id: punto.id, version: punto.version }}
          editar={editarPuntoDeVentaAccion}
          cambiarAmbiente={cambiarAmbienteAccion}
          rutas={{
            certificado: RUTAS_DE_CONFIGURACION.certificado,
            datosFiscales: RUTAS_DE_CONFIGURACION.datosFiscales,
            detalle: rutaDeUnPuntoDeVenta(punto.id),
          }}
          ofertaDePasar={acciones.pasarAProduccion}
          ofertaDeUsar={acciones.editar}
        />
      </ConMigas>
    );
  });
}
