"use client";

import { useState } from "react";
import type { CodigoDeStock } from "../../../../../src/capacidades/experiencia/respuesta-de-stock";
import { REGLA_DE_CANTIDAD } from "../../../../../src/capacidades/experiencia/reglas-de-cantidad";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoNumero } from "../../componentes/CampoNumero";
import { Selector } from "../../componentes/Selector";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import estilos from "./FormularioDeNuevaOrden.module.css";
import type { OpcionDeProducto, TextosDeNuevaOrden } from "./modelo-de-nueva-orden";

/** El código con que el servidor avisa «va a quedar en negativo» (nivel AVISAR): el botón pasa a «Producir igual» y el próximo envío confirma con la misma clave. */
const CODIGO_DE_AVISO = "STOCK_CONTROL_AVISA" satisfies CodigoDeStock;

export type PropsDeFormularioDeNuevaOrden = Readonly<{
  /** La acción de servidor con la clave de idempotencia ya ligada con `bind`: repetir el envío no duplica la orden. */
  accion: AccionDeFormulario;
  textos: TextosDeNuevaOrden;
  productos: readonly OpcionDeProducto[];
  hrefDeCancelar: string;
  /** Si el servidor deja abrir hoy: si no, el botón sale apagado. Solo una ayuda: el guard decide. */
  puedeEnviar: boolean;
  /** Si se ofrece «Vence»: con la función de lotes apagada no se pide (DEC-STK-043). */
  pideVencimiento: boolean;
}>;

/**
 * El formulario de «Nueva orden» (maqueta `produccion.html`, 09/11/2026): el producto, la cantidad a producir, el vencimiento (si el artículo lo pide) y «Abrir orden». Abrir da entrada a la tanda al stock (DEC-PRO-107); con faltante y el control en AVISAR, el servidor avisa
 * (el aviso sale debajo) y el botón pasa a «Producir igual»: reenvía confirmando con la MISMA clave, así que no se duplica. Cambiar el producto o la cantidad descarta la confirmación: lo que se confirma es lo
 * que se vio. La cantidad viaja como texto decimal canónico (`CampoNumero`, ADR-006); su validez (mayor que cero, cuatro decimales) la decide el servidor.
 */
export function FormularioDeNuevaOrden({
  accion,
  textos,
  productos,
  hrefDeCancelar,
  puedeEnviar,
  pideVencimiento,
}: PropsDeFormularioDeNuevaOrden) {
  const [producto, setProducto] = useState(productos[0]?.valor ?? "");
  const [cantidad, setCantidad] = useState("");
  const [vence, setVence] = useState("");
  const [avisado, setAvisado] = useState(false);
  const [cuantoQueda, setCuantoQueda] = useState("");
  const [noSe, setNoSe] = useState(false);
  const conciliacion = productos.find((p) => p.valor === producto)?.conciliacion ?? null;
  const conAviso: AccionDeFormulario = async (previo, datos) => {
    if (avisado) datos.set("confirmar", "1");
    // Solo se manda la respuesta si el producto tiene saldo que conciliar: una cantidad (el 0 incluido) o «No sé», nunca las dos.
    datos.delete("cuantoQueda");
    if (conciliacion !== null) {
      if (noSe) datos.set("noSe", "1");
      else datos.set("cuantoQueda", cuantoQueda);
    }
    // Cuando la acción sale bien, Next redirige y el pedido no devuelve valor: por eso `| undefined`.
    const resultado: Awaited<ReturnType<AccionDeFormulario>> | undefined = await accion(
      previo,
      datos,
    );
    setAvisado(resultado?.error?.codigo === CODIGO_DE_AVISO);
    return resultado;
  };
  // Con saldo que conciliar se pregunta siempre: una cantidad (el 0 incluido) o «No sé»; la orden se abre igual con «No sé».
  const respondido = conciliacion === null || noSe || cuantoQueda.trim() !== "";
  const completo = producto !== "" && cantidad.trim() !== "" && respondido;
  return (
    <FormularioDeAccion accion={conAviso}>
      <Selector
        dato="producto-a-producir"
        etiqueta={textos.producto}
        nombre="productoId"
        valor={producto}
        alCambiar={(valor) => {
          setAvisado(false);
          setProducto(valor);
          setCuantoQueda("");
          setNoSe(false);
        }}
        opciones={productos}
      />
      {conciliacion === null ? null : (
        <>
          <CampoNumero
            dato="cantidad-que-queda-de-la-tanda"
            etiqueta={conciliacion.pregunta}
            valor={cuantoQueda}
            alCambiar={(valor) => {
              setAvisado(false);
              setCuantoQueda(valor);
            }}
            regla={REGLA_DE_CANTIDAD}
            ayuda={conciliacion.saldoTeorico}
            simbolo={conciliacion.unidad === "" ? undefined : conciliacion.unidad}
            deshabilitado={noSe}
          />
          <Boton
            variante="secundaria"
            presionado={noSe}
            alTocar={() => {
              setAvisado(false);
              setCuantoQueda("");
              setNoSe(!noSe);
            }}
          >
            {textos.noSe}
          </Boton>
        </>
      )}
      <CampoNumero
        dato="cantidad-a-producir"
        etiqueta={textos.cantidad}
        nombre="cantidad"
        valor={cantidad}
        alCambiar={(valor) => {
          setAvisado(false);
          setCantidad(valor);
        }}
        regla={REGLA_DE_CANTIDAD}
      />
      {pideVencimiento ? (
        <Campo
          dato="vencimiento-del-lote-de-orden"
          etiqueta={textos.vence}
          nombre="vence"
          valor={vence}
          alCambiar={(valor) => {
            setAvisado(false);
            setVence(valor);
          }}
          tipo="date"
          autoComplete="off"
        />
      ) : null}
      <div className={estilos["acciones"]}>
        <a className={estilos["secundario"]} href={hrefDeCancelar}>
          {textos.cancelar}
        </a>
        {puedeEnviar && completo ? (
          <BotonDeEnvio>{avisado ? textos.producirIgual : textos.abrir}</BotonDeEnvio>
        ) : (
          <Boton deshabilitado>{textos.abrir}</Boton>
        )}
      </div>
    </FormularioDeAccion>
  );
}
