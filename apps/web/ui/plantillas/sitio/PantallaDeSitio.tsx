import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { Boton } from "../../componentes/Boton.cliente";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import { BotonDelSitio, SeguirLosCambios, SoloSiEstaGuardado } from "./CambiosSinGuardar.cliente";
import { FormularioDeSitio } from "./FormularioDeSitio.cliente";
import type { SitioArmado } from "./modelo-de-sitio";
import estilos from "./PantallaDeSitio.module.css";

/**
 * «Sitio» de la empresa: primero si está publicado y, si no se ve, por qué; después el contenido y de dónde salen las tarjetas. El estado sale de lo GUARDADO, nunca de
 * lo que se está escribiendo. El `h1` lo pone el armazón.
 */
export function PantallaDeSitio({
  sitio,
  accionDeGuardar,
  accionDePublicar,
  accionDeAlojamiento,
  avisoDePermiso,
  version,
}: Readonly<{
  sitio: SitioArmado;
  accionDeGuardar: AccionDeFormulario;
  /** `null` mientras no haya un sitio guardado. */
  accionDePublicar: AccionDeFormulario | null;
  accionDeAlojamiento: AccionDeFormulario | null;
  /** Qué permiso falta para cambiar algo, o `null` si lo tiene. */
  avisoDePermiso: string | null;
  /** La versión guardada; 0 mientras no haya un sitio. */
  version: number;
}>) {
  const { estado, tarjetas, alojamiento } = sitio;
  const publicar =
    accionDePublicar !== null && sitio.puedeAdministrar ? (
      <BotonDelSitio
        boton="publicar"
        accion={accionDePublicar}
        version={version}
        otroCambio={sitio.formulario.otroCambio}
      >
        {estado.boton}
      </BotonDelSitio>
    ) : (
      <Boton deshabilitado>{estado.boton}</Boton>
    );
  return (
    <SeguirLosCambios>
      <Pila separacion={4}>
        {avisoDePermiso === null ? null : <Texto>{avisoDePermiso}</Texto>}
        <Pila separacion={2}>
          <Texto como="h2" variante="subtitulo">
            {estado.rotulo}
          </Texto>
          {estado.direccion === null ? null : (
            <Pila separacion={1}>
              <Texto>{estado.direccion.etiqueta}</Texto>
              <a
                className={estilos["direccion"]}
                href={estado.direccion.href}
                target="_blank"
                rel="noopener"
              >
                {estado.direccion.href}
              </a>
            </Pila>
          )}
          {estado.sinDireccion === null ? null : <Texto>{estado.sinDireccion}</Texto>}
          {estado.faltaTitulo === null ? null : <Texto>{estado.faltaTitulo}</Texto>}
          {estado.publicado || accionDePublicar === null || !sitio.puedeAdministrar ? (
            publicar
          ) : (
            <SoloSiEstaGuardado rotulo={estado.boton} aviso={sitio.formulario.sinGuardar}>
              {publicar}
            </SoloSiEstaGuardado>
          )}
        </Pila>
        <FormularioDeSitio
          formulario={sitio.formulario}
          puedeAdministrar={sitio.puedeAdministrar}
          accion={accionDeGuardar}
        />
        {alojamiento === null ? null : (
          <Pila separacion={2}>
            {alojamiento.sinNada === null ? null : <Texto>{alojamiento.sinNada}</Texto>}
            {accionDeAlojamiento !== null && sitio.puedeAdministrar ? (
              <BotonDelSitio
                boton="alojamiento"
                accion={accionDeAlojamiento}
                version={version}
                otroCambio={sitio.formulario.otroCambio}
              >
                {alojamiento.boton}
              </BotonDelSitio>
            ) : (
              <Boton deshabilitado>{alojamiento.boton}</Boton>
            )}
          </Pila>
        )}
        <Pila separacion={1}>
          <Texto>{tarjetas.texto}</Texto>
          <EnlaceDeAccion href={tarjetas.enlace.href}>{tarjetas.enlace.texto}</EnlaceDeAccion>
        </Pila>
      </Pila>
    </SeguirLosCambios>
  );
}
