"use client";

import { useEffect, useState } from "react";
import type { Respuesta } from "../../../../../../src/capacidades/experiencia/respuesta";
import {
  AvisoDeCambiosSinGuardar,
  hayCambios,
} from "../../../patrones/AvisoDeCambiosSinGuardar.cliente";
import { Aviso } from "../../../componentes/Aviso";
import { Boton } from "../../../componentes/Boton.cliente";
import { ErrorDelDetalle } from "../../../patrones/ErrorDelDetalle";
import { Texto } from "../../../primitivas/Texto";
import { comoRegistro } from "../facturas/apoyo-de-facturas";
import { esPedidoDelMotivo } from "../modelo-del-motivo-de-la-diferencia";
import { irAPorDefecto } from "../nueva/apoyo-de-nueva-compra";
import { BloqueDeFactura } from "../nueva/BloqueDeFactura.cliente";
import {
  FACTURA_VACIA,
  loEscritoEnLaFactura,
  facturaParaCotizar,
  facturaParaElServidor,
  lineasParaAvisar,
  type FacturaCotizada,
  type FacturaEscrita,
} from "../nueva/modelo-de-factura";
import type { RenglonCotizado, RenglonEscrito } from "../nueva/modelo-de-nueva-compra";
import { useEnvioDeLaCompra } from "../nueva/useEnvioDeLaCompra.cliente";
import { useLecturaDemorada } from "../nueva/useLecturaDemorada";
import { rutaDeLaCompra } from "../rutas-de-compras";
import type { TextosDeFacturaDeLaCompra } from "./textos-de-factura-de-la-compra";
import { conConfirmado, conElImporteEnPesos, useConfirmaciones } from "../confirmaciones-de-carga";
import estilos from "../nueva/NuevaCompra.module.css";
import type { AccionesDePuntoDeVenta } from "../SelectorDePuntoDeVenta.cliente";

export type PropsDeFormularioDeCargarLaFactura = Readonly<{
  textos: TextosDeFacturaDeLaCompra;
  /** El día de hoy en Argentina (`AAAA-MM-DD`, lo calcula el servidor). */
  hoy: string;
  /** Los puntos de venta del proveedor: se elige uno de su ficha o se da de alta otro. */
  puntosDeVenta: AccionesDePuntoDeVenta;
  /** El proveedor del comprobante: sus puntos de venta. */
  proveedorId: string | null;
  recepcionId: string;
  /** Los renglones recibidos: el producto y la cantidad vienen precargados; el precio lo escribe la persona de la factura. */
  renglones: readonly RenglonEscrito[];
  /** El proveedor todavía no tiene CUIT: la primera factura lo pide. */
  pideCuit: boolean;
  cotizarFactura: (factura: unknown) => Promise<Respuesta<FacturaCotizada>>;
  /** Los avisos del servidor sobre lo escrito (DEC-COM-212): no frenan nada. */
  avisar: (
    pedido: unknown,
  ) => Promise<Respuesta<Readonly<{ masCantidad: boolean; otroPrecio: boolean }>>>;
  enviar: (
    pedido: unknown,
  ) => Promise<Respuesta<Readonly<{ comprobanteId: string; yaExistia: boolean }>>>;
  irA?: (ruta: string) => void;
  esperaEntreVerificacionesMs?: number | undefined;
  esperaDeLaLecturaMs?: number | undefined;
}>;

const SIN_COTIZADOS: ReadonlyMap<string, RenglonCotizado> = new Map();

/**
 * La factura de una compra ya recibida: el mismo bloque de factura de «Nueva compra» sobre los renglones recibidos. Lo que se muestra de importes lo calcula el SERVIDOR. El envío es idempotente por intento (`useEnvioDeLaCompra`): el
 * botón se apaga al primer toque y un reintento manda la misma clave con el mismo pedido. Al terminar abre la compra. El stock no se toca.
 */
export function FormularioDeCargarLaFactura({
  textos,
  hoy,
  puntosDeVenta,
  proveedorId,
  recepcionId,
  renglones,
  pideCuit,
  cotizarFactura,
  avisar,
  enviar,
  irA = irAPorDefecto,
  esperaEntreVerificacionesMs,
  esperaDeLaLecturaMs,
}: PropsDeFormularioDeCargarLaFactura) {
  const [factura, setFactura] = useState<FacturaEscrita>(FACTURA_VACIA);
  const { envio, comprar, inesperado } = useEnvioDeLaCompra({
    accion: comoRegistro(enviar, (f) => f.comprobanteId),
    diccionario: {},
    esperaEntreVerificacionesMs,
  });
  const cuentas = useLecturaDemorada(
    facturaParaCotizar(factura, renglones, SIN_COTIZADOS),
    cotizarFactura,
    esperaDeLaLecturaMs,
  );
  const lineas = lineasParaAvisar(factura, renglones, SIN_COTIZADOS);
  const avisos = useLecturaDemorada(
    lineas.length === 0 ? null : { recepcionId, lineas },
    avisar,
    esperaDeLaLecturaMs,
  );
  const completa = facturaParaElServidor(factura, renglones, SIN_COTIZADOS, pideCuit, cuentas.dato);

  const { estado } = envio;
  const confirmar = useConfirmaciones(envio.estado);
  const pideElMotivo = estado.tipo === "rechazado" && esPedidoDelMotivo(estado.rechazo);
  const hecho = estado.tipo === "hecho";
  const incierto = estado.tipo === "incierto";
  const editable = !envio.enCurso && !incierto && !hecho;
  useEffect(() => {
    if (hecho) irA(rutaDeLaCompra(recepcionId));
  }, [hecho, recepcionId, irA]);

  const tocar = () => {
    if (!editable || completa === null) return;
    const pedido = { recepcionId, factura: completa };
    confirmar(recepcionId, (c) => comprar(conConfirmado(pedido, "factura", c)));
  };

  return (
    <div className={estilos["pantalla"]}>
      <AvisoDeCambiosSinGuardar
        hayCambios={
          !hecho &&
          hayCambios<Record<string, unknown>>(
            loEscritoEnLaFactura(factura),
            loEscritoEnLaFactura(FACTURA_VACIA),
          )
        }
      />
      <BloqueDeFactura
        puntosDeVenta={puntosDeVenta}
        proveedorId={proveedorId}
        factura={factura}
        alCambiar={(nueva) => {
          setFactura(nueva);
          // Cualquier cambio (salvo el motivo que se acaba de pedir) es otro intento.
          if (nueva.motivo === factura.motivo) envio.reiniciar();
        }}
        renglones={renglones}
        cotizados={SIN_COTIZADOS}
        cuentas={cuentas.dato}
        pideElMotivo={pideElMotivo}
        pideCuit={pideCuit}
        textos={textos.factura}
        hoy={hoy}
        deshabilitado={!editable}
      />

      {avisos.dato?.masCantidad === true ? <Aviso tono="aviso">{textos.masCantidad}</Aviso> : null}
      {avisos.dato?.otroPrecio === true ? <Aviso tono="aviso">{textos.otroPrecio}</Aviso> : null}

      {estado.tipo === "rechazado" ? (
        <ErrorDelDetalle error={conElImporteEnPesos(estado.rechazo)} />
      ) : null}
      {estado.tipo !== "rechazado" && cuentas.error !== null ? (
        <ErrorDelDetalle error={cuentas.error} />
      ) : null}
      {incierto ? (
        <Aviso
          tono="aviso"
          accion={
            envio.enCurso ? undefined : (
              <Boton ancho="completo" variante="secundaria" alTocar={envio.enviar}>
                {textos.reintentar}
              </Boton>
            )
          }
        >
          <Texto>{envio.motivoQueNoPuede ?? ""}</Texto>
          {inesperado?.referencia === undefined ? null : <Texto>{inesperado.referencia}</Texto>}
        </Aviso>
      ) : null}

      <Boton
        ancho="completo"
        alTocar={tocar}
        enviando={envio.enCurso || hecho}
        textoEnviando={textos.enviando}
        deshabilitado={!envio.enCurso && !hecho && (completa === null || envio.bloqueado)}
        motivo={incierto ? undefined : envio.motivoQueNoPuede}
      >
        {textos.cargarFactura}
      </Boton>
    </div>
  );
}
