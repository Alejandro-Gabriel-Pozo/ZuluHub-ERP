"use client";

import { useActionState, useEffect, useState } from "react";
import { LARGO_DE_CBU } from "../../../../../src/primitivas/banco/cbu";
import {
  TOPE_DE_CARACTERES_DEL_DATO_DE_PLANTILLA,
  TOPE_DE_CARACTERES_DEL_TIPO_DE_CUENTA,
} from "../../../../../src/primitivas/texto/textos-de-presupuesto";
import { LARGO_MAXIMO_DEL_NOMBRE_O_RAZON_SOCIAL } from "../../../../../src/primitivas/texto/nombre-o-razon-social";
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
  banco: string;
  tipoDeCuenta: string;
  cbu: string;
  alias: string;
  firmante: string;
  cargo: string;
  titular: string;
}>;

type ImagenVigente = Readonly<{ id: string; enlace: string | null }>;

const VACIO: DatosEscritosDeLaPlantilla = {
  banco: "",
  tipoDeCuenta: "",
  cbu: "",
  alias: "",
  firmante: "",
  cargo: "",
  titular: "",
};

const INICIAL: ResultadoDeHoja = { estado: "INICIAL" };
const ACEPTA = "image/png,image/jpeg";

/**
 * La plantilla del documento de presupuestos (P4a). Todo lo valida el servidor; mientras envía no se vuelve a tocar. Al guardar una versión nueva la página se rearma sola con ella (su clave es la
 * versión); si no cambió nada (`ya estaba`), se recarga la ruta.
 */
export function FormularioDeLaPlantilla({
  inicial,
  titularPropuesto = "",
  firma,
  accion,
}: Readonly<{
  inicial: DatosEscritosDeLaPlantilla | null;
  /** La razón social, para cuando no hay titular guardado; se puede cambiar o borrar. */
  titularPropuesto?: string;
  firma: ImagenVigente | null;
  accion: (previo: ResultadoDeHoja, datos: FormData) => Promise<ResultadoDeHoja>;
}>) {
  const [resultado, enviar, enviando] = useActionState(accion, INICIAL);
  const ruta = resultado.estado === "HECHO" ? resultado.ruta : null;
  useEffect(() => {
    if (ruta !== null) window.location.assign(ruta);
  }, [ruta]);
  const [datos, setDatos] = useState(() => {
    const base = inicial ?? VACIO;
    return base.titular === "" ? { ...base, titular: titularPropuesto } : base;
  });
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
          <Texto>{t("presupuestos.plantilla.datos_bancarios")}</Texto>
          <Campo
            {...escrito("banco")}
            dato="banco-de-la-empresa"
            etiqueta={t("presupuestos.plantilla.banco")}
            largoMaximo={TOPE_DE_CARACTERES_DEL_DATO_DE_PLANTILLA}
          />
          <Campo
            {...escrito("tipoDeCuenta")}
            dato="tipo-de-cuenta-de-la-empresa"
            etiqueta={t("presupuestos.plantilla.tipo_de_cuenta")}
            largoMaximo={TOPE_DE_CARACTERES_DEL_TIPO_DE_CUENTA}
          />
          <Campo
            {...escrito("cbu")}
            dato="cbu-de-la-empresa"
            etiqueta={t("presupuestos.plantilla.cbu")}
            largoMaximo={LARGO_DE_CBU}
            inputMode="numeric"
          />
          <Campo
            {...escrito("alias")}
            dato="alias-de-la-empresa"
            etiqueta={t("presupuestos.plantilla.alias")}
          />
          <Campo
            {...escrito("titular")}
            dato="titular-de-la-cuenta-de-la-empresa"
            etiqueta={t("presupuestos.plantilla.titular")}
            largoMaximo={LARGO_MAXIMO_DEL_NOMBRE_O_RAZON_SOCIAL}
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
          {/* La imagen ya cargada se baja con su enlace; elegir otra la reemplaza en la versión que se guarde. */}
          {firma?.enlace ? (
            <a href={firma.enlace}>{t("presupuestos.plantilla.imagen_rubrica")}</a>
          ) : null}
          <CampoDeArchivo
            dato="imagen-de-la-plantilla"
            etiqueta={t("presupuestos.plantilla.imagen_rubrica")}
            nombre="firma"
            aceptar={ACEPTA}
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
