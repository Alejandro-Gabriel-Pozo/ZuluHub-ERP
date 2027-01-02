"use client";

import { useActionState, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  encabezadoDelSitioDesdeTexto,
  textoDelSitioDesdeTexto,
  tituloDeLasSucursalesDesdeTexto,
} from "../../../../../src/primitivas/texto/datos-de-sitio";
import { AreaDeTexto } from "../../componentes/AreaDeTexto";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import type { SitioArmado } from "./modelo-de-sitio";

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };

/** `maxLength` del navegador para el texto; la regla (y el contador) son de la primitiva. */
const LARGO_DEL_TEXTO = 1500;

/**
 * El contenido del sitio. Lo escrito vive acá: si otra persona guardó antes, la página vuelve con lo suyo y su versión, se muestra al lado y lo escrito NO se borra; volver
 * a guardar es una decisión con lo otro a la vista. Lo mal escrito se avisa antes (la misma regla del servidor, que vuelve a decidir).
 */
export function FormularioDeSitio({
  formulario,
  puedeAdministrar,
  accion,
}: Readonly<{
  formulario: SitioArmado["formulario"];
  puedeAdministrar: boolean;
  accion: AccionDeFormulario;
}>) {
  const [encabezado, setEncabezado] = useState(formulario.guardado.encabezado);
  const [tituloDeSucursales, setTitulo] = useState(formulario.guardado.tituloDeSucursales);
  const [texto, setTexto] = useState(formulario.guardado.texto);
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  const error = resultado.error;

  const malEncabezado = encabezado.trim() !== "" && !encabezadoDelSitioDesdeTexto(encabezado).ok;
  const malTitulo =
    tituloDeSucursales.trim() !== "" && !tituloDeLasSucursalesDesdeTexto(tituloDeSucursales).ok;
  const malTexto = texto.trim() !== "" && !textoDelSitioDesdeTexto(texto).ok;
  const sePuede =
    puedeAdministrar && encabezado.trim() !== "" && !malEncabezado && !malTitulo && !malTexto;
  const guardado = formulario.guardado;
  const pisaria =
    error?.codigo === "FISCAL_VERSION_DESACTUALIZADA" &&
    (guardado.encabezado !== encabezado ||
      guardado.tituloDeSucursales !== tituloDeSucursales ||
      guardado.texto !== texto);
  const contador = formulario.contador
    .replace("{usados}", String(texto.length))
    .replace("{maximo}", String(LARGO_DEL_TEXTO));

  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={3}>
          <Campo
            dato="titulo-del-sitio"
            etiqueta={formulario.encabezado}
            nombre="encabezado"
            valor={encabezado}
            alCambiar={setEncabezado}
            autoComplete="off"
            error={malEncabezado ? formulario.noSirve : undefined}
            deshabilitado={!puedeAdministrar}
          />
          <Campo
            dato="titulo-de-las-sucursales-del-sitio"
            etiqueta={formulario.tituloDeSucursales}
            nombre="tituloDeSucursales"
            valor={tituloDeSucursales}
            alCambiar={setTitulo}
            autoComplete="off"
            error={malTitulo ? formulario.noSirve : undefined}
            deshabilitado={!puedeAdministrar}
          />
          <AreaDeTexto
            dato="texto-del-sitio"
            etiqueta={formulario.texto}
            nombre="texto"
            valor={texto}
            alCambiar={setTexto}
            filas={10}
            largoMaximo={LARGO_DEL_TEXTO}
            ayuda={contador}
            error={malTexto ? formulario.noSirve : undefined}
            deshabilitado={!puedeAdministrar}
          />
          {/* El aviso común de versión manda a actualizar la pantalla, y acá eso borraría lo escrito: dice su propia salida. */}
          {error === null ? null : error.codigo === "FISCAL_VERSION_DESACTUALIZADA" ? (
            pisaria ? (
              <Aviso tono="peligro">
                <Texto>{formulario.otroGuardo}</Texto>
              </Aviso>
            ) : null
          ) : (
            <ErrorDeRespuesta error={error} />
          )}
          {pisaria ? (
            <Pila separacion={1}>
              <Texto como="h3" variante="subtitulo">
                {formulario.guardadoPorOtro}
              </Texto>
              <Texto>{guardado.encabezado}</Texto>
              <Texto>{guardado.tituloDeSucursales}</Texto>
              <Texto>{guardado.texto}</Texto>
            </Pila>
          ) : null}
          {sePuede ? (
            <BotonDeEnvio>{formulario.guardar}</BotonDeEnvio>
          ) : (
            <Boton deshabilitado>{formulario.guardar}</Boton>
          )}
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}
