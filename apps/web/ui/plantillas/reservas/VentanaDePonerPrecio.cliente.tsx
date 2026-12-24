"use client";

import { useState } from "react";
import { CampoImporte } from "../../componentes/CampoImporte";
import { Selector } from "../../componentes/Selector";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";
import type { PonerPrecioDeLaTarjeta, TextosDelPrecio } from "./vista-de-la-reserva";
import estilos from "./Reserva.module.css";

/**
 * «Poner precio»: con una tarifa se ve, antes de guardar, lo que va a quedar noche por noche; «A mano» pide un total que el servidor reparte. Viaja solo la tarifa elegida (o ninguna) y el total
 * escrito: el total de la tarifa que se vio lo liga la página.
 */
export function VentanaDePonerPrecio({
  titulo,
  poner,
  accion,
  textos,
}: Readonly<{
  titulo: string;
  poner: Extract<PonerPrecioDeLaTarjeta, { tipo: "VENTANA" }>;
  accion: AccionDeFormulario;
  textos: TextosDelPrecio;
}>) {
  // La primera opción que hay: una tarifa o, sin ninguna, «A mano».
  const [elegida, setElegida] = useState(poner.opciones[0]?.valor ?? "");
  const [total, setTotal] = useState("");
  const tarifa = poner.tarifas.find((t) => t.tarifaId === elegida);
  const aMano = tarifa === undefined && poner.aMano;
  return (
    <VentanaDeReservas
      abrir={poner.abrir}
      // Con varias habitaciones, cada botón se distingue por la suya (lo oye el lector de pantalla; no se ve).
      abrirDe={titulo}
      titulo={`${poner.abrir} · ${titulo}`}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.volver}
      cerrar={textos.cerrar}
      // Un total en cero no se guarda (es una cortesía, con su botón): el texto decimal tiene que traer algún dígito distinto de cero.
      completo={tarifa !== undefined || (aMano && /[1-9]/.test(total))}
    >
      {/* Sin tarifas no hay nada que elegir: queda solo el importe. */}
      {poner.tarifas.length === 0 ? null : (
        <Selector
          dato="tarifa-del-precio"
          etiqueta={poner.rotuloDeTarifas}
          nombre="tarifaId"
          valor={elegida}
          alCambiar={setElegida}
          opciones={poner.opciones}
        />
      )}
      {tarifa === undefined ? null : (
        <dl className={estilos["vistaPrevia"]}>
          {tarifa.noches.map((n) => (
            <div key={n.fecha}>
              <dt>{n.fecha}</dt>
              <dd>{n.importe}</dd>
            </div>
          ))}
          <div>
            <dt>{textos.total}</dt>
            <dd>{tarifa.totalParaMostrar}</dd>
          </div>
        </dl>
      )}
      {!aMano ? null : (
        <CampoImporte
          dato="total-escrito-a-mano"
          etiqueta={textos.importe}
          nombre="total"
          valor={total}
          alCambiar={setTotal}
        />
      )}
      {poner.nota === null ? null : <p className={estilos["suave"]}>{poner.nota}</p>}
    </VentanaDeReservas>
  );
}
