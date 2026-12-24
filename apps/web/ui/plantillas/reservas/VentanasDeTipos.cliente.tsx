"use client";

import { useActionState, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Campo } from "../../componentes/Campo";
import { OpcionesExcluyentes } from "../../componentes/OpcionesExcluyentes";
import { Selector } from "../../componentes/Selector";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import {
  CAMPOS_DE_LA_CAPACIDAD,
  type NombreDeCampoDeCapacidad,
  type TextosDeLasVentanas,
  type ValoresDeCapacidad,
} from "./modelo-de-reservas";
import type { SelectorDeTipoDeEmpresa } from "./modelo-de-tipos-de-empresa";
import estilos from "./Reservas.module.css";
import { Texto } from "../../primitivas/Texto";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";

/**
 * Las ventanas de «Tipos de habitación» (maqueta aprobada, DEC-RES-030): agregar y editar un tipo, cambiar la capacidad, y el botón directo de desactivar o reactivar. Solo se piden los datos
 * y se ofrece el botón que envía cuando están todos: la validez (nombre repetido, capacidad que no cierra, fecha pasada) la decide el servidor y vuelve con su texto.
 */

const completa = (valores: ValoresDeCapacidad): boolean =>
  CAMPOS_DE_LA_CAPACIDAD.every((c) => valores[c.nombre].trim() !== "");

/** Los seis números de la capacidad, en un grupo con su nombre («Capacidad»). */
function CamposDeCapacidad({
  textos,
  valores,
  alCambiar,
}: Readonly<{
  textos: TextosDeLasVentanas;
  valores: ValoresDeCapacidad;
  alCambiar: (nombre: NombreDeCampoDeCapacidad, valor: string) => void;
}>) {
  return (
    <fieldset className={estilos["grupo"]}>
      <legend className={estilos["leyenda"]}>{textos.capacidad}</legend>
      <div className={estilos["dos"]}>
        <Campo
          dato="maximo-de-adultos"
          etiqueta={textos.camposDeCapacidad.maximoAdultos}
          nombre="maximoAdultos"
          valor={valores.maximoAdultos}
          alCambiar={(valor) => alCambiar("maximoAdultos", valor)}
          inputMode="numeric"
          autoComplete="off"
        />
        <Campo
          dato="maximo-de-menores"
          etiqueta={textos.camposDeCapacidad.maximoMenores}
          nombre="maximoMenores"
          valor={valores.maximoMenores}
          alCambiar={(valor) => alCambiar("maximoMenores", valor)}
          inputMode="numeric"
          autoComplete="off"
        />
        <Campo
          dato="plazas-del-tipo"
          etiqueta={textos.camposDeCapacidad.plazas}
          nombre="plazas"
          valor={valores.plazas}
          alCambiar={(valor) => alCambiar("plazas", valor)}
          inputMode="numeric"
          autoComplete="off"
        />
        <Campo
          dato="plazas-en-cama-compartida"
          etiqueta={textos.camposDeCapacidad.plazasEnCamaCompartida}
          nombre="plazasEnCamaCompartida"
          valor={valores.plazasEnCamaCompartida}
          alCambiar={(valor) => alCambiar("plazasEnCamaCompartida", valor)}
          inputMode="numeric"
          autoComplete="off"
        />
        <Campo
          dato="maximo-de-camas-extra"
          etiqueta={textos.camposDeCapacidad.maximoCamasExtra}
          nombre="maximoCamasExtra"
          valor={valores.maximoCamasExtra}
          alCambiar={(valor) => alCambiar("maximoCamasExtra", valor)}
          inputMode="numeric"
          autoComplete="off"
        />
        <Campo
          dato="maximo-de-cunas"
          etiqueta={textos.camposDeCapacidad.maximoCunas}
          nombre="maximoCunas"
          valor={valores.maximoCunas}
          alCambiar={(valor) => alCambiar("maximoCunas", valor)}
          inputMode="numeric"
          autoComplete="off"
        />
      </div>
    </fieldset>
  );
}

function useCapacidad(inicial: ValoresDeCapacidad) {
  const [valores, setValores] = useState(inicial);
  const cambiar = (nombre: NombreDeCampoDeCapacidad, valor: string) =>
    setValores((previos) => ({ ...previos, [nombre]: valor }));
  return [valores, cambiar] as const;
}

export type PropsDeVentanaDeTipo = Readonly<{
  abrir: string;
  titulo: string;
  accion: AccionDeFormulario;
  textos: TextosDeLasVentanas;
  /** Lo que se ve al abrir: vacío al agregar; lo de hoy al editar. */
  nombre: string;
  encuadre: string;
  /** Solo al agregar: la capacidad inicial. Al editar la capacidad se cambia aparte, con fecha. */
  capacidad: ValoresDeCapacidad | null;
  /** Solo al editar y si la empresa tiene tipos: a cuál corresponde. */
  tipoDeEmpresa?: SelectorDeTipoDeEmpresa | null | undefined;
  primaria?: boolean;
}>;

/** «Agregar tipo de habitación» (nombre, «Cómo se vende» sin nada elegido y la capacidad) y «Editar tipo» (nombre y «Cómo se vende»). */
export function VentanaDeTipo({
  abrir,
  titulo,
  accion,
  textos,
  nombre: nombreInicial,
  encuadre: encuadreInicial,
  capacidad: capacidadInicial,
  tipoDeEmpresa = null,
  primaria = false,
}: PropsDeVentanaDeTipo) {
  const [deEmpresa, setDeEmpresa] = useState(tipoDeEmpresa?.valor ?? "");
  const [nombre, setNombre] = useState(nombreInicial);
  const [encuadre, setEncuadre] = useState(encuadreInicial);
  const [capacidad, cambiarCapacidad] = useCapacidad(
    capacidadInicial ??
      (Object.fromEntries(CAMPOS_DE_LA_CAPACIDAD.map((c) => [c.nombre, ""])) as ValoresDeCapacidad),
  );
  const conCapacidad = capacidadInicial !== null;
  return (
    <VentanaDeReservas
      abrir={abrir}
      varianteDeAbrir={primaria ? "primaria" : "secundaria"}
      titulo={titulo}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={nombre.trim() !== "" && encuadre !== "" && (!conCapacidad || completa(capacidad))}
    >
      <Campo
        dato="nombre-de-tipo-de-habitacion"
        etiqueta={textos.nombre}
        nombre="nombre"
        valor={nombre}
        alCambiar={setNombre}
        autoComplete="off"
      />
      <fieldset className={estilos["grupo"]}>
        <legend className={estilos["leyenda"]}>{textos.encuadre}</legend>
        <OpcionesExcluyentes
          dato="encuadre-de-tipo-de-habitacion"
          nombre="encuadre"
          valor={encuadre}
          alCambiar={setEncuadre}
          opciones={[
            { valor: "HOSPEDAJE", etiqueta: textos.hospedaje },
            { valor: "LOCACION", etiqueta: textos.locacion },
          ]}
        />
      </fieldset>
      {tipoDeEmpresa === null ? null : (
        <Selector
          dato="tipo-de-empresa-del-tipo"
          etiqueta={tipoDeEmpresa.etiqueta}
          nombre="tipoDeEmpresaId"
          valor={deEmpresa}
          alCambiar={setDeEmpresa}
          opciones={tipoDeEmpresa.opciones}
          textoDeElegir={tipoDeEmpresa.sinAsignar}
        />
      )}
      {conCapacidad ? (
        <CamposDeCapacidad textos={textos} valores={capacidad} alCambiar={cambiarCapacidad} />
      ) : null}
    </VentanaDeReservas>
  );
}

/** «Agregar tipo de la empresa» y «Editar tipo de la empresa»: solo el nombre. */
export function VentanaDeTipoDeEmpresa({
  abrir,
  titulo,
  accion,
  textos,
  nombre: nombreInicial,
  primaria = false,
}: Readonly<{
  abrir: string;
  titulo: string;
  accion: AccionDeFormulario;
  textos: TextosDeLasVentanas;
  nombre: string;
  primaria?: boolean;
}>) {
  const [nombre, setNombre] = useState(nombreInicial);
  return (
    <VentanaDeReservas
      abrir={abrir}
      varianteDeAbrir={primaria ? "primaria" : "secundaria"}
      titulo={titulo}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={nombre.trim() !== ""}
    >
      <Campo
        dato="nombre-de-tipo-de-habitacion"
        etiqueta={textos.nombre}
        nombre="nombre"
        valor={nombre}
        alCambiar={setNombre}
        autoComplete="off"
      />
    </VentanaDeReservas>
  );
}

/** «Dar de baja» un tipo de la empresa: muestra cuál y confirma. */
export function VentanaDeBajaDeTipoDeEmpresa({
  abrir,
  accion,
  textos,
  nombre,
}: Readonly<{
  abrir: string;
  accion: AccionDeFormulario;
  textos: TextosDeLasVentanas;
  nombre: string;
}>) {
  return (
    <VentanaDeReservas
      abrir={abrir}
      titulo={abrir}
      accion={accion}
      confirmar={abrir}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo
      proposito="confirmar"
    >
      <Texto>{nombre}</Texto>
    </VentanaDeReservas>
  );
}

export type PropsDeVentanaDeCapacidad = Readonly<{
  abrir: string;
  titulo: string;
  accion: AccionDeFormulario;
  textos: TextosDeLasVentanas;
  /** La capacidad de hoy, para cambiar solo lo que cambia. */
  capacidad: ValoresDeCapacidad;
  /** La primera fecha que se ofrece (mañana). */
  minimo: string;
}>;

/** «Cambiar la capacidad · Familiar»: desde qué día rige y la capacidad nueva. */
export function VentanaDeCapacidad({
  abrir,
  titulo,
  accion,
  textos,
  capacidad: inicial,
  minimo,
}: PropsDeVentanaDeCapacidad) {
  const [vigenteDesde, setVigenteDesde] = useState("");
  const [capacidad, cambiarCapacidad] = useCapacidad(inicial);
  return (
    <VentanaDeReservas
      abrir={abrir}
      titulo={titulo}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={vigenteDesde !== "" && completa(capacidad)}
    >
      <Campo
        dato="vigencia-de-la-capacidad"
        etiqueta={textos.vigenteDesde}
        nombre="vigenteDesde"
        tipo="date"
        minimo={minimo}
        valor={vigenteDesde}
        alCambiar={setVigenteDesde}
      />
      <CamposDeCapacidad textos={textos} valores={capacidad} alCambiar={cambiarCapacidad} />
    </VentanaDeReservas>
  );
}

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };

/**
 * «Desactivar» / «Reactivar» un tipo (maqueta: directo, sin ventana y sin aviso, DEC-RES-019): un botón de envío sin campos, ligado al tipo y a la versión que se vio. Repetirlo no duplica
 * (desactivar lo ya desactivado es éxito sin escribir) y el botón ignora el segundo toque mientras corre. El error sale debajo con el patrón común.
 */
export function BotonDeEstadoDelTipo({
  texto,
  accion,
}: Readonly<{ texto: string; accion: AccionDeFormulario }>) {
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={2}>
          <BotonDeEnvio variante="secundaria">{texto}</BotonDeEnvio>
          {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}
