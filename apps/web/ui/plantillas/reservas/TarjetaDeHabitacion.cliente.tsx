"use client";

import { useId, useRef } from "react";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import estilos from "./CargarReserva.module.css";
import { ConsejoDeLaTarjeta } from "./ConsejoDeLaTarjeta.cliente";
import {
  armarElConsejo,
  type ConsultarElConsejo,
  type OpcionAconsejada,
} from "./modelo-del-consejo";
import { useConsejoDelGrupo } from "./useConsejoDelGrupo";
import type { TextosDeCargarReserva } from "./modelo-de-cargar-reserva";
import reservas from "./Reservas.module.css";
import {
  diaDespues,
  excesoDeOcupantes,
  nombreDeCampo,
  nochesEntre,
  type CampoDeLaTarjeta,
  type HabitacionOfrecida,
  type Tarjeta,
} from "./tarjetas-de-cargar-reserva";

/**
 * Una habitación de «Cargar reserva» (maqueta v1, DEC-RES-043): la habitación, de qué día a qué día (con la línea viva de las noches), el producto que ESA habitación ofrece, la cama que ese
 * producto ofrece, cuántos adultos y menores. Si los ocupantes superan las plazas del producto, un aviso (no impide guardar). Cada campo viaja en el formulario con su
 * nombre `h<posición>.<campo>`; la cama con una sola opción va apagada y no viaja (el servidor la completa). «Quitar» solo sale si hay más de una habitación.
 */
export function TarjetaDeHabitacion({
  tarjeta,
  posicion,
  habitaciones,
  textos,
  hoy,
  conQuitar,
  consultarElConsejo,
  otras = [],
  alElegir,
  alCambiar,
  alQuitar,
}: Readonly<{
  tarjeta: Tarjeta;
  /** Desde cero: el número que se ve es uno más. */
  posicion: number;
  habitaciones: readonly HabitacionOfrecida[];
  textos: TextosDeCargarReserva;
  /** La primera noche que se ofrece. */
  hoy: string;
  conQuitar: boolean;
  /** El consejo por capacidad; sin la consulta, la tarjeta es la de siempre. */
  consultarElConsejo?: ConsultarElConsejo | undefined;
  /** Las demás tarjetas: sus habitaciones no se ofrecen para las mismas noches. */
  otras?: readonly Tarjeta[];
  alElegir?: ((opcion: OpcionAconsejada) => void) | undefined;
  alCambiar: (campo: CampoDeLaTarjeta, valor: string) => void;
  alQuitar: () => void;
}>) {
  const idDelTitulo = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const habitacion = habitaciones.find((h) => h.id === tarjeta.habitacionId);
  const productos = habitacion?.productos ?? [];
  const camas = productos.find((p) => p.id === tarjeta.armadoId)?.camas ?? [];
  const noches = nochesEntre(tarjeta.entrada, tarjeta.salida);
  const exceso = excesoDeOcupantes(tarjeta, habitaciones);
  const consejo = useConsejoDelGrupo(tarjeta, consultarElConsejo);
  const vista = armarElConsejo(consejo, tarjeta, otras, habitaciones, textos.consejo);
  return (
    <div ref={raiz} role="group" aria-labelledby={idDelTitulo} className={estilos["tarjeta"]}>
      <div className={estilos["cabecera"]}>
        <p id={idDelTitulo} className={estilos["titulo"]}>
          {textos.habitacionN.replace("{n}", String(posicion + 1))}
        </p>
        {conQuitar ? (
          <Boton variante="secundaria" alTocar={alQuitar}>
            {textos.quitar}
          </Boton>
        ) : null}
      </div>
      <Selector
        dato="habitacion-de-la-estadia"
        etiqueta={textos.habitacion}
        nombre={nombreDeCampo(posicion, "habitacionId")}
        valor={tarjeta.habitacionId}
        alCambiar={(v) => alCambiar("habitacionId", v)}
        opciones={habitaciones.map((h) => ({ valor: h.id, etiqueta: h.etiqueta }))}
      />
      <div className={reservas["dos"]}>
        <Campo
          dato="entrada-de-la-estadia"
          etiqueta={textos.entrada}
          nombre={nombreDeCampo(posicion, "entrada")}
          tipo="date"
          minimo={hoy}
          valor={tarjeta.entrada}
          alCambiar={(v) => alCambiar("entrada", v)}
        />
        <Campo
          dato="salida-de-la-estadia"
          etiqueta={textos.salida}
          nombre={nombreDeCampo(posicion, "salida")}
          tipo="date"
          minimo={diaDespues(tarjeta.entrada)}
          valor={tarjeta.salida}
          alCambiar={(v) => alCambiar("salida", v)}
        />
      </div>
      <p className={estilos["noches"]} role="status">
        {noches < 1
          ? ""
          : noches === 1
            ? textos.noche
            : textos.noches.replace("{n}", String(noches))}
      </p>
      <div className={reservas["dos"]}>
        <Selector
          dato="producto-de-la-estadia"
          etiqueta={textos.producto}
          nombre={nombreDeCampo(posicion, "armadoId")}
          valor={tarjeta.armadoId}
          alCambiar={(v) => alCambiar("armadoId", v)}
          opciones={productos.map((p) => ({ valor: p.id, etiqueta: p.etiqueta }))}
        />
        <Selector
          dato="cama-de-la-estadia"
          etiqueta={textos.cama}
          nombre={nombreDeCampo(posicion, "camaId")}
          valor={tarjeta.camaId}
          alCambiar={(v) => alCambiar("camaId", v)}
          opciones={camas.map((c) => ({ valor: c.id, etiqueta: c.etiqueta }))}
          textoDeElegir={camas.length > 1 ? textos.sinElegir : undefined}
          deshabilitado={camas.length <= 1}
        />
      </div>
      <div className={estilos["ocupantes"]}>
        <Campo
          dato="adultos-de-la-estadia"
          etiqueta={textos.adultos}
          nombre={nombreDeCampo(posicion, "adultos")}
          inputMode="numeric"
          autoComplete="off"
          valor={tarjeta.adultos}
          alCambiar={(v) => alCambiar("adultos", v)}
        />
        <Campo
          dato="menores-de-la-estadia"
          etiqueta={textos.menores}
          nombre={nombreDeCampo(posicion, "menores")}
          inputMode="numeric"
          autoComplete="off"
          valor={tarjeta.menores}
          alCambiar={(v) => alCambiar("menores", v)}
        />
      </div>
      {/* Un solo aviso: si excede el tipo, el consejo reemplaza al de las plazas del armado. */}
      {vista !== null && alElegir !== undefined ? (
        <ConsejoDeLaTarjeta
          vista={vista}
          textos={textos.consejo}
          alElegir={(opcion) => {
            alElegir(opcion);
            // El botón tocado desaparece: el foco pasa a «Habitación», que dice qué quedó elegido.
            raiz.current
              ?.querySelector<HTMLSelectElement>(
                `select[name="${nombreDeCampo(posicion, "habitacionId")}"]`,
              )
              ?.focus();
          }}
        />
      ) : exceso === null ? null : (
        <Aviso tono="aviso">
          {textos.ocupantes
            .replace("{n}", String(exceso.ocupantes))
            .replace("{m}", String(exceso.plazas))}
        </Aviso>
      )}
    </div>
  );
}
