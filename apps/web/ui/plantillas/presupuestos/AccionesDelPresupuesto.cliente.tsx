"use client";

import { useActionState, useEffect } from "react";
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
import { t, type EstadoEnPantalla } from "./modelo-de-presupuestos";
import { rutaDeEditarPresupuesto, rutaDeReemplazarPresupuesto } from "./rutas-de-presupuestos";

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

/** «Aceptado» no pide motivo: un botón que envía una vez (apagado mientras envía; repetirlo no escribe de nuevo). */
function Aceptar({ accion }: Readonly<{ accion: AccionConMotivo }>) {
  const [resultado, enviar, enviando] = useActionState(accion, INICIAL);
  const ruta = resultado.estado === "HECHO" ? resultado.ruta : null;
  useEffect(() => {
    if (ruta !== null) window.location.assign(ruta);
  }, [ruta]);
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={3}>
          {resultado.estado === "ERROR" ? <ErrorDeRespuesta error={resultado.error} /> : null}
          <Boton tipo="submit" enviando={enviando || resultado.estado === "HECHO"}>
            {t("presupuestos.accion.aceptado")}
          </Boton>
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}

/** Lo que se puede hacer con un presupuesto según su estado (P3). Mostrar no es autorizar: el servidor decide y revalida cada acción. */
export function AccionesDelPresupuesto({
  id,
  estado,
  anular,
  aceptar,
  rechazar,
}: Readonly<{
  id: string;
  estado: EstadoEnPantalla;
  anular: AccionConMotivo;
  aceptar: AccionConMotivo;
  rechazar: AccionConMotivo;
}>) {
  if (estado === "RECHAZADO" || estado === "ANULADO") return null;
  return (
    <Pila separacion={3}>
      {estado === "BORRADOR" ? (
        <EnlaceDeAccion href={rutaDeEditarPresupuesto(id)}>
          {t("presupuestos.accion.editar")}
        </EnlaceDeAccion>
      ) : null}
      {estado === "ENVIADO" ? (
        <>
          <Aceptar accion={aceptar} />
          <HojaConMotivo accion={rechazar} rotulo={t("presupuestos.accion.rechazado")} />
        </>
      ) : null}
      {estado === "ENVIADO" || estado === "ACEPTADO" ? (
        <EnlaceDeAccion href={rutaDeReemplazarPresupuesto(id)} variante="secundaria">
          {t("presupuestos.accion.reemplazar")}
        </EnlaceDeAccion>
      ) : null}
      <HojaConMotivo accion={anular} rotulo={t("presupuestos.accion.anular")} />
    </Pila>
  );
}
