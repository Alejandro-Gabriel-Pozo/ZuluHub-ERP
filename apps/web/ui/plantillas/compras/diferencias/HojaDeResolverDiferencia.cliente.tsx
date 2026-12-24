"use client";

import { useState } from "react";
import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";
import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { Selector } from "../../../componentes/Selector";
import { HojaDeAccionConMotivo } from "../../../patrones/HojaDeAccionConMotivo.cliente";
import { Pila } from "../../../primitivas/Pila";

export type ResultadoDeResolver =
  | Readonly<{ estado: "INICIAL" }>
  | Readonly<{ estado: "HECHO"; ruta: string }>
  | Readonly<{ estado: "ERROR"; error: ErrorPublico }>;

type Props = Readonly<{
  /** La acción con la diferencia ya ligada (`.bind`): el id no viaja en el formulario. */
  accion: (previo: ResultadoDeResolver, datos: FormData) => Promise<ResultadoDeResolver>;
  opciones: readonly Readonly<{ valor: string; etiqueta: string }>[];
  textos: Readonly<{
    resolver: string;
    motivo: string;
    sinElegir: string;
    cancelar: string;
    cerrarHoja: string;
  }>;
}>;

/** «Resolver una diferencia»: qué se hace y por qué. No se reabre; repetir lo mismo es seguro en el servidor, que además decide si esa resolución sirve para esta diferencia. */
export function HojaDeResolverDiferencia({ accion, opciones, textos }: Props) {
  const [resolucion, setResolucion] = useState("");
  return (
    <HojaDeAccionConMotivo
      accion={accion}
      inicial={{ estado: "INICIAL" }}
      botonDeAbrir={textos.resolver}
      botonDeConfirmar={textos.resolver}
      titulo={textos.resolver}
      textos={{ cancelar: textos.cancelar, cerrar: textos.cerrarHoja }}
      tono="neutro"
      campo={({ valor, alCambiar }) => (
        <Pila separacion={3}>
          <Selector
            dato="resolucion-de-la-diferencia"
            etiqueta={textos.resolver}
            nombre="resolucion"
            valor={resolucion}
            alCambiar={setResolucion}
            textoDeElegir={textos.sinElegir}
            opciones={opciones}
            requerido
          />
          <AreaDeTexto
            dato="motivo-de-la-resolucion-de-diferencia"
            etiqueta={textos.motivo}
            nombre="motivo"
            valor={valor}
            alCambiar={alCambiar}
          />
        </Pila>
      )}
    />
  );
}
