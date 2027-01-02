"use client";

import { useState } from "react";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import estilos from "./CargarReserva.module.css";
import type { OpcionAconsejada, TextosDelConsejo, VistaDelConsejo } from "./modelo-del-consejo";

/** El consejo debajo de adultos y menores: el aviso, el tipo recomendado y, a pedido, los otros. Tocar uno cambia la habitación y el producto de la tarjeta (se ve en los selectores). */
export function ConsejoDeLaTarjeta({
  vista,
  textos,
  alElegir,
}: Readonly<{
  vista: VistaDelConsejo;
  textos: TextosDelConsejo;
  alElegir: (opcion: OpcionAconsejada) => void;
}>) {
  const [abierto, setAbierto] = useState(false);
  const elegir = (o: OpcionAconsejada) => (
    <Boton key={o.tipoId} variante="secundaria" alTocar={() => alElegir(o)}>
      {textos.elegir.replace("{tipo}", o.nombre)}
    </Boton>
  );
  const { recomendado, otros } = vista;
  return (
    <div className={estilos["consejo"]}>
      <Aviso tono="aviso">{vista.mensaje}</Aviso>
      {recomendado === null ? null : (
        <>
          <p>
            {textos.recomendado
              .replace("{tipo}", recomendado.nombre)
              .replace("{capacidad}", recomendado.capacidad)}
          </p>
          {elegir(recomendado)}
        </>
      )}
      {otros.length === 0 ? null : (
        <>
          <Boton variante="secundaria" alTocar={() => setAbierto((a) => !a)} presionado={abierto}>
            {textos.otros}
          </Boton>
          {abierto ? otros.map(elegir) : null}
        </>
      )}
    </div>
  );
}
