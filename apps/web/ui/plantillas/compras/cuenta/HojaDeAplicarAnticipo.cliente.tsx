"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { Boton } from "../../../componentes/Boton.cliente";
import { CampoImporte } from "../../../componentes/CampoImporte";
import { Selector } from "../../../componentes/Selector";
import { ProveedorDeEnvioDeFormulario } from "../../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import { sinReiniciar } from "../../../patrones/sin-reinicio";
import { Superposicion } from "../../../patrones/Superposicion";
import { Pila } from "../../../primitivas/Pila";
import { importeDeAplicacionListo, importeSugerido } from "./modelo-de-anticipos";
import { PreguntasDelPedido, type PedidoDeLasFacturas } from "./PreguntasDelPedido.cliente";
import { CUENTA_INICIAL, type ResultadoDeCuenta } from "./resultado-de-cuenta";
import type { TextosDeCuenta } from "./textos-de-cuenta";

type OpcionParaAplicar = Readonly<{
  /** El id que viaja (el del anticipo o el del comprobante, según desde dónde se abre). */
  valor: string;
  /** Lo que se ve en la lista, ya armado («04/12/2026 · $ 1.000,00»). */
  etiqueta: string;
  /** Lo que esa opción tiene para aplicar (anticipo) o le falta (comprobante), texto decimal canónico. */
  disponible: string;
}>;

export type PropsDeHojaDeAplicarAnticipo = Readonly<{
  /** `aplicarDesdeElComprobanteAccion` o `aplicarDesdeElAnticipoAccion` con lo fijo y la clave de este intento ya ligados (`.bind`): no viajan en el formulario. */
  accion: (previo: ResultadoDeCuenta, datos: FormData) => Promise<ResultadoDeCuenta>;
  /**
   * Desde un comprobante se elige el ANTICIPO (`pagoId`); desde un anticipo se elige la FACTURA (`comprobanteId`). El campo que se elige viaja con ese nombre.
   */
  elegir: "ANTICIPO" | "FACTURA";
  opciones: readonly OpcionParaAplicar[];
  /** Lo que tiene lo que ya está fijo (lo que le falta al comprobante, o lo que tiene el anticipo): tope de lo que se sugiere. Texto decimal canónico. */
  tope: string;
  /** Los pedidos activos: desde un comprobante, el suyo; desde un anticipo, los de las facturas abiertas. Se pregunta por el de la factura donde se aplica. */
  pedidos: readonly PedidoDeLasFacturas[];
  textos: TextosDeCuenta;
}>;

/**
 * «Aplicar anticipo» (maqueta `pago-a-cuenta-y-retenciones.html`, modal `aplicarAnt`): elegir el anticipo (desde el detalle de una factura o un gasto) o la factura (desde un anticipo) y el importe, que se sugiere con el MENOR
 * entre lo que tiene el anticipo y lo que le falta a la factura (una cuenta exacta; el servidor la vuelve a hacer y no deja pasar de ninguno). La elige una PERSONA, nunca es automático. «Aplicar anticipo» queda apagado hasta tener
 * elección e importe y no se vuelve a tocar mientras envía; la clave del intento hace que un doble toque sea UNA aplicación y el repetido se ve como éxito. Un rechazo (otra persona aplicó antes) muestra el genérico y vuelve a leer la
 * pantalla. Mostrar no es autorizar: el servidor decide permiso, alcance y topes.
 */
export function HojaDeAplicarAnticipo({
  accion,
  elegir,
  opciones,
  tope,
  pedidos,
  textos,
}: PropsDeHojaDeAplicarAnticipo) {
  const router = useRouter();
  const [abierta, setAbierta] = useState(false);
  const primera = opciones[0];
  const [elegida, setElegida] = useState(primera?.valor ?? "");
  const [importe, setImporte] = useState(
    primera === undefined ? "" : importeSugerido(primera.disponible, tope),
  );
  const [respuestas, setRespuestas] = useState<Readonly<Record<string, string>>>({});
  const aPreguntar =
    elegir === "ANTICIPO" ? pedidos : pedidos.filter((p) => p.comprobanteIds.includes(elegida));
  const [resultado, enviar, enviando] = useActionState(accion, CUENTA_INICIAL);
  const ruta = resultado.estado === "HECHO" ? resultado.ruta : null;
  const huboError = resultado.estado === "ERROR";
  useEffect(() => {
    if (ruta !== null) window.location.assign(ruta);
  }, [ruta]);
  useEffect(() => {
    if (huboError) router.refresh();
  }, [huboError, resultado, router]);
  const alElegir = (valor: string) => {
    setElegida(valor);
    const opcion = opciones.find((o) => o.valor === valor);
    setImporte(opcion === undefined ? "" : importeSugerido(opcion.disponible, tope));
  };
  const nombre = elegir === "ANTICIPO" ? "pagoId" : "comprobanteId";
  return (
    <>
      <Boton
        variante="secundaria"
        alTocar={() => {
          setAbierta(true);
        }}
      >
        {textos.aplicarAnticipo}
      </Boton>
      <Superposicion
        abierta={abierta}
        proposito="editar"
        titulo={textos.aplicarAnticipo}
        alCerrar={() => {
          setAbierta(false);
        }}
        cerrable={!enviando}
        etiquetaDeCerrar={textos.cerrar}
      >
        <form action={enviar} onReset={sinReiniciar}>
          <ProveedorDeEnvioDeFormulario value={enviando}>
            <Pila separacion={3}>
              {elegir === "ANTICIPO" ? (
                <Selector
                  dato="anticipo-a-aplicar"
                  etiqueta={textos.anticiposSinFactura}
                  nombre={nombre}
                  valor={elegida}
                  alCambiar={alElegir}
                  opciones={opciones.map((o) => ({ valor: o.valor, etiqueta: o.etiqueta }))}
                />
              ) : (
                <Selector
                  dato="factura-donde-aplicar-el-anticipo"
                  etiqueta={textos.factura}
                  nombre={nombre}
                  valor={elegida}
                  alCambiar={alElegir}
                  opciones={opciones.map((o) => ({ valor: o.valor, etiqueta: o.etiqueta }))}
                />
              )}
              <CampoImporte
                dato="importe-de-aplicacion-de-anticipo"
                etiqueta={textos.importe}
                nombre="importe"
                valor={importe}
                alCambiar={setImporte}
              />
              <PreguntasDelPedido
                pedidos={aPreguntar}
                respuestas={respuestas}
                alCambiar={(pedidoId, valor) => {
                  setRespuestas((actuales) => ({ ...actuales, [pedidoId]: valor }));
                }}
                textos={textos}
              />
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
                deshabilitado={
                  elegida === "" ||
                  !importeDeAplicacionListo(importe) ||
                  aPreguntar.some((p) => (respuestas[p.pedidoId] ?? "") === "")
                }
              >
                {textos.aplicarAnticipo}
              </Boton>
            </Pila>
          </ProveedorDeEnvioDeFormulario>
        </form>
      </Superposicion>
    </>
  );
}
