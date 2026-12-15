"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { ErrorDelDetalle } from "../../patrones/ErrorDelDetalle";
import { RegionDeEstado } from "../../patrones/RegionDeEstado";
import { Superposicion } from "../../patrones/Superposicion";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import estilos from "./DetalleDelPuntoDeVenta.module.css";
import type { OfertaDeAccion } from "./modelo-de-puntos-de-venta";
import { useEnvioFijado } from "./useEnvioFijado";

type Accion = (pedido: unknown) => Promise<Respuesta<unknown>>;

export type PropsDePasarAProduccion = Readonly<{
  punto: Readonly<{ id: string; version: number }>;
  /** La acción del servidor: lleva la versión que vio la pantalla y el servidor vuelve a verificarlo todo con ARCA (D-77). */
  cambiarAmbiente: Accion;
  /** Qué deja hacer hoy el servidor (módulo y permisos). Solo una ayuda: el guard decide. */
  oferta: OfertaDeAccion;
  /** Apagado desde afuera (la pantalla de «Activar facturación» lo apaga mientras algún paso no está listo). */
  apagado?: boolean;
  /** Dónde cae el foco cuando el cambio sale bien y el botón desaparece al refrescar. */
  alTerminarBien?: () => void;
}>;

/**
 * «Pasar a producción» con su ventana de confirmación (D-48): avisa que de producción no se vuelve, sin segundo factor. Vive acá, y no
 * en el detalle del punto de venta, porque ahora lo usa «Activar facturación» (DEC-FIS-049), que es donde se llega al botón final. El pedido
 * se fija en el primer toque y se reenvía igual si la respuesta no llegó (`useEnvioFijado`): dos toques seguidos son un solo envío. Al terminar
 * bien se pide de nuevo la pantalla; ante «versión desactualizada» también, para ver lo último.
 */
export function PasarAProduccion({
  punto,
  cambiarAmbiente,
  oferta,
  apagado = false,
  alTerminarBien,
}: PropsDePasarAProduccion) {
  const router = useRouter();
  const idDeLaDescripcion = useId();
  const [ventanaAbierta, setVentanaAbierta] = useState(false);
  const envolturaDelBoton = useRef<HTMLSpanElement>(null);
  const estabaAbierta = useRef(false);
  const ambiente = useEnvioFijado<object, unknown>(cambiarAmbiente);

  const rechazo = ambiente.envio.estado.tipo === "rechazado" ? ambiente.envio.estado.rechazo : null;
  const hecho = ambiente.envio.estado.tipo === "hecho";
  const incierto = ambiente.envio.estado.tipo === "incierto";
  const desactualizado = rechazo !== null && rechazo.codigo === "FISCAL_VERSION_DESACTUALIZADA";
  useEffect(() => {
    if (hecho || desactualizado) router.refresh();
  }, [hecho, desactualizado, router]);

  // Al cerrarse la ventana el foco vuelve al botón que la abrió (Safari no se lo da al tocarlo, así que se fija acá).
  useEffect(() => {
    if (estabaAbierta.current && !ventanaAbierta) {
      envolturaDelBoton.current?.querySelector("button")?.focus();
    }
    estabaAbierta.current = ventanaAbierta;
  }, [ventanaAbierta]);
  // Hecho el cambio: la ventana se cierra, el foco va a donde diga quien lo usa y el envío vuelve a reposo.
  const reiniciar = ambiente.envio.reiniciar;
  if (hecho && ventanaAbierta) setVentanaAbierta(false);
  useEffect(() => {
    if (!hecho) return;
    alTerminarBien?.();
    reiniciar();
  }, [hecho, reiniciar, alTerminarBien]);

  function cerrarLaVentana(): void {
    reiniciar();
    setVentanaAbierta(false);
  }

  return (
    <>
      <RegionDeEstado urgencia="cortes" ocupada={ambiente.envio.enCurso}>
        {incierto ? texto({}, "conexion.verificando") : null}
      </RegionDeEstado>
      <span ref={envolturaDelBoton}>
        <Boton
          variante="primaria"
          deshabilitado={!oferta.permitida || apagado}
          motivo={oferta.motivo ?? undefined}
          alTocar={() => {
            setVentanaAbierta(true);
          }}
        >
          {texto({}, "fiscal.pantalla.config_pv_pasar_a_produccion")}
        </Boton>
      </span>
      <Superposicion
        abierta={ventanaAbierta}
        titulo={texto({}, "fiscal.pantalla.config_pv_ventana_titulo")}
        proposito="confirmar"
        cerrable={!ambiente.envio.enCurso && !incierto}
        etiquetaDeCerrar={texto({}, "vidriera.producto.cerrar")}
        alCerrar={cerrarLaVentana}
        idDeLaDescripcion={idDeLaDescripcion}
      >
        <Pila separacion={4}>
          <Texto id={idDeLaDescripcion}>{texto({}, "error.fiscal_ambiente_no_vuelve")}</Texto>
          {rechazo === null ? null : <ErrorDelDetalle error={rechazo} />}
          {incierto ? <Texto>{texto({}, "conexion.verificando")}</Texto> : null}
          <div className={estilos["botones"]}>
            <Boton
              variante="secundaria"
              deshabilitado={ambiente.envio.enCurso || incierto}
              alTocar={cerrarLaVentana}
            >
              {texto({}, "fiscal.pantalla.config_pv_cancelar")}
            </Boton>
            <Boton
              enviando={ambiente.envio.enCurso}
              textoEnviando={texto({}, "fiscal.pantalla.config_pv_guardando")}
              deshabilitado={!ambiente.envio.enCurso && ambiente.envio.bloqueado}
              motivo={ambiente.envio.motivoQueNoPuede}
              alTocar={() => {
                ambiente.enviarCon({
                  puntoDeVentaId: punto.id,
                  ambiente: "PRODUCCION",
                  versionEsperada: punto.version,
                });
              }}
            >
              {texto({}, "fiscal.pantalla.config_pv_pasar_a_produccion")}
            </Boton>
          </div>
        </Pila>
      </Superposicion>
    </>
  );
}
