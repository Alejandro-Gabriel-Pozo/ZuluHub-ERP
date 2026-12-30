"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import type { CobroPreparado } from "../cobrar/modelo-de-cobro";

/**
 * Con el día o la caja en cierre la cuenta se arma y no se cobra (DEC-VEN-190); el cierre lo cancela otra persona o en otra pestaña. Para cobrar esa misma cuenta, la pantalla vuelve a pedir el estado
 * al servidor SIN perder lo armado: al volver a la pestaña y al tocar «Cobrar». Si ya se puede, sigue al cobro; si no, queda el motivo a la vista. Cobrar lo decide igual el servidor.
 */
export function useCajaAlDia(preparado: CobroPreparado | undefined, alQuedarLista: () => void) {
  const router = useRouter();
  const [releyendo, empezar] = useTransition();
  const pidio = useRef(false);
  const seguir = useRef(alQuedarLista);
  const motivo = preparado?.estado === "NO_PERMITIDO" ? preparado.motivo : undefined;
  const enCierre = motivo === "DIA_EN_CIERRE" || motivo === "CAJA_EN_CIERRE";
  const lista = preparado?.estado === "LISTO" || preparado?.estado === "ELEGIR_CAJA";

  useEffect(() => {
    seguir.current = alQuedarLista;
  });
  useEffect(() => {
    if (!enCierre) return;
    const alVolver = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [enCierre, router]);
  useEffect(() => {
    if (!pidio.current || releyendo) return;
    pidio.current = false;
    if (lista) seguir.current();
  }, [releyendo, lista]);

  return {
    enCierre,
    releyendo,
    releer: () => {
      pidio.current = true;
      empezar(() => {
        router.refresh();
      });
    },
  };
}
