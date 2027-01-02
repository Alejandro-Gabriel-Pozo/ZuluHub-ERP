import { useEffect, useState } from "react";
import type { ConsejoDelGrupo, ConsultarElConsejo, PedidoDelConsejo } from "./modelo-del-consejo";

/** Cuánto se espera sin cambios antes de consultar: escribiendo «12» no se avisa con el «1» a medio cargar. */
const ESPERA_MS = 600;

const completo = (p: PedidoDelConsejo): boolean =>
  p.habitacionId !== "" &&
  p.entrada !== "" &&
  p.salida > p.entrada &&
  /^[0-9]{1,2}$/.test(p.adultos) &&
  Number(p.adultos) >= 1 &&
  /^[0-9]{1,2}$/.test(p.menores);

/**
 * El consejo de lo que hay escrito. Sin dato (incompleto, todavía no llegó o falló) es `null`: no se afirma nada y «Guardar» sigue igual. Una respuesta vieja no pisa a una nueva.
 */
export function useConsejoDelGrupo(
  pedido: PedidoDelConsejo,
  consultar: ConsultarElConsejo | undefined,
): ConsejoDelGrupo | null {
  const { habitacionId, entrada, salida, adultos, menores } = pedido;
  const clave = [habitacionId, entrada, salida, adultos, menores].join("|");
  const [visto, setVisto] = useState<Readonly<{
    clave: string;
    consejo: ConsejoDelGrupo | null;
  }> | null>(null);
  useEffect(() => {
    const actual = { habitacionId, entrada, salida, adultos, menores };
    if (consultar === undefined || !completo(actual)) return;
    let vigente = true;
    const espera = setTimeout(() => {
      consultar(actual).then(
        (consejo) => {
          if (vigente) setVisto({ clave, consejo });
        },
        () => {
          if (vigente) setVisto({ clave, consejo: null });
        },
      );
    }, ESPERA_MS);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [clave, habitacionId, entrada, salida, adultos, menores, consultar]);
  return visto !== null && visto.clave === clave ? visto.consejo : null;
}
