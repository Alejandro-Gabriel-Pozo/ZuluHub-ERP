"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Respuesta } from "../../../../../../src/capacidades/experiencia/respuesta";
import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { Aviso } from "../../../componentes/Aviso";
import { Boton } from "../../../componentes/Boton.cliente";
import { CampoImporte } from "../../../componentes/CampoImporte";
import { ErrorDelDetalle } from "../../../patrones/ErrorDelDetalle";
import { Superposicion } from "../../../patrones/Superposicion";
import { Pila } from "../../../primitivas/Pila";
import { Texto } from "../../../primitivas/Texto";
import { irAPorDefecto } from "../nueva/apoyo-de-nueva-compra";
import { useEnvioDeLaCompra } from "../nueva/useEnvioDeLaCompra.cliente";
import { rutaDeLaFactura } from "../rutas-de-compras";
import { comoRegistro } from "./apoyo-de-facturas";
import type { TextosDeFacturas } from "./textos-de-facturas";

export type PropsDeCorregirElCosto = Readonly<{
  comprobanteId: string;
  recepcionId: string;
  linea: number;
  /** Las correcciones que tenía la línea al armar la pantalla: si otra persona corrigió antes, el servidor rechaza sin escribir. */
  correccionesVistas: number;
  /** El producto, la sucursal con lo recibido y el costo que rige hoy, ya armados por el servidor. */
  hoja: Readonly<{ producto: string; sucursalYCantidad: string; precioNeto: string }>;
  /** El precio que rige hoy, como texto decimal: mandar el mismo no es una corrección y «Corregir» queda apagado. */
  precioVigente: string;
  corregir: (
    pedido: unknown,
  ) => Promise<Respuesta<Readonly<{ recepcionId: string; linea: number; yaExistia: boolean }>>>;
  textos: Pick<
    TextosDeFacturas,
    "corregir" | "precioNeto" | "motivo" | "cancelar" | "cerrar" | "enviando" | "reintentar"
  >;
  /** Adónde va al terminar. Por defecto, una navegación completa al detalle de la factura. */
  irA?: (ruta: string) => void;
  esperaEntreVerificacionesMs?: number | undefined;
}>;

/**
 * «Corregir» el costo que una línea recibida tomó de la factura (DEC-COM-238): la hoja muestra lo que rige hoy y pide el precio neto nuevo y el motivo. El envío es el de un intento
 * (`useEnvioDeLaCompra`): el botón se apaga al primer toque y un reintento manda la misma clave con el mismo pedido, así que no hay dos correcciones. Al terminar recarga el detalle.
 */
/** «1.500000» y «1.50» son el mismo precio. */
const sinCerosDeMas = (precio: string): string =>
  precio.includes(".") ? precio.replace(/0+$/, "").replace(/\.$/, "") : precio;

export function CorregirElCosto({
  comprobanteId,
  recepcionId,
  linea,
  correccionesVistas,
  hoja,
  precioVigente,
  corregir,
  textos,
  irA = irAPorDefecto,
  esperaEntreVerificacionesMs,
}: PropsDeCorregirElCosto) {
  const [abierta, setAbierta] = useState(false);
  const [precio, setPrecio] = useState("");
  const [motivo, setMotivo] = useState("");
  const { envio, comprar, inesperado } = useEnvioDeLaCompra({
    accion: comoRegistro(corregir, (c) => c.recepcionId),
    diccionario: {},
    esperaEntreVerificacionesMs,
  });
  const { estado } = envio;
  const hecho = estado.tipo === "hecho";
  const incierto = estado.tipo === "incierto";
  const fijo = envio.enCurso || incierto || hecho;
  // Lo que el servidor rechazaría con el genérico: sin precio, el mismo precio, o un motivo sin ninguna letra.
  const sinCambioQueMandar =
    precio === "" ||
    sinCerosDeMas(precio) === sinCerosDeMas(precioVigente) ||
    !/\p{L}/u.test(motivo);

  // Un rechazo puede ser que otra persona corrigió antes: se relee la ficha (la hoja muestra lo que rige hoy) y el rechazo queda a la vista.
  const router = useRouter();
  const rechazo = estado.tipo === "rechazado" ? estado.rechazo : null;
  useEffect(() => {
    if (rechazo !== null) router.refresh();
  }, [rechazo, router]);

  useEffect(() => {
    if (hecho) irA(rutaDeLaFactura(comprobanteId));
  }, [hecho, irA, comprobanteId]);

  return (
    <>
      <Boton
        variante="secundaria"
        alTocar={() => {
          setAbierta(true);
        }}
      >
        {textos.corregir}
      </Boton>
      <Superposicion
        abierta={abierta}
        proposito="editar"
        titulo={textos.corregir}
        alCerrar={() => {
          setAbierta(false);
        }}
        cerrable={!envio.enCurso}
        etiquetaDeCerrar={textos.cerrar}
      >
        <Pila separacion={3}>
          <Texto>{hoja.producto}</Texto>
          <Texto>{hoja.sucursalYCantidad}</Texto>
          <Texto>{hoja.precioNeto}</Texto>
          <CampoImporte
            dato="precio-corregido-de-compra"
            etiqueta={textos.precioNeto}
            nombre="precio"
            valor={precio}
            alCambiar={setPrecio}
          />
          <AreaDeTexto
            dato="motivo-de-correccion-de-compra"
            etiqueta={textos.motivo}
            nombre="motivo"
            valor={motivo}
            alCambiar={setMotivo}
          />
          {estado.tipo === "rechazado" ? <ErrorDelDetalle error={estado.rechazo} /> : null}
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
            variante="secundaria"
            alTocar={() => {
              setAbierta(false);
            }}
            deshabilitado={envio.enCurso || hecho}
          >
            {textos.cancelar}
          </Boton>
          <Boton
            ancho="completo"
            alTocar={() => {
              if (fijo || sinCambioQueMandar) return;
              comprar({ recepcionId, linea, correccionesVistas, precio, motivo });
            }}
            enviando={envio.enCurso || hecho}
            textoEnviando={textos.enviando}
            deshabilitado={!envio.enCurso && !hecho && (envio.bloqueado || sinCambioQueMandar)}
            motivo={incierto ? undefined : envio.motivoQueNoPuede}
          >
            {textos.corregir}
          </Boton>
        </Pila>
      </Superposicion>
    </>
  );
}
