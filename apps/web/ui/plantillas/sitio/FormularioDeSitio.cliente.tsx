"use client";

import { useActionState, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { largoEnCaracteres } from "../../../../../src/primitivas/contacto/una-linea";
import {
  encabezadoDelSitioDesdeTexto,
  LARGO_MAXIMO_EN_EL_SITIO,
  signoRechazadoEnElSitio,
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
import { juntarConLoGuardado, type ContenidoEscrito, type SitioArmado } from "./modelo-de-sitio";
import { useAvisarSiHayCambios } from "./CambiosSinGuardar.cliente";

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };

/** Lo escrito tal como lo dejaría el servidor; si no vale, se compara recortado. */
const como =
  (leer: (valor: string) => { ok: true; valor: string } | { ok: false }) =>
  (valor: string): string => {
    const leido = leer(valor);
    return leido.ok ? leido.valor : valor.trim();
  };
const COMO_SE_GUARDA = {
  encabezado: como(encabezadoDelSitioDesdeTexto),
  tituloDeSucursales: como(tituloDeLasSucursalesDesdeTexto),
  texto: como(textoDelSitioDesdeTexto),
};

const iguales = (a: ContenidoEscrito, b: ContenidoEscrito): boolean =>
  a.encabezado === b.encabezado &&
  a.tituloDeSucursales === b.tituloDeSucursales &&
  a.texto === b.texto;

/**
 * El contenido del sitio. Lo escrito vive acá y recuerda de qué contenido partió: si la página vuelve con algo distinto (otra persona guardó, aunque el botón tocado haya
 * sido el de publicar), lo que no se tocó toma lo nuevo y lo escrito NO se borra; si los dos cambiaron lo mismo, lo guardado se muestra al lado antes de volver a guardar.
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
  const { guardado } = formulario;
  const [estado, setEstado] = useState({ base: guardado, escrito: guardado, chocan: false });
  // Ajuste durante el dibujo (no en un efecto): así nunca se ve, ni se puede enviar, lo viejo junto a la versión nueva.
  if (!iguales(estado.base, guardado)) {
    const juntado = juntarConLoGuardado(estado.base, estado.escrito, guardado, COMO_SE_GUARDA);
    setEstado({ base: guardado, ...juntado });
  }
  const { encabezado, tituloDeSucursales, texto } = estado.escrito;
  const escribir = (campo: keyof ContenidoEscrito) => (valor: string) => {
    setEstado((e) => ({ ...e, escrito: { ...e.escrito, [campo]: valor } }));
  };
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  const error = resultado.error;
  // Comparado como lo guardaría el servidor: un espacio de más no es un cambio pendiente.
  const hayCambios = !iguales(
    {
      encabezado: COMO_SE_GUARDA.encabezado(encabezado),
      tituloDeSucursales: COMO_SE_GUARDA.tituloDeSucursales(tituloDeSucursales),
      texto: COMO_SE_GUARDA.texto(texto),
    },
    guardado,
  );
  const botonAvisa = useAvisarSiHayCambios(hayCambios);

  const porQueNoSirve = (valor: string, campo: "TEXTO" | "TITULO", rotulo: string): string => {
    const rechazado = signoRechazadoEnElSitio(valor, campo);
    if (rechazado === null) {
      const maximo = LARGO_MAXIMO_EN_EL_SITIO[campo === "TEXTO" ? "texto" : "titulo"];
      const largo = largoEnCaracteres(valor);
      if (largo <= maximo) return formulario.noSirve;
      return formulario.demasiadoLargo
        .replace("{campo}", () => rotulo)
        .replace("{n}", String(largo))
        .replace("{maximo}", String(maximo));
    }
    if (rechazado.signo === null) return formulario.invisible.replace("{campo}", () => rotulo);
    if (campo === "TEXTO" && rechazado.alEmpezar && rechazado.signo === "-")
      return formulario.faltaEspacio;
    const frase = rechazado.alEmpezar ? formulario.noPuedeEmpezar : formulario.noSePuedeUsar;
    const { signo } = rechazado;
    return frase.replace("{signo}", () => signo);
  };
  const malEncabezado = encabezado.trim() !== "" && !encabezadoDelSitioDesdeTexto(encabezado).ok;
  const malTitulo =
    tituloDeSucursales.trim() !== "" && !tituloDeLasSucursalesDesdeTexto(tituloDeSucursales).ok;
  const malTexto = texto.trim() !== "" && !textoDelSitioDesdeTexto(texto).ok;
  const sePuede =
    puedeAdministrar && encabezado.trim() !== "" && !malEncabezado && !malTitulo && !malTexto;
  const versionVieja = error?.codigo === "FISCAL_VERSION_DESACTUALIZADA";
  const pisaria = hayCambios && (versionVieja || estado.chocan);
  const contador = formulario.contador
    .replace("{usados}", String(largoEnCaracteres(texto)))
    .replace("{maximo}", String(LARGO_MAXIMO_EN_EL_SITIO.texto));

  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={3}>
          <Campo
            dato="titulo-del-sitio"
            etiqueta={formulario.encabezado}
            nombre="encabezado"
            valor={encabezado}
            alCambiar={escribir("encabezado")}
            autoComplete="off"
            error={
              malEncabezado ? porQueNoSirve(encabezado, "TITULO", formulario.encabezado) : undefined
            }
            deshabilitado={!puedeAdministrar}
          />
          <Campo
            dato="titulo-de-las-sucursales-del-sitio"
            etiqueta={formulario.tituloDeSucursales}
            nombre="tituloDeSucursales"
            valor={tituloDeSucursales}
            alCambiar={escribir("tituloDeSucursales")}
            autoComplete="off"
            error={
              malTitulo
                ? porQueNoSirve(tituloDeSucursales, "TITULO", formulario.tituloDeSucursales)
                : undefined
            }
            deshabilitado={!puedeAdministrar}
          />
          <AreaDeTexto
            dato="texto-del-sitio"
            etiqueta={formulario.texto}
            nombre="texto"
            valor={texto}
            alCambiar={escribir("texto")}
            filas={10}
            // El navegador cuenta un emoji como dos: su tope es holgado y el exacto lo dice la validación.
            largoMaximo={LARGO_MAXIMO_EN_EL_SITIO.texto * 2}
            ayuda={contador}
            error={malTexto ? porQueNoSirve(texto, "TEXTO", formulario.texto) : undefined}
            deshabilitado={!puedeAdministrar}
          />
          {/* El aviso común de versión manda a actualizar la pantalla, y acá eso borraría lo escrito: dice su propia salida. */}
          {versionVieja || estado.chocan ? (
            pisaria && !botonAvisa ? (
              <Aviso tono="peligro">
                <Texto>{formulario.otroGuardo}</Texto>
              </Aviso>
            ) : null
          ) : error === null ? null : (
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
