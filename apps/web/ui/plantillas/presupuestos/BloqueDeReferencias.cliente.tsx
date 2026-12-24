"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { TOPE_DE_BYTES_DE_ARCHIVO_DE_FORMULARIO } from "../../../../../src/primitivas/archivos/tope-de-formulario";
import { Boton } from "../../componentes/Boton.cliente";
import { CampoDeArchivo } from "../../componentes/CampoDeArchivo";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { Superposicion } from "../../patrones/Superposicion";
import type { ResultadoDeHoja } from "../../patrones/HojaDeAccionConMotivo.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import type { AccionConMotivo } from "./AccionesDelPresupuesto.cliente";
import { t } from "./modelo-de-presupuestos";
import { rutaDeLaReferencia } from "./rutas-de-presupuestos";
import estilos from "./Presupuestos.module.css";

export type ReferenciaEnPantalla = Readonly<{
  situacion: "ARCHIVO" | "CONFIRMADA" | "SIN_CARGAR";
  version: number;
}>;

/** Las tres cosas que se pueden hacer con una referencia; cada una con su propia clave, puesta por la página. */
export type AccionesDeReferencia = Readonly<{
  adjuntar: AccionConMotivo;
  confirmar: AccionConMotivo;
  quitar: AccionConMotivo;
}>;

const INICIAL: ResultadoDeHoja = { estado: "INICIAL" };

/**
 * Un formulario que envía una vez; al terminar la ficha se vuelve a leer. Con `conArchivo`, el botón se enciende cuando hay un archivo que entra. Con `pregunta`, el botón abre un cuadro y solo
 * envía el que está adentro (DEC-VEN-138); mientras envía el cuadro no se cierra.
 */
function Envio({
  accion,
  rotulo,
  conArchivo = false,
  pregunta = null,
}: Readonly<{
  accion: AccionConMotivo;
  rotulo: string;
  conArchivo?: boolean;
  pregunta?: string | null;
}>) {
  const [resultado, enviar, enviando] = useActionState(accion, INICIAL);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [abierta, setAbierta] = useState(false);
  const router = useRouter();
  const ruta = resultado.estado === "HECHO" ? resultado.ruta : null;
  useEffect(() => {
    if (ruta !== null) window.location.assign(ruta);
    else if (resultado.estado === "ERROR") router.refresh();
  }, [ruta, resultado, router]);
  const entra =
    archivo !== null && archivo.size > 0 && archivo.size <= TOPE_DE_BYTES_DE_ARCHIVO_DE_FORMULARIO;
  const formulario = (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={pregunta === null ? 2 : 3}>
          {resultado.estado === "ERROR" ? <ErrorDeRespuesta error={resultado.error} /> : null}
          {conArchivo ? (
            <CampoDeArchivo
              dato="archivo-de-referencia-del-presupuesto"
              etiqueta={t("presupuestos.referencia.archivo")}
              nombre="archivo"
              aceptar="application/pdf,image/png,image/jpeg"
              alElegir={setArchivo}
              error={
                archivo !== null && archivo.size > TOPE_DE_BYTES_DE_ARCHIVO_DE_FORMULARIO
                  ? t("presupuestos.referencia.archivo_grande")
                  : undefined
              }
            />
          ) : null}
          {pregunta === null ? null : (
            <Boton variante="secundaria" deshabilitado={enviando} alTocar={() => setAbierta(false)}>
              {t("catalogo.accion.cancelar")}
            </Boton>
          )}
          <Boton
            tipo="submit"
            variante={pregunta === null ? "secundaria" : "peligro"}
            deshabilitado={conArchivo && !entra}
            enviando={enviando || resultado.estado === "HECHO"}
          >
            {rotulo}
          </Boton>
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
  if (pregunta === null) return formulario;
  return (
    <>
      <Boton variante="secundaria" alTocar={() => setAbierta(true)}>
        {rotulo}
      </Boton>
      <Superposicion
        abierta={abierta}
        titulo={pregunta}
        proposito="confirmar"
        alCerrar={() => setAbierta(false)}
        cerrable={!enviando}
        etiquetaDeCerrar={t("vidriera.producto.cerrar")}
      >
        {formulario}
      </Superposicion>
    </>
  );
}

/**
 * La orden de compra y el expediente de un presupuesto (P6): el archivo adjunto o la confirmación de que están. No dependen de la firma. `acciones: null` (rechazado o anulado) solo deja ver.
 */
export function BloqueDeReferencia({
  presupuestoId,
  clase,
  referencia,
  acciones,
}: Readonly<{
  presupuestoId: string;
  clase: "ORDEN_DE_COMPRA" | "EXPEDIENTE";
  referencia: ReferenciaEnPantalla;
  acciones: AccionesDeReferencia | null;
}>) {
  const titulo = t(
    clase === "ORDEN_DE_COMPRA"
      ? "presupuestos.referencia.orden_de_compra"
      : "presupuestos.referencia.expediente",
  );
  const { situacion } = referencia;
  return (
    <section aria-label={titulo} className={estilos["seccion"]}>
      <Pila separacion={2}>
        <Texto como="h3">{titulo}</Texto>
        {situacion === "CONFIRMADA" ? (
          <Texto>{t("presupuestos.referencia.marcado_sin_archivo")}</Texto>
        ) : null}
        {situacion === "ARCHIVO" ? (
          <>
            <Texto>{t("presupuestos.referencia.archivo")}</Texto>
            <EnlaceDeAccion href={rutaDeLaReferencia(presupuestoId, clase)} variante="secundaria">
              {t("presupuestos.referencia.descargar")}
            </EnlaceDeAccion>
          </>
        ) : null}
        {acciones === null ? null : (
          <>
            {/* Con un archivo cargado no hay selector vacío: para cambiarlo se quita y se adjunta otro, y queda el historial. */}
            {situacion === "ARCHIVO" ? null : (
              <Envio
                accion={acciones.adjuntar}
                rotulo={t("presupuestos.referencia.adjuntar")}
                conArchivo
              />
            )}
            {situacion === "SIN_CARGAR" ? (
              <Envio
                accion={acciones.confirmar}
                rotulo={t("presupuestos.referencia.marcar_sin_archivo")}
              />
            ) : (
              <Envio
                accion={acciones.quitar}
                rotulo={t("presupuestos.referencia.quitar")}
                pregunta={
                  situacion === "ARCHIVO" ? t("presupuestos.referencia.pregunta_quitar") : null
                }
              />
            )}
          </>
        )}
      </Pila>
    </section>
  );
}
