import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** La espera desde el último cambio antes de anotar lo contado: una constancia por número terminado de escribir, no por tecla. */
const ESPERA_PARA_ANOTAR_EL_CONTEO_MS = 500;
/** Lo máximo que un enlace espera la respuesta antes de navegar igual: sin conexión nadie queda atrapado en la pantalla. */
const ESPERA_MAXIMA_AL_SALIR_MS = 4000;
const MARCA_EN_LA_HISTORIA = "contandoLaCaja";

type PedidoDeSalida = Readonly<{ sesionId: string; contado?: unknown }>;
type Salida = () => Promise<unknown>;

// Una sola escucha para todas las cajas que se estén contando: al salir se atienden todas y recién después se navega.
const salidas = new Set<Readonly<{ salir: Salida; alQuedarse: () => void }>>();
let saliendo = false;

const salirDeTodas = () => Promise.allSettled([...salidas].map((s) => s.salir()));

function enlaceQueSale(e: MouseEvent): HTMLAnchorElement | null {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const enlace = e.target instanceof Element ? e.target.closest("a[href]") : null;
  if (!(enlace instanceof HTMLAnchorElement) || enlace.target === "_blank") return null;
  if (enlace.origin !== location.origin) return null;
  return enlace.pathname === location.pathname && enlace.hash !== "" ? null : enlace;
}

/** El menú navega recargando la página: se frena el clic, se cancela el cierre y después se va al destino. */
function alTocarUnEnlace(e: MouseEvent) {
  const enlace = enlaceQueSale(e);
  if (enlace === null) return;
  e.preventDefault();
  if (saliendo) return;
  saliendo = true;
  const ir = () => {
    saliendo = false;
    location.assign(enlace.href);
  };
  const tope = new Promise((listo) => setTimeout(listo, ESPERA_MAXIMA_AL_SALIR_MS));
  void Promise.race([salirDeTodas(), tope]).then(ir);
}

/** «Atrás» hace lo mismo que «Volver»: saca la marca que se agregó al entrar a contar y la persona queda en la caja. */
function alIrAtras() {
  const quedarse = [...salidas];
  void salirDeTodas().then(() => {
    for (const s of quedarse) s.alQuedarse();
  });
}

function registrar(salida: Readonly<{ salir: Salida; alQuedarse: () => void }>): () => void {
  if (salidas.size === 0) {
    document.addEventListener("click", alTocarUnEnlace, true);
    window.addEventListener("popstate", alIrAtras);
    const estado = (window.history.state ?? {}) as Record<string, unknown>;
    if (estado[MARCA_EN_LA_HISTORIA] !== true) {
      window.history.pushState({ ...estado, [MARCA_EN_LA_HISTORIA]: true }, "");
    }
  }
  salidas.add(salida);
  return () => {
    salidas.delete(salida);
    if (salidas.size > 0) return;
    saliendo = false;
    document.removeEventListener("click", alTocarUnEnlace, true);
    window.removeEventListener("popstate", alIrAtras);
  };
}

/**
 * Que salir de «Contar» sin tocar «Volver» no sirva para ver la diferencia y empezar de nuevo (DEC-CAJ-176):
 *  - mientras se cuenta, lo contado se anota en la auditoría (recargar o cerrar la pestaña no garantizan un último envío);
 *  - salir por un enlace o con «atrás» hace lo mismo que «Volver»: cancelar el cierre con lo contado; sin permiso para cancelarlo, anotarlo.
 * Sin avisos en pantalla: si un envío no sale, el cambio siguiente o la salida lo vuelven a mandar. `terminar` lo llama quien ya cerró o canceló, para que la salida no mande nada.
 */
export function useSalidaDelConteo({
  pedido,
  anotar,
  cancelar,
  puedeCancelar,
}: Readonly<{
  pedido: PedidoDeSalida;
  anotar: (pedido: unknown) => Promise<unknown>;
  cancelar: (pedido: unknown) => Promise<unknown>;
  puedeCancelar: boolean;
}>): Readonly<{ terminar: () => void }> {
  const router = useRouter();
  const actual = useRef({ pedido, anotar, cancelar, puedeCancelar, router });
  const terminado = useRef(false);
  useEffect(() => {
    actual.current = { pedido, anotar, cancelar, puedeCancelar, router };
  });

  const contado = pedido.contado === undefined ? null : JSON.stringify(pedido);
  useEffect(() => {
    if (contado === null) return;
    const anotarYa = () => {
      void actual.current.anotar(actual.current.pedido).catch(() => undefined);
    };
    // Al ocultarse la página (cambiar de pestaña, cerrar, recargar) no se espera: puede no haber otra ocasión. Repetido no suma constancias.
    const alOcultarse = () => {
      if (document.visibilityState === "hidden") anotarYa();
    };
    const pasado = setTimeout(anotarYa, ESPERA_PARA_ANOTAR_EL_CONTEO_MS);
    document.addEventListener("visibilitychange", alOcultarse);
    window.addEventListener("pagehide", anotarYa);
    return () => {
      clearTimeout(pasado);
      document.removeEventListener("visibilitychange", alOcultarse);
      window.removeEventListener("pagehide", anotarYa);
    };
  }, [contado]);

  useEffect(
    () =>
      registrar({
        salir: () => {
          if (terminado.current) return Promise.resolve();
          const ultimo = actual.current;
          if (ultimo.puedeCancelar) return ultimo.cancelar(ultimo.pedido);
          return ultimo.pedido.contado === undefined
            ? Promise.resolve()
            : ultimo.anotar(ultimo.pedido);
        },
        alQuedarse: () => {
          actual.current.router.refresh();
        },
      }),
    [],
  );

  return {
    terminar: () => {
      terminado.current = true;
    },
  };
}
