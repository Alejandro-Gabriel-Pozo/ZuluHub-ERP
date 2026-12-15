"use client";

import { useActionState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { Insignia } from "../../componentes/Insignia";
import { BotonDeFilaDeProducto } from "./BotonDeFilaDeProducto.cliente";
import estilos from "./PantallasDeSecciones.module.css";
import { CAMPO_DE_QUITAR, type UnaSeccionArmada } from "./modelo-de-secciones";
import { sinReiniciar } from "../../patrones/sin-reinicio";

export type PropsDeListaDeProductosDeSeccion = Readonly<{
  productos: UnaSeccionArmada["productos"];
  quitar: UnaSeccionArmada["quitar"];
  /** La acción de servidor (`quitarProductoDeSeccionAccion` ligada a la sección y a los productos como la persona los vio). */
  accion: AccionDeFormulario;
  /** La acción de «No ofrecer hoy» / «Volver a ofrecer» (`noOfrecerHoyAccion` ligada a la sección): recibe el producto y el ESTADO que se quiere (`fuera`; no alterna). Sin ella los productos no llevan ese botón. */
  accionDeOferta?: AccionDeOferta;
}>;

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };

/** La acción de «No ofrecer hoy» / «Volver a ofrecer»: el producto y el estado que se quiere (no alterna: repetirla da lo mismo). */
export type AccionDeOferta = (
  productoId: string,
  fuera: boolean,
) => Promise<Readonly<{ error: ErrorPublico | null }>>;

/**
 * Los productos de una sección, en orden alfabético, cada uno con «Quitar» (maqueta `productos-secciones.html`). Un solo formulario: cada botón lo envía con su producto. Sin aviso de éxito (el
 * producto sale de la lista, DDD 12/11, punto 1 de la fila 61); un error (una versión vieja, sin permiso) sale debajo con el patrón común y la página se vuelve a pedir. Sin textos propios.
 */
export function ListaDeProductosDeSeccion({
  productos,
  quitar,
  accion,
  accionDeOferta,
}: PropsDeListaDeProductosDeSeccion) {
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  // «No ofrecer hoy» manda a SU acción (`formAction` del botón: el producto y el estado van por el cierre, no por un campo) pero comparte el formulario, el aviso de envío y el lugar del error con «Quitar»: un solo toque a la vez.
  const [resultadoDeOferta, enviarOferta, enviandoOferta] = useActionState(
    (
      _previo: Readonly<{ error: ErrorPublico | null }>,
      pedido: Readonly<{ id: string; fuera: boolean }>,
    ) =>
      accionDeOferta === undefined
        ? Promise.resolve(SIN_ERROR)
        : accionDeOferta(pedido.id, pedido.fuera),
    SIN_ERROR,
  );
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando || enviandoOferta}>
        <ul className={estilos["productos"]}>
          {productos.map((p) => (
            <li key={p.id} className={estilos["producto"]}>
              <span
                id={`nombre-de-producto-${p.id}`}
                className={
                  p.oferta === null
                    ? estilos["nombre"]
                    : p.oferta.fuera
                      ? `${estilos["nombreDeFila"]} ${estilos["nombreFuera"]}`
                      : estilos["nombreDeFila"]
                }
              >
                {p.nombre}
              </span>
              {p.oferta === null || p.oferta.aviso === null ? null : (
                <Insignia tono="aviso">{p.oferta.aviso}</Insignia>
              )}
              {p.oferta === null ? null : (
                <BotonDeFilaDeProducto
                  apagado={p.oferta.apagado}
                  forma="boton"
                  accion={() => enviarOferta({ id: p.id, fuera: !(p.oferta?.fuera ?? false) })}
                  id={`oferta-de-producto-${p.id}`}
                  etiquetadoPor={`oferta-de-producto-${p.id} nombre-de-producto-${p.id}`}
                >
                  {p.oferta.boton}
                </BotonDeFilaDeProducto>
              )}
              <BotonDeFilaDeProducto
                campo={CAMPO_DE_QUITAR}
                valor={p.id}
                apagado={quitar.apagado}
                forma="enlace"
                etiqueta={p.etiquetaDeQuitar}
              >
                {quitar.texto}
              </BotonDeFilaDeProducto>
            </li>
          ))}
        </ul>
        {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
        {resultadoDeOferta.error === null || accionDeOferta === undefined ? null : (
          <ErrorDeRespuesta error={resultadoDeOferta.error} />
        )}
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}
