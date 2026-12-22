"use client";

import { useState, useTransition } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Casilla } from "../../componentes/Casilla";
import { GrupoDeOpciones } from "../../componentes/GrupoDeOpciones";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";

export type PropsDeSaleEnLaCarta = Readonly<{
  promocionId: string;
  /** Las secciones activas de la carta, en las que puede salir (lista cerrada del servidor). */
  secciones: readonly Readonly<{ id: string; nombre: string }>[];
  /** Lo que el servidor dice hoy de esta promoción en el local de este dispositivo: si sale y en qué sección. */
  inicial: Readonly<{ sale: boolean; seccionId: string | null }>;
  textos: Readonly<{ saleEnLaCarta: string; seccionDeLaCarta: string }>;
  /** La acción de servidor: fija el ESTADO (no alterna); repetirla da el mismo estado, sin duplicar ni deshacer. */
  cambiar: (pedido: unknown) => Promise<Readonly<{ error: ErrorPublico | null }>>;
}>;

/**
 * El interruptor «Sale en la carta» de una promoción y la sección en que sale (E8-T10, PR-E3). Cada cambio se manda al servidor al hacerlo: prender pide primero la sección; apagar la deja como
 * estaba; cambiar la sección con la promoción prendida la mueve. La pantalla no decide nada (permiso, local, perilla y si la sección existe los vuelve a decidir el servidor): si lo rechaza, vuelve
 * a lo que estaba y dice el error. Mientras hay un pedido en vuelo no se toca nada, y un segundo toque con el mismo estado no cambia nada (el servidor fija un estado).
 */
export function SaleEnLaCartaDeLaPromocion({
  promocionId,
  secciones,
  inicial,
  textos,
  cambiar,
}: PropsDeSaleEnLaCarta) {
  const [sale, setSale] = useState(inicial.sale);
  const [seccionId, setSeccionId] = useState<string | null>(inicial.seccionId);
  const [error, setError] = useState<ErrorPublico | null>(null);
  const [ocupado, empezar] = useTransition();

  const enviar = (proximo: Readonly<{ sale: boolean; seccionId: string }>) => {
    const antes = { sale, seccionId };
    setSale(proximo.sale);
    setSeccionId(proximo.seccionId);
    setError(null);
    empezar(async () => {
      const respuesta = await cambiar({ promocionId, ...proximo });
      if (respuesta.error !== null) {
        setSale(antes.sale);
        setSeccionId(antes.seccionId);
        setError(respuesta.error);
      }
    });
  };

  const alternar = (marcada: boolean) => {
    if (marcada) {
      // Sin sección elegida no hay nada que mandar: se muestra la elección y se manda al elegirla.
      if (seccionId === null) {
        setSale(true);
        return;
      }
      enviar({ sale: true, seccionId });
      return;
    }
    const alguna = seccionId ?? secciones[0]?.id;
    if (alguna === undefined) {
      setSale(false);
      return;
    }
    enviar({ sale: false, seccionId: alguna });
  };

  return (
    <section>
      <Casilla
        dato="sale-en-la-carta-de-la-promocion"
        etiqueta={textos.saleEnLaCarta}
        marcada={sale}
        apagada={ocupado}
        alCambiar={alternar}
      />
      {sale ? (
        <GrupoDeOpciones
          dato="seccion-de-la-carta-de-la-promocion"
          nombre={textos.seccionDeLaCarta}
          varias={false}
          deshabilitado={ocupado}
          valor={seccionId === null ? [] : [seccionId]}
          alCambiar={(valor) => {
            const elegida = valor[0];
            if (elegida !== undefined) enviar({ sale: true, seccionId: elegida });
          }}
          opciones={secciones.map((s) => ({ id: s.id, etiqueta: s.nombre }))}
        />
      ) : null}
      {error === null ? null : <ErrorDeRespuesta error={error} />}
    </section>
  );
}
