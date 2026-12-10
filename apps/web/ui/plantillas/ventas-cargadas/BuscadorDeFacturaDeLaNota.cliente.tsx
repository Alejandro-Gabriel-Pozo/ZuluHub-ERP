"use client";

import { useEffect, useState } from "react";
import { Campo } from "../../componentes/Campo";
import { OpcionesExcluyentes } from "../../componentes/OpcionesExcluyentes";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import { nombreDelComprobante } from "./modelo-de-comprobantes-cargados";
import type { FacturaParaLaNota, ResultadoDeLaBusqueda } from "./modelo-de-carga-de-comprobante";

export type PropsDeBuscadorDeFacturaDeLaNota = Readonly<{
  /** `buscarFacturasAccion` con la sucursal ya ligada: busca por número o por nombre; solo lee. */
  buscar: (escrito: string) => Promise<ResultadoDeLaBusqueda>;
  elegida: FacturaParaLaNota | null;
  alElegir: (factura: FacturaParaLaNota) => void;
  /** En la nota de crédito se ve cuánto se puede acreditar todavía; en la de débito no. */
  mostrarElSaldo: boolean;
  textos: Readonly<{ facturaQueCorrige: string; acreditable: string }>;
}>;

/** Lo que se espera antes de buscar mientras se escribe: no pide una búsqueda por cada tecla. */
const ESPERA_DE_LA_BUSQUEDA_EN_MS = 250;

/**
 * La factura que corrige una nota (CVC-3c-3): se busca por número o por nombre (sin botón: busca al escribir, con una espera corta), se elige entre las que encuentra y queda a la vista. Las que ofrece son solo las
 * vigentes de la sucursal (el servidor las filtra y limita); la elegida viaja como `factura` y el servidor vuelve a validar que sea de la empresa, de la sucursal y del mismo punto. El saldo acreditable lo calcula
 * el servidor; acá solo se muestra.
 */
export function BuscadorDeFacturaDeLaNota({
  buscar,
  elegida,
  alElegir,
  mostrarElSaldo,
  textos,
}: PropsDeBuscadorDeFacturaDeLaNota) {
  const [escrito, setEscrito] = useState("");
  const [encontradas, setEncontradas] = useState<readonly FacturaParaLaNota[]>([]);
  const [resultado, setResultado] = useState<ResultadoDeLaBusqueda>({ error: null, facturas: [] });

  useEffect(() => {
    let vigente = true;
    const espera = setTimeout(() => {
      void buscar(escrito).then((r) => {
        if (!vigente) return;
        setResultado(r);
        setEncontradas(r.facturas);
      });
    }, ESPERA_DE_LA_BUSQUEDA_EN_MS);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [buscar, escrito]);

  // La elegida queda a la vista aunque una búsqueda nueva ya no la traiga.
  const visibles =
    elegida === null || encontradas.some((f) => f.id === elegida.id)
      ? encontradas
      : [elegida, ...encontradas];
  return (
    <Pila separacion={2}>
      <Campo
        dato="busqueda-de-factura-de-la-carga-de-comprobante"
        etiqueta={textos.facturaQueCorrige}
        autoComplete="off"
        valor={escrito}
        alCambiar={setEscrito}
      />
      {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
      <OpcionesExcluyentes
        dato="factura-que-corrige-de-la-carga-de-comprobante"
        nombre="factura"
        valor={elegida?.id ?? ""}
        alCambiar={(id) => {
          const factura = visibles.find((f) => f.id === id);
          if (factura !== undefined) alElegir(factura);
        }}
        opciones={visibles.map((f) => ({
          valor: f.id,
          etiqueta: [
            nombreDelComprobante(f.tipo, f.puntoNumero, f.numero),
            f.receptorNombre ?? f.receptorDocumento,
          ]
            .filter((parte) => parte !== null)
            .join(" · "),
        }))}
      />
      {elegida !== null && mostrarElSaldo ? (
        <Texto>{`${textos.acreditable}: ${formatearImporte(elegida.saldo)}`}</Texto>
      ) : null}
    </Pila>
  );
}
