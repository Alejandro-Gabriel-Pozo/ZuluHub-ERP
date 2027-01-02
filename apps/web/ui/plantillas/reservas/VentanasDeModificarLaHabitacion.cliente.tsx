"use client";

import { Aviso } from "../../componentes/Aviso";
import { useState } from "react";
import { Campo } from "../../componentes/Campo";
import { CampoDeDocumento } from "../../componentes/CampoDeDocumento";
import { Selector } from "../../componentes/Selector";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import estilos from "./CargarReserva.module.css";
import { capacidadParaMostrar, type ConsultarElConsejo } from "./modelo-del-consejo";
import { useConsejoDelGrupo } from "./useConsejoDelGrupo";
import estilosDeCarga from "./CargarReserva.module.css";
import reservas from "./Reservas.module.css";
import { diaDespues, nochesEntre, tipoParaElFormato } from "./tarjetas-de-cargar-reserva";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";
import type { ModificarLaHabitacion, TextosDeModificar } from "./vista-de-la-reserva";

/** Las acciones de servidor de modificar UNA habitación, ya ligadas por la página con la estadía (y la versión que se vio, salvo vincular). Solo vienen las que se ofrecen. */
export type AccionesDeModificar = Readonly<{
  editar?: AccionDeFormulario | undefined;
  reprogramar?: AccionDeFormulario | undefined;
  producto?: AccionDeFormulario | undefined;
  cliente?: AccionDeFormulario | undefined;
}>;

type Comunes = Readonly<{
  /** «Habitación 101»: el título de cada ventana lo lleva. */
  titulo: string;
  accion: AccionDeFormulario;
  textos: TextosDeModificar;
}>;

const ventana = (textos: TextosDeModificar) => ({
  cancelar: textos.volver,
  cerrar: textos.cerrar,
});

/** «Editar»: los datos del huésped de ESTA habitación. El importe pactado y la nota no se ven ni viajan (el servidor conserva los que tiene). */
function VentanaDeEditar({
  titulo,
  accion,
  textos,
  valores,
  consultarElConsejo,
}: Comunes &
  Readonly<{
    valores: NonNullable<ModificarLaHabitacion["editar"]>;
    consultarElConsejo?: ConsultarElConsejo | undefined;
  }>) {
  const [titular, setTitular] = useState(valores.titular);
  const [telefono, setTelefono] = useState(valores.telefono);
  const [email, setEmail] = useState(valores.email);
  const [documentoTipo, setDocumentoTipo] = useState(valores.documentoTipo);
  const [documentoNumero, setDocumentoNumero] = useState(valores.documentoNumero);
  const [adultos, setAdultos] = useState(valores.adultos);
  const [menores, setMenores] = useState(valores.menores);
  const consejo = useConsejoDelGrupo(
    {
      habitacionId: valores.habitacionId,
      entrada: valores.entrada,
      salida: valores.salida,
      adultos,
      menores,
    },
    consultarElConsejo,
  );
  const exceso = consejo?.exceso ?? null;
  const cambioElGrupo = adultos !== valores.adultos || menores !== valores.menores;
  return (
    <VentanaDeReservas
      abrir={textos.editar}
      titulo={`${textos.editar} · ${titulo}`}
      accion={accion}
      confirmar={textos.guardar}
      {...ventana(textos)}
      completo={titular.trim() !== "" && adultos.trim() !== "" && menores.trim() !== ""}
    >
      <Campo
        dato="titular-de-la-estadia"
        etiqueta={textos.titular}
        nombre="titular"
        valor={titular}
        alCambiar={setTitular}
        autoComplete="off"
      />
      <div className={reservas["dos"]}>
        <Campo
          dato="telefono-de-la-estadia"
          etiqueta={textos.telefono}
          nombre="telefono"
          inputMode="tel"
          autoComplete="off"
          valor={telefono}
          alCambiar={setTelefono}
        />
        <Campo
          dato="email-de-la-estadia"
          etiqueta={textos.email}
          nombre="email"
          inputMode="email"
          autoComplete="off"
          valor={email}
          alCambiar={setEmail}
        />
      </div>
      <div className={reservas["dos"]}>
        <Selector
          dato="tipo-de-documento-de-la-estadia"
          etiqueta={textos.tipoDeDocumento}
          nombre="documentoTipo"
          valor={documentoTipo}
          alCambiar={setDocumentoTipo}
          opciones={valores.tiposDeDocumento}
          textoDeElegir={textos.sinElegir}
        />
        <CampoDeDocumento
          dato="numero-de-documento-de-la-estadia"
          etiqueta={textos.numeroDeDocumento}
          nombre="documentoNumero"
          tipo={tipoParaElFormato(documentoTipo)}
          valor={documentoNumero}
          alCambiar={setDocumentoNumero}
        />
      </div>
      <div className={reservas["dos"]}>
        <Campo
          dato="adultos-de-la-estadia"
          etiqueta={textos.adultos}
          nombre="adultos"
          inputMode="numeric"
          autoComplete="off"
          valor={adultos}
          alCambiar={setAdultos}
        />
        <Campo
          dato="menores-de-la-estadia"
          etiqueta={textos.menores}
          nombre="menores"
          inputMode="numeric"
          autoComplete="off"
          valor={menores}
          alCambiar={setMenores}
        />
      </div>
      <div className={estilosDeCarga["consejo"]}>
        {exceso === null ? null : (
          <Aviso tono="aviso">
            {`${textos.consejo.admite
              .replace("{tipo}", exceso.nombre)
              .replace(
                "{capacidad}",
                capacidadParaMostrar(exceso, textos.consejo),
              )} ${textos.consejo.salidaAlEditar}`}
          </Aviso>
        )}
        {valores.avisoDePrecio === null || !cambioElGrupo ? null : (
          <Aviso tono="aviso">{valores.avisoDePrecio}</Aviso>
        )}
      </div>
    </VentanaDeReservas>
  );
}

/** «Reprogramar»: otras fechas en la MISMA habitación, con la línea viva de las noches. Con el huésped en la casa, la entrada sale apagada y no viaja (el servidor la conserva). */
function VentanaDeReprogramar({
  titulo,
  accion,
  textos,
  valores,
}: Comunes & Readonly<{ valores: NonNullable<ModificarLaHabitacion["reprogramar"]> }>) {
  const [entrada, setEntrada] = useState(valores.entrada);
  const [salida, setSalida] = useState(valores.salida);
  const noches = nochesEntre(entrada, salida);
  return (
    <VentanaDeReservas
      abrir={textos.reprogramar}
      titulo={`${textos.reprogramar} · ${titulo}`}
      accion={accion}
      confirmar={textos.guardar}
      {...ventana(textos)}
      completo={noches >= 1}
    >
      <div className={reservas["dos"]}>
        <Campo
          dato="entrada-de-la-estadia"
          etiqueta={textos.entrada}
          nombre="entrada"
          tipo="date"
          minimo={valores.minimoDeEntrada}
          valor={entrada}
          alCambiar={setEntrada}
          deshabilitado={valores.entradaFija}
        />
        <Campo
          dato="salida-de-la-estadia"
          etiqueta={textos.salida}
          nombre="salida"
          tipo="date"
          minimo={valores.minimoDeSalida ?? diaDespues(entrada)}
          valor={salida}
          alCambiar={setSalida}
        />
      </div>
      <p className={estilos["noches"]} role="status">
        {noches < 1
          ? ""
          : noches === 1
            ? textos.noche
            : textos.noches.replace("{n}", String(noches))}
      </p>
    </VentanaDeReservas>
  );
}

/** «Cambiar producto»: el producto entre los que ESTA habitación admite y la cama entre las que ofrece; con una sola cama, apagada y no viaja (el servidor la completa). */
function VentanaDeCambiarProducto({
  titulo,
  accion,
  textos,
  valores,
}: Comunes & Readonly<{ valores: NonNullable<ModificarLaHabitacion["producto"]> }>) {
  const [armadoId, setArmadoId] = useState(valores.armadoId);
  const [camaId, setCamaId] = useState(valores.camaId);
  const camas = valores.productos.find((p) => p.id === armadoId)?.camas ?? [];
  const elegir = (nuevo: string): void => {
    setArmadoId(nuevo);
    const ofrecidas = valores.productos.find((p) => p.id === nuevo)?.camas ?? [];
    setCamaId(ofrecidas.length === 1 ? (ofrecidas[0]?.id ?? "") : "");
  };
  return (
    <VentanaDeReservas
      abrir={textos.cambiarProducto}
      titulo={`${textos.cambiarProducto} · ${titulo}`}
      accion={accion}
      confirmar={textos.guardar}
      {...ventana(textos)}
      completo={armadoId !== "" && (camas.length <= 1 || camaId !== "")}
    >
      <Selector
        dato="producto-de-la-estadia"
        etiqueta={textos.producto}
        nombre="armadoId"
        valor={armadoId}
        alCambiar={elegir}
        opciones={valores.productos.map((p) => ({ valor: p.id, etiqueta: p.etiqueta }))}
        textoDeElegir={armadoId === "" ? textos.sinElegir : undefined}
      />
      <Selector
        dato="cama-de-la-estadia"
        etiqueta={textos.cama}
        nombre="camaId"
        valor={camaId}
        alCambiar={setCamaId}
        opciones={camas.map((c) => ({ valor: c.id, etiqueta: c.etiqueta }))}
        textoDeElegir={camas.length > 1 ? textos.sinElegir : undefined}
        deshabilitado={camas.length <= 1}
      />
    </VentanaDeReservas>
  );
}

/** «Vincular cliente»: un cliente que ya existe. No se deshace: al tocar «Guardar» pide confirmar en la misma ventana. */
function VentanaDeVincularCliente({
  titulo,
  accion,
  textos,
  valores,
}: Comunes & Readonly<{ valores: NonNullable<ModificarLaHabitacion["cliente"]> }>) {
  const [parteId, setParteId] = useState("");
  const nombre = valores.opciones.find((o) => o.valor === parteId)?.etiqueta ?? "";
  return (
    <VentanaDeReservas
      abrir={textos.vincularCliente}
      titulo={`${textos.vincularCliente} · ${titulo}`}
      accion={accion}
      confirmar={textos.guardar}
      {...ventana(textos)}
      completo={nombre !== ""}
      confirmacion={{
        texto: textos.vincularConfirmar.replace("{nombre}", nombre),
        confirmar: textos.vincularCliente,
      }}
    >
      <Selector
        dato="cliente-de-la-estadia"
        etiqueta={textos.cliente}
        nombre="parteId"
        valor={parteId}
        alCambiar={setParteId}
        opciones={valores.opciones}
        textoDeElegir={textos.sinElegir}
      />
    </VentanaDeReservas>
  );
}

/**
 * Modificar una habitación abierta desde la ficha de la reserva (DEC-RES-049): «Editar», «Reprogramar», «Cambiar producto» y «Vincular cliente», cada una en su ventana y cada una UN caso de uso (nunca
 * queda nada a medias). El modelo ya dejó solo lo que el estado y el permiso permiten; una parte sin su acción ligada no se dibuja (cierra, no abre). Lo que el servidor rechace sale dentro de la ventana.
 */
export function BotonesDeModificar({
  titulo,
  modificar,
  acciones,
  textos,
  consultarElConsejo,
}: Readonly<{
  consultarElConsejo?: ConsultarElConsejo | undefined;
  titulo: string;
  modificar: ModificarLaHabitacion;
  acciones: AccionesDeModificar;
  textos: TextosDeModificar;
}>) {
  const { editar, reprogramar, producto, cliente } = modificar;
  const comunes = { titulo, textos };
  return (
    <>
      {editar === null || acciones.editar === undefined ? null : (
        <VentanaDeEditar
          {...comunes}
          accion={acciones.editar}
          valores={editar}
          consultarElConsejo={consultarElConsejo}
        />
      )}
      {reprogramar === null || acciones.reprogramar === undefined ? null : (
        <VentanaDeReprogramar {...comunes} accion={acciones.reprogramar} valores={reprogramar} />
      )}
      {producto === null || acciones.producto === undefined ? null : (
        <VentanaDeCambiarProducto {...comunes} accion={acciones.producto} valores={producto} />
      )}
      {cliente === null || acciones.cliente === undefined ? null : (
        <VentanaDeVincularCliente {...comunes} accion={acciones.cliente} valores={cliente} />
      )}
    </>
  );
}
