"use client";

import { useActionState, useEffect, useState } from "react";
import { LARGO_MAXIMO_DEL_TELEFONO } from "../../../../../src/primitivas/contacto/telefono";
import { LARGO_DE_CBU } from "../../../../../src/primitivas/banco/cbu";
import { LARGO_MAXIMO_DEL_NOMBRE_O_RAZON_SOCIAL } from "../../../../../src/primitivas/texto/nombre-o-razon-social";
import {
  TOPE_DE_CARACTERES_DE_LA_DIRECCION_DE_PLANTILLA,
  TOPE_DE_CARACTERES_DEL_DATO_DE_PLANTILLA,
  TOPE_DE_CARACTERES_DEL_TIPO_DE_CUENTA,
} from "../../../../../src/primitivas/texto/textos-de-presupuesto";
import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoDeArchivo } from "../../componentes/CampoDeArchivo";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import type { ResultadoDeHoja } from "../../patrones/HojaDeAccionConMotivo.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import { t } from "./modelo-de-presupuestos";

export type DatosEscritosDeLaPlantilla = Readonly<{
  razonSocial: string;
  cuit: string;
  banco: string;
  tipoDeCuenta: string;
  cbu: string;
  alias: string;
  telefono: string;
  correo: string;
  web: string;
  direccion: string;
  firmante: string;
  cargo: string;
}>;

type ImagenVigente = Readonly<{ id: string; enlace: string | null }>;

const VACIO: DatosEscritosDeLaPlantilla = {
  razonSocial: "",
  cuit: "",
  banco: "",
  tipoDeCuenta: "",
  cbu: "",
  alias: "",
  telefono: "",
  correo: "",
  web: "",
  direccion: "",
  firmante: "",
  cargo: "",
};

const INICIAL: ResultadoDeHoja = { estado: "INICIAL" };
const ACEPTA = "image/png,image/jpeg";

/** La imagen ya cargada se baja con su enlace; elegir otra la reemplaza en la versión que se guarde. */
function CampoDeImagen({
  nombre,
  rotulo,
  vigente,
}: Readonly<{
  nombre: "cabecera" | "firma";
  rotulo: ClaveDeTexto;
  vigente: ImagenVigente | null;
}>) {
  return (
    <Pila separacion={2}>
      {vigente?.enlace ? <a href={vigente.enlace}>{t(rotulo)}</a> : null}
      <CampoDeArchivo
        dato="imagen-de-la-plantilla"
        etiqueta={t(rotulo)}
        nombre={nombre}
        aceptar={ACEPTA}
      />
    </Pila>
  );
}

/**
 * La plantilla del documento de presupuestos (P4a). Todo lo valida el servidor; mientras envía no se vuelve a tocar. Al guardar una versión nueva la página se rearma sola con ella (su clave es la
 * versión); si no cambió nada (`ya estaba`), se recarga la ruta.
 */
export function FormularioDeLaPlantilla({
  inicial,
  cabecera,
  firma,
  accion,
}: Readonly<{
  inicial: DatosEscritosDeLaPlantilla | null;
  cabecera: ImagenVigente | null;
  firma: ImagenVigente | null;
  accion: (previo: ResultadoDeHoja, datos: FormData) => Promise<ResultadoDeHoja>;
}>) {
  const [resultado, enviar, enviando] = useActionState(accion, INICIAL);
  const ruta = resultado.estado === "HECHO" ? resultado.ruta : null;
  useEffect(() => {
    if (ruta !== null) window.location.assign(ruta);
  }, [ruta]);
  const [datos, setDatos] = useState(inicial ?? VACIO);
  const escrito = (nombre: keyof DatosEscritosDeLaPlantilla) => ({
    nombre,
    valor: datos[nombre],
    alCambiar: (valor: string) => {
      setDatos((previo) => ({ ...previo, [nombre]: valor }));
    },
  });
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={3}>
          <CampoDeImagen
            nombre="cabecera"
            rotulo="presupuestos.plantilla.imagen_cabecera"
            vigente={cabecera}
          />
          <Campo
            {...escrito("razonSocial")}
            dato="razon-social-de-la-plantilla"
            etiqueta={t("presupuestos.plantilla.razon_social")}
            largoMaximo={LARGO_MAXIMO_DEL_NOMBRE_O_RAZON_SOCIAL}
          />
          <Campo
            {...escrito("cuit")}
            dato="cuit-de-la-plantilla"
            etiqueta={t("presupuestos.plantilla.cuit")}
            inputMode="numeric"
          />
          <Texto>{t("presupuestos.plantilla.datos_bancarios")}</Texto>
          <Campo
            {...escrito("banco")}
            dato="texto-de-la-plantilla"
            etiqueta={t("presupuestos.plantilla.banco")}
            largoMaximo={TOPE_DE_CARACTERES_DEL_DATO_DE_PLANTILLA}
          />
          <Campo
            {...escrito("tipoDeCuenta")}
            dato="texto-de-la-plantilla"
            etiqueta={t("presupuestos.plantilla.tipo_de_cuenta")}
            largoMaximo={TOPE_DE_CARACTERES_DEL_TIPO_DE_CUENTA}
          />
          <Campo
            {...escrito("cbu")}
            dato="cuenta-de-la-plantilla"
            etiqueta={t("presupuestos.plantilla.cbu")}
            largoMaximo={LARGO_DE_CBU}
            inputMode="numeric"
          />
          <Campo
            {...escrito("alias")}
            dato="cuenta-de-la-plantilla"
            etiqueta={t("presupuestos.plantilla.alias")}
          />
          <Texto>{t("presupuestos.plantilla.pie")}</Texto>
          <Campo
            {...escrito("telefono")}
            dato="telefono-de-la-plantilla"
            etiqueta={t("presupuestos.plantilla.telefono")}
            largoMaximo={LARGO_MAXIMO_DEL_TELEFONO}
            tipo="tel"
          />
          <Campo
            {...escrito("correo")}
            dato="correo-de-la-plantilla"
            etiqueta={t("presupuestos.plantilla.mail")}
            tipo="email"
          />
          <Campo
            {...escrito("web")}
            dato="web-de-la-plantilla"
            etiqueta={t("presupuestos.plantilla.web")}
          />
          <Campo
            {...escrito("direccion")}
            dato="texto-de-la-plantilla"
            etiqueta={t("presupuestos.plantilla.direccion")}
            largoMaximo={TOPE_DE_CARACTERES_DE_LA_DIRECCION_DE_PLANTILLA}
          />
          <Campo
            {...escrito("firmante")}
            dato="texto-de-la-plantilla"
            etiqueta={t("presupuestos.plantilla.responsable")}
            largoMaximo={TOPE_DE_CARACTERES_DEL_DATO_DE_PLANTILLA}
          />
          <Campo
            {...escrito("cargo")}
            dato="texto-de-la-plantilla"
            etiqueta={t("presupuestos.plantilla.cargo")}
            largoMaximo={TOPE_DE_CARACTERES_DEL_DATO_DE_PLANTILLA}
          />
          <CampoDeImagen
            nombre="firma"
            rotulo="presupuestos.plantilla.imagen_rubrica"
            vigente={firma}
          />
          {resultado.estado === "ERROR" ? <ErrorDeRespuesta error={resultado.error} /> : null}
          <Boton tipo="submit" enviando={enviando || resultado.estado === "HECHO"}>
            {t("presupuestos.accion.guardar")}
          </Boton>
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}
