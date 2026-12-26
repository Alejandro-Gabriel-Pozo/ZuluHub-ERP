"use client";

import { useActionState, useState } from "react";
import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";
import { LARGO_DE_CBU } from "../../../../../../src/primitivas/banco/cbu";
import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { Boton } from "../../../componentes/Boton.cliente";
import { Campo } from "../../../componentes/Campo";
import { Selector } from "../../../componentes/Selector";
import { BotonDeEnvio } from "../../../patrones/BotonDeEnvio.cliente";
import { ProveedorDeEnvioDeFormulario } from "../../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import type { AccionDeFormulario } from "../../../patrones/FormularioDeAccion.cliente";
import { sinReiniciar } from "../../../patrones/sin-reinicio";
import { Superposicion } from "../../../patrones/Superposicion";
import { Pila } from "../../../primitivas/Pila";
import type { TextosDeCuentas } from "./textos-de-cuentas";

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };

type Comunes = Readonly<{ accion: AccionDeFormulario; textos: TextosDeCuentas }>;

/** La hoja común: un botón que abre un formulario que envía una acción ya ligada (`.bind`). Un doble toque es un envío y repetir es seguro en el servidor. */
function Hoja({
  titulo,
  accion,
  textos,
  completo,
  variante,
  campos,
}: Comunes &
  Readonly<{
    titulo: string;
    completo: boolean;
    variante?: "secundaria";
    campos: React.ReactNode;
  }>) {
  const [abierta, setAbierta] = useState(false);
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  return (
    <>
      <Boton variante={variante ?? "primaria"} alTocar={() => setAbierta(true)}>
        {titulo}
      </Boton>
      <Superposicion
        abierta={abierta}
        proposito="editar"
        titulo={titulo}
        alCerrar={() => setAbierta(false)}
        cerrable={!enviando}
        etiquetaDeCerrar={textos.cerrar}
      >
        <form action={enviar} onReset={sinReiniciar}>
          <ProveedorDeEnvioDeFormulario value={enviando}>
            <Pila separacion={3}>
              {campos}
              {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
              <Boton variante="secundaria" alTocar={() => setAbierta(false)}>
                {textos.cancelar}
              </Boton>
              {completo ? (
                <BotonDeEnvio>{textos.guardar}</BotonDeEnvio>
              ) : (
                <Boton deshabilitado>{textos.guardar}</Boton>
              )}
            </Pila>
          </ProveedorDeEnvioDeFormulario>
        </form>
      </Superposicion>
    </>
  );
}

/** «Cargar CBU»: los datos de la cuenta, vacíos (cargar es agregar una versión, no editar la anterior). Qué sirve lo decide el servidor. */
export function HojaDeCargarCbu({ accion, textos }: Comunes) {
  const [titular, setTitular] = useState("");
  const [cuit, setCuit] = useState("");
  const [banco, setBanco] = useState("");
  const [cbu, setCbu] = useState("");
  const [alias, setAlias] = useState("");
  const completo = [titular, cuit, banco, cbu].every((v) => v.trim() !== "");
  return (
    <Hoja
      titulo={textos.cargar}
      accion={accion}
      textos={textos}
      completo={completo}
      campos={
        <>
          <Campo
            dato="titular-de-la-cuenta-bancaria"
            etiqueta={textos.titular}
            nombre="titular"
            valor={titular}
            alCambiar={setTitular}
            autoComplete="off"
          />
          <Campo
            dato="cuit-del-titular-de-la-cuenta"
            etiqueta={textos.cuitDelTitular}
            nombre="cuitDelTitular"
            valor={cuit}
            alCambiar={setCuit}
            inputMode="numeric"
            autoComplete="off"
          />
          <Campo
            dato="banco-de-la-cuenta-bancaria"
            etiqueta={textos.banco}
            nombre="banco"
            valor={banco}
            alCambiar={setBanco}
            autoComplete="off"
          />
          <Campo
            dato="cbu-del-proveedor"
            etiqueta={textos.cbu}
            nombre="cbu"
            valor={cbu}
            // Pegado desde un correo o un resumen viene con espacios: se sacan antes de aplicar el tope, que si no lo cortaba.
            alCambiar={(valor) => {
              setCbu(valor.replace(/\s+/g, "").slice(0, LARGO_DE_CBU));
            }}
            inputMode="numeric"
            autoComplete="off"
          />
          <Campo
            dato="alias-de-la-cuenta-bancaria"
            etiqueta={textos.alias}
            nombre="alias"
            valor={alias}
            alCambiar={setAlias}
            autoCapitalize="off"
            autoComplete="off"
          />
        </>
      }
    />
  );
}

export type OpcionDeContactoDeLaFicha = Readonly<{
  medio: string;
  contacto: string;
  bloqueo: "CON_ANTERIOR" | "SIN_ANTERIOR" | null;
}>;

/** «Confirmar CBU»: por qué contacto de la ficha, cómo se habló, con quién y qué día. Un contacto cambiado hace poco bloquea (el servidor lo vuelve a exigir). */
export function HojaDeConfirmarCbu({
  accion,
  textos,
  contactos,
  pideOrigen,
  hoy,
}: Comunes &
  Readonly<{
    contactos: readonly OpcionDeContactoDeLaFicha[];
    /** En la primera confirmación del proveedor se pide de dónde salió el contacto. */
    pideOrigen: boolean;
    hoy: string;
  }>) {
  const [elegido, setElegido] = useState("");
  const [como, setComo] = useState("");
  const [atendio, setAtendio] = useState("");
  const [habladoEl, setHabladoEl] = useState(hoy);
  const [origen, setOrigen] = useState("");
  const [detalleDelOrigen, setDetalleDelOrigen] = useState("");
  const bloqueo = contactos.find((c) => `${c.medio}:${c.contacto}` === elegido)?.bloqueo ?? null;
  const completo =
    [elegido, como, atendio.trim(), habladoEl].every((v) => v !== "") &&
    (!pideOrigen || origen !== "") &&
    (origen !== "OTRO" || detalleDelOrigen.trim() !== "") &&
    bloqueo === null;
  const opciones = (textosDe: Readonly<Record<string, string>>) =>
    Object.entries(textosDe).map(([valor, etiqueta]) => ({ valor, etiqueta }));
  return (
    <Hoja
      titulo={textos.confirmar}
      accion={accion}
      textos={textos}
      completo={completo}
      campos={
        <>
          <Selector
            dato="contacto-con-el-que-se-confirmo-el-cbu"
            etiqueta={textos.conQuien}
            nombre="contacto"
            valor={elegido}
            alCambiar={setElegido}
            textoDeElegir="—"
            opciones={contactos.map((c) => ({
              valor: `${c.medio}:${c.contacto}`,
              etiqueta: c.contacto,
            }))}
          />
          {contactos.length === 0 ? <p role="status">{textos.sinContacto}</p> : null}
          {bloqueo === null ? null : (
            <p role="status">
              {bloqueo === "CON_ANTERIOR"
                ? textos.contactoBloqueado
                : textos.contactoBloqueadoSinAnterior}
            </p>
          )}
          <Selector
            dato="como-se-hablo-para-confirmar-el-cbu"
            etiqueta={textos.comoSeHablo}
            nombre="como"
            valor={como}
            alCambiar={setComo}
            textoDeElegir="—"
            opciones={opciones(textos.comos)}
          />
          <Campo
            dato="quien-atendio-al-confirmar-el-cbu"
            etiqueta={textos.nombreDeQuienAtendio}
            nombre="atendio"
            valor={atendio}
            alCambiar={setAtendio}
            autoComplete="off"
          />
          <Campo
            dato="fecha-en-que-se-hablo-del-cbu"
            etiqueta={textos.fechaEnQueSeHablo}
            nombre="habladoEl"
            tipo="date"
            maximo={hoy}
            valor={habladoEl}
            alCambiar={setHabladoEl}
          />
          {pideOrigen ? (
            <>
              <Selector
                dato="de-donde-salio-el-contacto-del-proveedor"
                etiqueta={textos.origenDelContacto}
                nombre="origenDelContacto"
                valor={origen}
                alCambiar={setOrigen}
                textoDeElegir="—"
                opciones={opciones(textos.origenes)}
              />
              {origen === "OTRO" ? (
                <Campo
                  dato="detalle-de-donde-salio-el-contacto"
                  etiqueta={textos.detalle}
                  nombre="detalleDelOrigen"
                  valor={detalleDelOrigen}
                  alCambiar={setDetalleDelOrigen}
                  autoComplete="off"
                />
              ) : null}
            </>
          ) : null}
        </>
      }
    />
  );
}

/** «Marcar con problema»: quién avisó y qué dijo. */
export function HojaDeProblemaDeCbu({ accion, textos }: Comunes) {
  const [quien, setQuien] = useState("");
  const [detalle, setDetalle] = useState("");
  return (
    <Hoja
      titulo={textos.marcarProblema}
      variante="secundaria"
      accion={accion}
      textos={textos}
      completo={quien.trim() !== "" && detalle.trim() !== ""}
      campos={
        <>
          <Campo
            dato="quien-aviso-del-problema-del-cbu"
            etiqueta={textos.quienAviso}
            nombre="avisadoPor"
            valor={quien}
            alCambiar={setQuien}
            autoComplete="off"
          />
          <AreaDeTexto
            dato="que-dijo-sobre-el-cbu"
            etiqueta={textos.queDijo}
            nombre="detalle"
            valor={detalle}
            alCambiar={setDetalle}
          />
        </>
      }
    />
  );
}
