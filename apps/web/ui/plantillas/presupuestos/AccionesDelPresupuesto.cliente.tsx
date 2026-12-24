"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { TOPE_DE_CARACTERES_DEL_MOTIVO_DE_PRESUPUESTO } from "../../../../../src/primitivas/texto/textos-de-presupuesto";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import {
  HojaDeAccionConMotivo,
  type ResultadoDeHoja,
} from "../../patrones/HojaDeAccionConMotivo.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import { t, type EstadoEnPantalla } from "./modelo-de-presupuestos";
import {
  rutaDeEditarPresupuesto,
  rutaDelPdfDePresupuesto,
  rutaDeReemplazarPresupuesto,
} from "./rutas-de-presupuestos";

export type AccionConMotivo = (
  previo: ResultadoDeHoja,
  datos: FormData,
) => Promise<ResultadoDeHoja>;

const INICIAL: ResultadoDeHoja = { estado: "INICIAL" };

function HojaConMotivo({ accion, rotulo }: Readonly<{ accion: AccionConMotivo; rotulo: string }>) {
  return (
    <HojaDeAccionConMotivo
      accion={accion}
      inicial={INICIAL}
      botonDeAbrir={rotulo}
      botonDeConfirmar={rotulo}
      titulo={rotulo}
      textos={{ cancelar: t("catalogo.accion.cancelar"), cerrar: t("vidriera.producto.cerrar") }}
      campo={({ valor, alCambiar }) => (
        <Campo
          dato="motivo-del-presupuesto"
          etiqueta={t("presupuestos.campo.motivo")}
          nombre="motivo"
          valor={valor}
          largoMaximo={TOPE_DE_CARACTERES_DEL_MOTIVO_DE_PRESUPUESTO}
          alCambiar={alCambiar}
        />
      )}
    />
  );
}

/**
 * Un botón que envía una vez, sin pedir motivo («Aceptado» y «Firmar y marcar como enviado»): apagado mientras envía; repetirlo no escribe de nuevo. Con `pregunta` (aceptar uno vencido), el
 * primer toque solo pregunta y envía el segundo. Si el servidor lo rechaza (venció o cambió mientras se miraba), la ficha se vuelve a leer.
 */
function BotonQueEnvia({
  accion,
  rotulo,
  pregunta = null,
}: Readonly<{ accion: AccionConMotivo; rotulo: string; pregunta?: string | null }>) {
  const vencido = pregunta !== null;
  const [resultado, enviar, enviando] = useActionState(accion, INICIAL);
  const [preguntando, setPreguntando] = useState(false);
  const router = useRouter();
  const ruta = resultado.estado === "HECHO" ? resultado.ruta : null;
  useEffect(() => {
    if (ruta !== null) window.location.assign(ruta);
    else if (resultado.estado === "ERROR") router.refresh();
  }, [ruta, resultado, router]);
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={3}>
          {resultado.estado === "ERROR" ? <ErrorDeRespuesta error={resultado.error} /> : null}
          {vencido && !preguntando ? (
            <Boton
              key="preguntar"
              alTocar={() => {
                setPreguntando(true);
              }}
            >
              {rotulo}
            </Boton>
          ) : (
            <>
              {vencido ? <Texto>{pregunta}</Texto> : null}
              <Boton key="enviar" tipo="submit" enviando={enviando || resultado.estado === "HECHO"}>
                {rotulo}
              </Boton>
              {vencido ? (
                <Boton
                  variante="secundaria"
                  alTocar={() => {
                    setPreguntando(false);
                  }}
                >
                  {t("catalogo.accion.cancelar")}
                </Boton>
              ) : null}
            </>
          )}
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}

/** Lo que se puede hacer con un presupuesto según su estado (P3). Mostrar no es autorizar: el servidor decide y revalida cada acción. */
export function AccionesDelPresupuesto({
  id,
  estado,
  confirmarAlAceptar,
  conPdf,
  firmar,
  anular,
  aceptar,
  rechazar,
}: Readonly<{
  id: string;
  estado: EstadoEnPantalla;
  confirmarAlAceptar: boolean;
  conPdf: boolean;
  firmar: AccionConMotivo;
  anular: AccionConMotivo;
  aceptar: AccionConMotivo;
  rechazar: AccionConMotivo;
}>) {
  // Uno contestado sin firmar no tiene PDF que descargar.
  const descargar = conPdf ? (
    <EnlaceDeAccion href={rutaDelPdfDePresupuesto(id)} variante="secundaria">
      {t("presupuestos.accion.descargar")}
    </EnlaceDeAccion>
  ) : null;
  // La respuesta se registra sobre uno enviado o, sin firmar, sobre un borrador.
  const responder = (
    <>
      <BotonQueEnvia
        accion={aceptar}
        rotulo={t("presupuestos.accion.aceptado")}
        pregunta={confirmarAlAceptar ? t("presupuestos.aviso.aceptar_vencido") : null}
      />
      <HojaConMotivo accion={rechazar} rotulo={t("presupuestos.accion.rechazado")} />
    </>
  );
  // Uno rechazado conserva su PDF firmado; uno anulado no ofrece nada.
  if (estado === "ANULADO") return null;
  if (estado === "RECHAZADO") return descargar;
  return (
    <Pila separacion={3}>
      {estado === "BORRADOR" ? (
        <>
          <EnlaceDeAccion href={rutaDeEditarPresupuesto(id)}>
            {t("presupuestos.accion.editar")}
          </EnlaceDeAccion>
          <EnlaceDeAccion href={rutaDelPdfDePresupuesto(id)} variante="secundaria">
            {t("presupuestos.accion.ver_borrador")}
          </EnlaceDeAccion>
          <BotonQueEnvia accion={firmar} rotulo={t("presupuestos.accion.emitir_y_enviar")} />
          {responder}
        </>
      ) : null}
      {estado === "ENVIADO" || estado === "ACEPTADO" ? descargar : null}
      {estado === "ENVIADO" ? responder : null}
      {estado === "ENVIADO" || estado === "ACEPTADO" ? (
        <EnlaceDeAccion href={rutaDeReemplazarPresupuesto(id)} variante="secundaria">
          {t("presupuestos.accion.reemplazar")}
        </EnlaceDeAccion>
      ) : null}
      <HojaConMotivo accion={anular} rotulo={t("presupuestos.accion.anular")} />
    </Pila>
  );
}
