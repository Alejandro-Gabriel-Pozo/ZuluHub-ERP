"use client";

import { AvisoDeLoteVencido, tituloDeLoteVencido } from "../AvisoDeLoteVencido.cliente";
import {
  AvisoDeCargaAMano,
  avisoDeLaCarga,
  CONFIRMACIONES_DE_CARGA,
  type AvisoDeCarga,
  type TextosDeAvisoDeCarga,
} from "../AvisoDeCargaAMano.cliente";
import { useRef, useState } from "react";
import type { CodigoDeStock } from "../../../../../../src/capacidades/experiencia/respuesta-de-stock";
import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { Boton } from "../../../componentes/Boton.cliente";
import { Campo } from "../../../componentes/Campo";
import { Selector } from "../../../componentes/Selector";
import { BotonDeEnvio } from "../../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../../patrones/FormularioDeAccion.cliente";
import estilos from "./FormularioDeMovimiento.module.css";
import {
  CAMPOS_DEL_TIPO,
  loteCompleto,
  loteQueSePide,
  MOTIVO_CON_COSTO,
  type Opcion,
  type OpcionDeArticulo,
  type TipoDeMovimiento,
} from "./modelo-de-formularios";

/** El código con que el servidor avisa «va a quedar en negativo» (nivel AVISAR): la pantalla muestra su texto y el próximo envío lo confirma con la misma clave. */
const CODIGO_DE_AVISO = "STOCK_CONTROL_AVISA" satisfies CodigoDeStock;

export type PropsDeFormularioDeMovimiento = Readonly<{
  tipo: TipoDeMovimiento;
  /** La acción de servidor con la clave de idempotencia (y, al anular, el movimiento) ya ligadas con `bind`: repetir el envío no duplica. */
  accion: AccionDeFormulario;
  textos: Readonly<{
    deposito: string;
    origen: string;
    destino: string;
    articulo: string;
    sentido: string;
    cantidad: string;
    motivo: string;
    costo: string;
    opcional: string;
    /** Rótulos del lote de una entrada de un artículo controlado por lote (STK-E2b). */
    lote: string;
    vence: string;
    detalle: string;
    fecha: string;
    enviar: string;
    cancelar: string;
  }>;
  depositos: readonly Opcion[];
  articulos: readonly OpcionDeArticulo[];
  motivos: readonly Opcion[];
  sentidos: readonly Opcion[];
  hrefDeCancelar: string;
  /** Los textos de los avisos de la carga a mano (fecha pasada y entrada parecida). */
  aviso: TextosDeAvisoDeCarga;
  /** Si el servidor deja hacerlo hoy: si no, el botón sale apagado. Solo una ayuda: el guard decide. */
  puedeEnviar: boolean;
  /** Por qué no puede (nombra el permiso que falta, DEC-PAN-138); se ve junto al botón apagado. */
  motivoSinPermiso?: string | undefined;
}>;

/**
 * El formulario de los movimientos de stock a mano (maqueta `stock.html`): Entrada, Salida, Transferir, Ajustar y Anular comparten campos y envío. La cantidad, el costo y las reglas de cada motivo
 * las valida el servidor (con el nivel AVISAR el servidor avisa «va a quedar en negativo»: «Registrar» reenvía confirmando con la misma clave; con PERMITIR no aparece nunca); la pantalla solo ofrece lo que el tipo lleva (`CAMPOS_DEL_TIPO`) y apaga «enviar» mientras falte lo mínimo. La unidad es la del artículo: no se elige.
 */
export function FormularioDeMovimiento({
  tipo,
  accion,
  textos,
  depositos,
  articulos,
  motivos,
  sentidos,
  hrefDeCancelar,
  puedeEnviar,
  motivoSinPermiso,
  aviso,
}: PropsDeFormularioDeMovimiento) {
  const campos = CAMPOS_DEL_TIPO[tipo];
  const [deposito, setDeposito] = useState(depositos[0]?.valor ?? "");
  const [origen, setOrigen] = useState(depositos[0]?.valor ?? "");
  const [destino, setDestino] = useState(depositos[1]?.valor ?? "");
  const [articulo, setArticulo] = useState(articulos[0]?.valor ?? "");
  const [sentido, setSentido] = useState(sentidos[0]?.valor ?? "");
  const [cantidad, setCantidad] = useState("");
  const [motivo, setMotivo] = useState(motivos[0]?.valor ?? "");
  const [costo, setCosto] = useState("");
  const [lote, setLote] = useState("");
  const [vence, setVence] = useState("");
  const [detalle, setDetalle] = useState("");
  const [avisado, setAvisado] = useState(false);
  const [vencido, setVencido] = useState<string | null>(null);
  const [fecha, setFecha] = useState("");
  const [avisoDeCarga, setAvisoDeCarga] = useState<AvisoDeCarga | null>(null);
  /** Los avisos de la carga ya aceptados: viajan en los envíos siguientes (otro aviso puede venir después). */
  const aceptados = useRef(new Set<string>());
  /** Cambiar cualquier dato descarta la confirmación: lo que se confirma es lo que se vio. */
  const cambia = (poner: (valor: string) => void) => (valor: string) => {
    setAvisado(false);
    aceptados.current.clear();
    poner(valor);
  };
  const conAviso: AccionDeFormulario = async (previo, datos) => {
    if (avisado) datos.set("confirmar", "1");
    for (const nombre of CONFIRMACIONES_DE_CARGA) {
      if (aceptados.current.has(nombre)) datos.set(nombre, "1");
    }
    // Cuando la acción sale bien, Next redirige y el pedido no devuelve valor: por eso `| undefined`.
    const resultado: Awaited<ReturnType<AccionDeFormulario>> | undefined = await accion(
      previo,
      datos,
    );
    setAvisado(resultado?.error?.codigo === CODIGO_DE_AVISO);
    setVencido(tituloDeLoteVencido(resultado?.error));
    setAvisoDeCarga(avisoDeLaCarga(resultado?.error));
    return resultado;
  };
  // El lote se pide solo en una ENTRADA de un artículo controlado por lote (el servidor igual decide).
  const control =
    tipo === "ENTRADA"
      ? (articulos.find((a) => a.valor === articulo)?.controlDeLote ?? null)
      : null;
  const pideLote = loteQueSePide(control);
  const completo =
    loteCompleto(control, lote, vence) &&
    (!campos.deposito || deposito !== "") &&
    (!campos.origenYDestino || (origen !== "" && destino !== "")) &&
    (!campos.articulo || articulo !== "") &&
    (!campos.cantidad || cantidad.trim() !== "") &&
    (!campos.detalleObligatorio || detalle.trim() !== "");
  return (
    <FormularioDeAccion accion={conAviso}>
      {campos.deposito ? (
        <Selector
          dato="deposito-de-stock"
          etiqueta={textos.deposito}
          nombre="depositoId"
          valor={deposito}
          alCambiar={cambia(setDeposito)}
          opciones={depositos}
        />
      ) : null}
      {campos.origenYDestino ? (
        <>
          <Selector
            dato="deposito-de-stock"
            etiqueta={textos.origen}
            nombre="origenId"
            valor={origen}
            alCambiar={cambia(setOrigen)}
            opciones={depositos}
          />
          <Selector
            dato="deposito-de-stock"
            etiqueta={textos.destino}
            nombre="destinoId"
            valor={destino}
            alCambiar={cambia(setDestino)}
            opciones={depositos}
          />
        </>
      ) : null}
      {campos.articulo ? (
        <Selector
          dato="articulo-de-stock"
          etiqueta={textos.articulo}
          nombre="articuloId"
          valor={articulo}
          alCambiar={cambia(setArticulo)}
          opciones={articulos}
        />
      ) : null}
      {pideLote === null ? null : (
        <Campo
          dato="codigo-de-lote"
          etiqueta={textos.lote}
          nombre="loteCodigo"
          valor={lote}
          alCambiar={cambia(setLote)}
          autoComplete="off"
        />
      )}
      {pideLote?.vence === true ? (
        <Campo
          dato="vencimiento-de-lote"
          etiqueta={textos.vence}
          nombre="loteVence"
          tipo="date"
          valor={vence}
          alCambiar={cambia(setVence)}
        />
      ) : null}
      {campos.sentido ? (
        <Selector
          dato="sentido-de-ajuste"
          etiqueta={textos.sentido}
          nombre="sentido"
          valor={sentido}
          alCambiar={cambia(setSentido)}
          opciones={sentidos}
        />
      ) : null}
      {campos.cantidad ? (
        <Campo
          dato="cantidad-de-movimiento-de-stock"
          etiqueta={textos.cantidad}
          nombre="cantidad"
          valor={cantidad}
          alCambiar={cambia(setCantidad)}
          inputMode="decimal"
          autoComplete="off"
        />
      ) : null}
      {campos.motivo ? (
        <Selector
          dato="motivo-de-movimiento-de-stock"
          etiqueta={textos.motivo}
          nombre="motivo"
          valor={motivo}
          alCambiar={cambia(setMotivo)}
          opciones={motivos}
        />
      ) : null}
      {campos.costo && motivo === MOTIVO_CON_COSTO ? (
        <Campo
          dato="costo-por-unidad-de-entrada"
          etiqueta={textos.costo}

          ayuda={textos.opcional}
          nombre="costoUnitario"
          valor={costo}
          alCambiar={cambia(setCosto)}
          inputMode="decimal"
          autoComplete="off"
        />
      ) : null}
      {tipo === "ENTRADA" || tipo === "SALIDA" ? (
        <Campo
          dato="fecha-de-movimiento-de-stock"
          etiqueta={textos.fecha}
          ayuda={textos.opcional}
          nombre="fecha"
          tipo="date"
          valor={fecha}
          alCambiar={cambia(setFecha)}
        />
      ) : null}
      {tipo === "ENTRADA" || tipo === "SALIDA" || tipo === "AJUSTAR" || tipo === "ANULAR" ? (
        <AreaDeTexto
          dato="detalle-de-movimiento-de-stock"
          etiqueta={textos.detalle}
          nombre="detalle"
          valor={detalle}
          alCambiar={cambia(setDetalle)}
        />
      ) : null}
      {vencido === null ? null : (
        <AvisoDeLoteVencido
          titulo={vencido}
          alCorregir={() => {
            setVencido(null);
          }}
        />
      )}
      {avisoDeCarga === null ? null : (
        <AvisoDeCargaAMano
          aviso={avisoDeCarga}
          textos={aviso}
          alConfirmar={() => {
            aceptados.current.add(avisoDeCarga.confirmacion);
          }}
          alCerrar={() => {
            setAvisoDeCarga(null);
          }}
        />
      )}
      <div className={estilos["acciones"]}>
        <a className={estilos["secundario"]} href={hrefDeCancelar}>
          {textos.cancelar}
        </a>
        {puedeEnviar && completo ? (
          <BotonDeEnvio>{textos.enviar}</BotonDeEnvio>
        ) : (
          <Boton deshabilitado motivo={motivoSinPermiso}>
            {textos.enviar}
          </Boton>
        )}
      </div>
    </FormularioDeAccion>
  );
}
