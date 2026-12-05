"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { REGLA_DE_PORCENTAJE_DE_LA_PARTE } from "../../../../../../src/capacidades/experiencia/reglas-de-cantidad";
import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { Boton } from "../../../componentes/Boton.cliente";
import { Campo } from "../../../componentes/Campo";
import { CampoImporte } from "../../../componentes/CampoImporte";
import { CampoNumero } from "../../../componentes/CampoNumero";
import { ProveedorDeEnvioDeFormulario } from "../../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import { sinReiniciar } from "../../../patrones/sin-reinicio";
import { Superposicion } from "../../../patrones/Superposicion";
import { Pila } from "../../../primitivas/Pila";
import { Texto } from "../../../primitivas/Texto";
import { pisaUnDatoInformado, type DatosParaCompletar } from "./modelo-de-retenciones-incompletas";
import { CUENTA_INICIAL, type ResultadoDeCuenta } from "./resultado-de-cuenta";
import type { TextosDeCuenta } from "./textos-de-cuenta";

export type PropsDeHojaDeCompletarDatos = Readonly<{
  /** `completarLosDatosAccion` con la retención, la versión de los datos que se ven, la clave de este intento y la ruta ya ligadas (`.bind`): no viajan en el formulario. */
  accion: (previo: ResultadoDeCuenta, datos: FormData) => Promise<ResultadoDeCuenta>;
  /** Lo que se dice arriba de los campos: el tipo y el importe de la retención, ya con formato. */
  resumen: string;
  /** Los datos vigentes del certificado como texto de campo (importes y alícuotas canónicos, vacío si falta). */
  actual: DatosParaCompletar & Readonly<{ referencia: string }>;
  hoy: string;
  textos: TextosDeCuenta;
}>;

/**
 * «Completar datos» de una retención (maqueta `pago-a-cuenta-y-retenciones.html`, modal `completar`): los datos del certificado precargados con lo vigente; completar lo que faltaba no pide motivo, pisar un dato ya informado SÍ (el
 * campo del motivo aparece y «Guardar» espera). Nunca cambia el tipo ni el importe. «Guardar» queda apagado mientras envía y la clave del intento (ligada por la página) hace que un doble toque sea UNA versión; si el servidor dice
 * que ya estaba, es éxito. Si otra persona completó antes (la versión cambió) el servidor rechaza con el genérico y la lista se vuelve a leer. Mostrar no es autorizar: el servidor decide permiso, alcance y estado.
 */
export function HojaDeCompletarDatos({
  accion,
  resumen,
  actual,
  hoy,
  textos,
}: PropsDeHojaDeCompletarDatos) {
  const router = useRouter();
  const [abierta, setAbierta] = useState(false);
  const [numero, setNumero] = useState(actual.numero);
  const [fecha, setFecha] = useState(actual.fecha);
  const [regimen, setRegimen] = useState(actual.regimen);
  const [base, setBase] = useState(actual.base);
  const [alicuota, setAlicuota] = useState(actual.alicuota);
  const [referencia, setReferencia] = useState(actual.referencia);
  const [motivo, setMotivo] = useState("");
  const [resultado, enviar, enviando] = useActionState(accion, CUENTA_INICIAL);
  const ruta = resultado.estado === "HECHO" ? resultado.ruta : null;
  const huboError = resultado.estado === "ERROR";
  useEffect(() => {
    if (ruta !== null) window.location.assign(ruta);
  }, [ruta]);
  useEffect(() => {
    // Un rechazo puede ser porque otra persona completó antes: la lista de atrás se vuelve a leer (y la clave del intento se renueva).
    if (huboError) router.refresh();
  }, [huboError, resultado, router]);
  const pisa = pisaUnDatoInformado(actual, { numero, fecha, regimen, base, alicuota });
  const hayAlgo = [numero, fecha, regimen, base, alicuota, referencia].some((v) => v.trim() !== "");
  return (
    <>
      <Boton
        variante="secundaria"
        alTocar={() => {
          setAbierta(true);
        }}
      >
        {textos.completarDatos}
      </Boton>
      <Superposicion
        abierta={abierta}
        proposito="editar"
        titulo={textos.completarDatos}
        alCerrar={() => {
          setAbierta(false);
        }}
        cerrable={!enviando}
        etiquetaDeCerrar={textos.cerrar}
      >
        <form action={enviar} onReset={sinReiniciar}>
          <ProveedorDeEnvioDeFormulario value={enviando}>
            <Pila separacion={3}>
              <Texto>{resumen}</Texto>
              <Campo
                dato="numero-de-certificado-de-retencion"
                etiqueta={textos.numeroDeCertificado}
                nombre="numero"
                valor={numero}
                alCambiar={setNumero}
              />
              <Campo
                dato="fecha-de-certificado-de-retencion"
                etiqueta={textos.fechaDelCertificado}
                nombre="fecha"
                tipo="date"
                maximo={hoy}
                valor={fecha}
                alCambiar={setFecha}
              />
              <Campo
                dato="regimen-de-retencion-del-pago-a-cuenta"
                etiqueta={textos.regimen}
                nombre="regimen"
                valor={regimen}
                alCambiar={setRegimen}
              />
              <CampoImporte
                dato="base-de-retencion-del-pago-a-cuenta"
                etiqueta={textos.base}
                nombre="base"
                valor={base}
                alCambiar={setBase}
              />
              <CampoNumero
                dato="alicuota-de-retencion-del-pago-a-cuenta"
                etiqueta={textos.alicuota}
                nombre="alicuota"
                valor={alicuota}
                alCambiar={setAlicuota}
                regla={REGLA_DE_PORCENTAJE_DE_LA_PARTE}
              />
              <Campo
                dato="referencia-de-retencion-del-pago-a-cuenta"
                etiqueta={textos.referencia}
                nombre="referencia"
                valor={referencia}
                alCambiar={setReferencia}
              />
              {pisa ? (
                <AreaDeTexto
                  dato="motivo-de-completar-datos-de-retencion"
                  etiqueta={textos.motivo}
                  nombre="motivo"
                  valor={motivo}
                  alCambiar={setMotivo}
                />
              ) : null}
              {resultado.estado === "ERROR" ? <ErrorDeRespuesta error={resultado.error} /> : null}
              <Boton
                variante="secundaria"
                alTocar={() => {
                  setAbierta(false);
                }}
              >
                {textos.cancelar}
              </Boton>
              <Boton
                tipo="submit"
                enviando={enviando || ruta !== null}
                deshabilitado={!hayAlgo || (pisa && motivo.trim() === "")}
              >
                {textos.guardar}
              </Boton>
            </Pila>
          </ProveedorDeEnvioDeFormulario>
        </form>
      </Superposicion>
    </>
  );
}
