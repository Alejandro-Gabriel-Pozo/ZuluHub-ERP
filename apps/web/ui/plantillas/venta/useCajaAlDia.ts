import { useEffect, useRef, useState, useTransition } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import type { CobroPreparado } from "../cobrar/modelo-de-cobro";

/**
 * Con el día o la caja en cierre la cuenta se arma y no se cobra (DEC-VEN-190); el cierre lo cancela otra persona o en otra pestaña. Al volver a la pestaña y al tocar «Cobrar» se vuelve a preguntar
 * el estado con una acción del servidor, SIN releer la página: sin conexión (o con una red que no llega) no pasa nada, la cuenta armada y el motivo siguen a la vista. Si ya se puede, sigue al cobro.
 * Cobrar lo decide igual el servidor.
 */
export function useCajaAlDia(
  delServidor: CobroPreparado | undefined,
  releer: (() => Promise<Respuesta<CobroPreparado>>) | undefined,
  alQuedarLista: () => void,
) {
  // Lo leído vale mientras la página no traiga otro estado: uno nuevo del servidor manda.
  const [leido, setLeido] = useState<Readonly<{ sobre: CobroPreparado; valor: CobroPreparado }>>();
  const preparado = leido !== undefined && leido.sobre === delServidor ? leido.valor : delServidor;
  const [releyendo, empezar] = useTransition();
  const pidioCobrar = useRef(false);
  const actual = useRef({ delServidor, releer, alQuedarLista });
  const motivo = preparado?.estado === "NO_PERMITIDO" ? preparado.motivo : undefined;
  const enCierre =
    releer !== undefined && (motivo === "DIA_EN_CIERRE" || motivo === "CAJA_EN_CIERRE");
  const lista = preparado?.estado === "LISTO" || preparado?.estado === "ELEGIR_CAJA";

  useEffect(() => {
    actual.current = { delServidor, releer, alQuedarLista };
  });

  const preguntar = () => {
    empezar(async () => {
      const { delServidor: sobre, releer: leer } = actual.current;
      if (sobre === undefined || leer === undefined) return;
      try {
        const r = await leer();
        if (r.ok) setLeido({ sobre, valor: r.dato });
      } catch {
        // Sin red: no hay nada nuevo que saber; queda lo que estaba.
      }
    });
  };
  const alPreguntar = useRef(preguntar);
  useEffect(() => {
    alPreguntar.current = preguntar;
  });

  useEffect(() => {
    if (!enCierre) return;
    const alVolver = () => {
      if (document.visibilityState === "visible") alPreguntar.current();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [enCierre]);
  useEffect(() => {
    if (!pidioCobrar.current || releyendo) return;
    pidioCobrar.current = false;
    if (lista) actual.current.alQuedarLista();
  }, [releyendo, lista]);

  return {
    preparado,
    enCierre,
    releyendo,
    cobrarReleyendo: () => {
      pidioCobrar.current = true;
      preguntar();
    },
  };
}
