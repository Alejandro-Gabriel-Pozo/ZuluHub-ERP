"use client";

import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { CampoImporte } from "../../componentes/CampoImporte";
import { Selector } from "../../componentes/Selector";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { Superposicion } from "../../patrones/Superposicion";
import { Pila } from "../../primitivas/Pila";
import {
  cambiosDe,
  esSinCargo,
  type CambioDePrecio,
  type PreciosDeUnConcepto,
  type TextosDeLaGrilla,
} from "./modelo-de-precios-de-tarifa";
import type { TextosDeTarifas } from "./modelo-de-tarifas";
import estilos from "./Reservas.module.css";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";

/** La acción de servidor, ya ligada a la tarifa, la versión y la temporada: falta decirle qué casillas cambiaron. */
export type GuardarPrecios = (
  cambios: readonly CambioDePrecio[],
  previo: Parameters<AccionDeFormulario>[0],
) => ReturnType<AccionDeFormulario>;

type Props = Readonly<{
  /** «Del … al …», la temporada cuyos precios se ven. */
  fechas: string;
  conceptos: readonly PreciosDeUnConcepto[];
  grilla: TextosDeLaGrilla;
  textos: TextosDeTarifas;
}>;

/** El selector de concepto y el concepto elegido (el primero mientras no se elija otro). */
function useConcepto(conceptos: readonly PreciosDeUnConcepto[], etiqueta: string) {
  const [elegido, setElegido] = useState(conceptos[0]?.productoId ?? "");
  const concepto = conceptos.find((c) => c.productoId === elegido) ?? conceptos[0];
  return {
    concepto,
    selector: (
      <Selector
        dato="concepto-a-tarifar"
        etiqueta={etiqueta}
        valor={concepto?.productoId ?? ""}
        alCambiar={setElegido}
        opciones={conceptos.map((c) => ({ valor: c.productoId, etiqueta: c.producto }))}
      />
    ),
  };
}

/**
 * «Precios» de una temporada, para quien puede editar: los de todos los conceptos se guardan juntos, todos o ninguno. Lo escrito se conserva al cambiar de concepto. Vaciar una casilla con
 * precio lo retira; 0 es «Sin cargo».
 */
export function VentanaDePrecios({
  fechas,
  conceptos,
  grilla,
  textos,
  guardar,
}: Props & Readonly<{ guardar: GuardarPrecios }>) {
  const [escritos, setEscritos] = useState<Readonly<Record<string, string>>>({});
  const { concepto, selector } = useConcepto(conceptos, grilla.concepto);
  const cambios = cambiosDe(conceptos, escritos);
  return (
    <VentanaDeReservas
      abrir={grilla.titulo}
      titulo={grilla.titulo}
      accion={(previo) => guardar(cambios, previo)}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={cambios.length > 0}
    >
      <p>{fechas}</p>
      {selector}
      {concepto?.tipos.map((t) => (
        <fieldset key={`${concepto.productoId}-${t.categoriaId}`} className={estilos["grupo"]}>
          <legend className={estilos["leyenda"]}>{t.nombre}</legend>
          <div className={estilos["dos"]}>
            {t.celdas.map((celda) => {
              const valor = escritos[celda.id] ?? celda.importe;
              return (
                <CampoImporte
                  key={celda.id}
                  dato="precio-de-la-tarifa"
                  etiqueta={celda.etiqueta}
                  valor={valor}
                  alCambiar={(v) => setEscritos((previos) => ({ ...previos, [celda.id]: v }))}
                  ayuda={
                    valor === ""
                      ? grilla.sinPrecio
                      : esSinCargo(valor)
                        ? grilla.sinCargo
                        : undefined
                  }
                />
              );
            })}
          </div>
        </fieldset>
      ))}
    </VentanaDeReservas>
  );
}

/** «Precios» de una temporada, para quien solo puede verlos. */
export function VentanaDePreciosDeLectura({ fechas, conceptos, grilla, textos }: Props) {
  const [abierta, setAbierta] = useState(false);
  const { concepto, selector } = useConcepto(conceptos, grilla.concepto);
  return (
    <>
      <Boton variante="secundaria" alTocar={() => setAbierta(true)}>
        {grilla.titulo}
      </Boton>
      <Superposicion
        abierta={abierta}
        titulo={grilla.titulo}
        proposito="detalle"
        alCerrar={() => setAbierta(false)}
        cerrable
        etiquetaDeCerrar={textos.cerrar}
      >
        <Pila separacion={3}>
          <p>{fechas}</p>
          {selector}
          {concepto?.tipos.map((t) => (
            <fieldset key={`${concepto.productoId}-${t.categoriaId}`} className={estilos["grupo"]}>
              <legend className={estilos["leyenda"]}>{t.nombre}</legend>
              <dl className={estilos["dos"]}>
                {t.celdas.map((celda) => (
                  <div key={celda.id} className={estilos["cabecera"]}>
                    <dt className={estilos["detalle"]}>{celda.etiqueta}</dt>
                    <dd>{celda.muestra}</dd>
                  </div>
                ))}
              </dl>
            </fieldset>
          ))}
        </Pila>
      </Superposicion>
    </>
  );
}
