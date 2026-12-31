"use client";

import { useActionState, useState } from "react";
import { leerDireccionPegada } from "../../../../../src/capacidades/activos/direccion-externa";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { colorDeLaCarta } from "../../../../../src/capacidades/experiencia/vidriera/color-de-la-vidriera";
import { COLOR_RRGGBB } from "../../../../../src/primitivas/color/contraste";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { OpcionesExcluyentes } from "../../componentes/OpcionesExcluyentes";
import { Selector } from "../../componentes/Selector";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import { OTRO_COLOR } from "../carta/modelo-de-carta-en-linea";
import { camposDeLaCaja, conCajasPorDefecto } from "./arrastre-de-zonas";
import { EditorDeSucursalesDelPortal } from "./EditorDeSucursalesDelPortal.cliente";
import { VistaPreviaDelPortal } from "./VistaPreviaDelPortal.cliente";
import estilos from "./PantallaDePortal.module.css";
import type { ColorArmado, PortalArmado } from "./modelo-de-portal";
import {
  armarElEnvioDeSucursales,
  armarLaVistaPrevia,
  type FilaDeSucursal,
} from "./modelo-de-sucursales-del-portal";

export type PropsDeFormularioDePortal = Readonly<{
  formulario: PortalArmado["formulario"];
  /** La acción de servidor (`guardarElAspectoDelPortalAccion`), ligada al portal (o a su clave de creación) y a la versión que se vio. */
  accion: AccionDeFormulario;
}>;

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };

/** El color con el que viaja lo elegido: vacío (lo de la empresa), el de la paleta o el escrito en «Otro color». */
const colorElegido = (paleta: string, otro: string): string =>
  paleta === OTRO_COLOR ? otro : paleta;

/** Un color del portal: el desplegable de paletas y, con «Otro color», el campo para escribirlo. Avisa el contraste (no impide guardar: el color se guarda como se eligió y se muestra ajustado). */
function CampoDeColor({
  campo,
  apagado,
  colorInvalido,
  contrasteAviso,
  paleta,
  otro,
  alCambiarPaleta,
  alCambiarOtro,
}: Readonly<{
  campo: ColorArmado;
  apagado: boolean;
  colorInvalido: string;
  contrasteAviso: string;
  paleta: string;
  otro: string;
  alCambiarPaleta: (valor: string) => void;
  alCambiarOtro: (valor: string) => void;
}>) {
  const conOtro = paleta === OTRO_COLOR;
  const malEscrito = conOtro && !COLOR_RRGGBB.test(otro);
  const elegido = colorElegido(paleta, otro);
  const mostrado = elegido === "" || malEscrito ? null : colorDeLaCarta(elegido);
  const aviso =
    mostrado !== null && mostrado.ok && mostrado.valor.ajustado ? contrasteAviso : undefined;
  const propias = {
    etiqueta: campo.etiqueta,
    nombre: `paleta-${campo.nombre}`,
    valor: paleta,
    alCambiar: alCambiarPaleta,
    opciones: campo.opciones,
    ayuda: conOtro ? undefined : aviso,
    deshabilitado: apagado,
  };
  const delOtro = {
    etiqueta: campo.otro.etiqueta,
    nombre: `propio-${campo.nombre}`,
    valor: otro,
    alCambiar: alCambiarOtro,
    autoComplete: "off",
    autoCapitalize: "off",
    ayuda: aviso,
    error: malEscrito ? colorInvalido : undefined,
    deshabilitado: apagado,
  } as const;
  // El dato de cada campo se declara con un literal (el chequeo de campos con dato lo exige): uno por color.
  return (
    <Pila separacion={2}>
      {campo.nombre === "colorEncabezado" ? (
        <Selector {...propias} dato="color-del-encabezado-del-portal" />
      ) : campo.nombre === "colorPagina" ? (
        <Selector {...propias} dato="color-de-la-pagina-del-portal" />
      ) : (
        <Selector {...propias} dato="color-detras-de-la-imagen-del-portal" />
      )}
      {!conOtro ? null : campo.nombre === "colorEncabezado" ? (
        <Campo {...delOtro} dato="color-del-encabezado-del-portal" />
      ) : campo.nombre === "colorPagina" ? (
        <Campo {...delOtro} dato="color-de-la-pagina-del-portal" />
      ) : (
        <Campo {...delOtro} dato="color-detras-de-la-imagen-del-portal" />
      )}
    </Pila>
  );
}

/**
 * El aspecto del portal de la empresa (maqueta `portal-de-la-empresa.html`): variante A o B, línea y título, los tres colores, el logo y, con la B, la imagen. La validez la decide el servidor: acá solo se
 * ofrece «Guardar» con permiso y sin un color ni una dirección mal escritos (se avisan con los textos aprobados; el servidor los vuelve a decidir). Lo elegido viaja resuelto (`colorEncabezado`,
 * `colorPagina`, `colorDetras`, `logoVisible`): el color de «Otro color» es el escrito, y «Quitar» / «Volver a mostrar» es UN solo interruptor del logo. Con la A no se pide la imagen: no viaja y se conserva
 * la que ya tiene el portal. Repetir el envío no duplica: la clave del portal y su versión van ligadas a la acción por la página, y el botón solo ignora el segundo toque. Sin permiso todo sale apagado.
 */
export function FormularioDePortal({ formulario, accion }: PropsDeFormularioDePortal) {
  const [variante, setVariante] = useState(formulario.variante.valorInicial);
  const [linea, setLinea] = useState(formulario.linea.valorInicial);
  const [titulo, setTitulo] = useState(formulario.titulo.valorInicial);
  const [paletas, setPaletas] = useState(formulario.colores.campos.map((c) => c.valorInicial));
  const [otros, setOtros] = useState(formulario.colores.campos.map((c) => c.otro.valorInicial));
  const [logoVisible, setLogoVisible] = useState(formulario.logo.visibleInicial);
  const [imagen, setImagen] = useState(formulario.imagen.valorInicial);
  const [logo, setLogo] = useState(formulario.logo.direccion.valorInicial);
  const [filas, setFilas] = useState<readonly FilaDeSucursal[]>(formulario.sucursales.filas);
  // La clave de una zona NUEVA se fija una vez por sucursal al abrirse: reenviar el mismo formulario manda la misma clave.
  const [clavesDeZonas] = useState(() => new Map<string, string>());

  // Con la B, la sucursal sin zona se ve (y viaja) con su caja por defecto; con la A no se crea ninguna zona. Todo cambio parte de estas filas, así que al primer cambio quedan escritas todas juntas y ninguna salta de lugar.
  const filasMostradas = variante === "B" ? conCajasPorDefecto(filas) : filas;
  // El formulario manda lo elegido ya resuelto: lo que decide el servidor llega con la forma que espera.
  const conLoElegido: AccionDeFormulario = (previo, datos) => {
    formulario.colores.campos.forEach((campo, i) => {
      datos.set(campo.nombre, colorElegido(paletas[i] ?? "", otros[i] ?? ""));
    });
    datos.set("logoVisible", logoVisible ? "true" : "false");
    datos.set("logo", logo);
    const envio = armarElEnvioDeSucursales(
      filasMostradas,
      formulario.sucursales.conservadas,
      (id) => {
        const clave = clavesDeZonas.get(id) ?? crypto.randomUUID();
        clavesDeZonas.set(id, clave);
        return clave;
      },
    );
    datos.set("tarjetas", JSON.stringify(envio.tarjetas));
    datos.set("zonas", JSON.stringify(envio.zonas));
    return accion(previo, datos);
  };
  const [resultado, enviar, enviando] = useActionState(conLoElegido, SIN_ERROR);
  const error = resultado.error;
  const colorMalEscrito = formulario.colores.campos.some(
    (_c, i) => paletas[i] === OTRO_COLOR && !COLOR_RRGGBB.test(otros[i] ?? ""),
  );
  const logoMalEscrito = logo.trim() !== "" && !leerDireccionPegada(logo).ok;
  const conImagen = variante === "B";
  const imagenMalEscrita = conImagen && imagen.trim() !== "" && !leerDireccionPegada(imagen).ok;
  const apagado = formulario.apagado;
  const hayFilas = filas.length > 0;
  // Cuántos bloques van en la columna de la izquierda en pantalla ancha (la vista previa fija de la derecha ocupa todas esas filas).
  const bloques = 4 + (conImagen ? 1 : 0) + (hayFilas ? 1 : 0);
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <div className={estilos["pantalla"]} data-bloques={bloques}>
          <fieldset className={`${estilos["grupo"] ?? ""} ${estilos["variante"] ?? ""}`}>
            <legend className={estilos["leyenda"]}>{formulario.variante.etiqueta}</legend>
            <OpcionesExcluyentes
              dato="variante-del-portal"
              nombre="variante"
              valor={variante}
              alCambiar={setVariante}
              opciones={formulario.variante.opciones}
              apagado={apagado}
            />
          </fieldset>
          {conImagen ? (
            <div className={estilos["imagenDelPortal"]}>
              <Campo
                dato="imagen-del-portal"
                etiqueta={formulario.imagen.etiqueta}
                nombre="imagen"
                valor={imagen}
                alCambiar={setImagen}
                autoComplete="off"
                autoCapitalize="off"
                error={imagenMalEscrita ? formulario.imagen.direccionNoSirve : undefined}
                deshabilitado={apagado}
              />
              {imagen === "" ? null : (
                <Boton
                  variante="secundaria"
                  deshabilitado={apagado}
                  alTocar={() => {
                    setImagen("");
                  }}
                >
                  {formulario.imagen.quitar}
                </Boton>
              )}
            </div>
          ) : null}
          <div className={estilos["lateral"]}>
            {hayFilas ? (
              <div className={estilos["vistaPrevia"]}>
                <VistaPreviaDelPortal
                  titulo={formulario.sucursales.vistaPrevia}
                  variante={variante}
                  imagen={imagen}
                  imagenGuardada={
                    formulario.imagen.rutaDeLaImagen === null
                      ? null
                      : {
                          direccion: formulario.imagen.valorInicial,
                          ruta: formulario.imagen.rutaDeLaImagen,
                        }
                  }
                  vista={armarLaVistaPrevia(filasMostradas)}
                  editable={!apagado}
                  alCambiarZona={(sucursalId, caja) => {
                    // Parte de las filas mostradas: al primer arrastre quedan escritas todas las cajas por defecto.
                    setFilas(
                      filasMostradas.map((f) =>
                        f.sucursalId === sucursalId ? { ...f, ...camposDeLaCaja(caja) } : f,
                      ),
                    );
                  }}
                />
              </div>
            ) : null}
            <div className={estilos["guardar"]}>
              {error === null ? null : <ErrorDeRespuesta error={error} />}
              {formulario.puedeGuardar &&
              !colorMalEscrito &&
              !imagenMalEscrita &&
              !logoMalEscrito ? (
                <BotonDeEnvio>{formulario.guardar}</BotonDeEnvio>
              ) : (
                <Boton deshabilitado>{formulario.guardar}</Boton>
              )}
            </div>
          </div>
          {hayFilas ? (
            <fieldset className={`${estilos["grupo"] ?? ""} ${estilos["sucursales"] ?? ""}`}>
              <legend className={estilos["leyenda"]}>{formulario.sucursales.etiqueta}</legend>
              <EditorDeSucursalesDelPortal
                textos={formulario.sucursales}
                filas={filasMostradas}
                alCambiar={setFilas}
                variante={variante}
                apagado={apagado}
              />
            </fieldset>
          ) : null}
          <fieldset className={`${estilos["grupo"] ?? ""} ${estilos["aspecto"] ?? ""}`}>
            <legend className={estilos["leyenda"]}>{formulario.aspecto}</legend>
            <div className={estilos["dosColumnas"]}>
              <Campo
                dato="linea-superior-del-portal"
                etiqueta={formulario.linea.etiqueta}
                nombre="lineaSuperior"
                valor={linea}
                alCambiar={setLinea}
                autoComplete="off"
                deshabilitado={apagado}
              />
              <Campo
                dato="titulo-del-portal"
                etiqueta={formulario.titulo.etiqueta}
                nombre="titulo"
                valor={titulo}
                alCambiar={setTitulo}
                autoComplete="off"
                deshabilitado={apagado}
              />
            </div>
          </fieldset>
          <fieldset className={`${estilos["grupo"] ?? ""} ${estilos["colores"] ?? ""}`}>
            <legend className={estilos["leyenda"]}>{formulario.colores.etiqueta}</legend>
            <Pila separacion={3}>
              {formulario.colores.campos.map((campo, i) => (
                <CampoDeColor
                  key={campo.nombre}
                  campo={campo}
                  apagado={apagado}
                  colorInvalido={formulario.colorInvalido}
                  contrasteAviso={formulario.contrasteAviso}
                  paleta={paletas[i] ?? ""}
                  otro={otros[i] ?? ""}
                  alCambiarPaleta={(valor) => {
                    setPaletas((previas) => previas.map((p, j) => (j === i ? valor : p)));
                  }}
                  alCambiarOtro={(valor) => {
                    setOtros((previos) => previos.map((o, j) => (j === i ? valor : o)));
                  }}
                />
              ))}
            </Pila>
          </fieldset>
          <fieldset className={`${estilos["grupo"] ?? ""} ${estilos["logo"] ?? ""}`}>
            <legend className={estilos["leyenda"]}>{formulario.logo.etiqueta}</legend>
            <div className={estilos["conBoton"]}>
              <Campo
                dato="logo-del-portal"
                etiqueta={formulario.logo.direccion.etiqueta}
                nombre="logo"
                valor={logo}
                alCambiar={setLogo}
                autoComplete="off"
                autoCapitalize="off"
                error={logoMalEscrito ? formulario.logo.direccion.direccionNoSirve : undefined}
                deshabilitado={apagado}
              />
              <Boton
                variante="secundaria"
                deshabilitado={apagado}
                alTocar={() => {
                  setLogoVisible(!logoVisible);
                }}
              >
                {logoVisible ? formulario.logo.quitar : formulario.logo.volverAMostrar}
              </Boton>
            </div>
          </fieldset>
        </div>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}
