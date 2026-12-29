import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { useMarcarSinConfirmar } from "../../patrones/envios-sin-confirmar";
import type { VentaCobrada } from "./modelo-de-cobro";
import { rotuloDeCargado } from "./textos-de-cargar-a-la-habitacion";

/**
 * Lo que la pantalla de cobro recuerda para sobrevivir a una recarga (DEC-VEN-165). Antes de mandar anota QUÉ ENVÍO se hizo (la cuenta, el ejemplar y el vuelto: ids y un importe, sin datos de nadie) en
 * `sessionStorage` de la pestaña; al volver a abrirse le pregunta al servidor si ese cobro entró.
 *  - **Sin respuesta** (no se llegó a ver el resultado): se pregunta siempre. Si no figura, se dice (DEC-VEN-167) y se sigue preguntando por si llega tarde.
 *  - **Resultado ya visto:** vuelve solo si la persona RECARGA esa página; entrando de nuevo por el menú empieza en limpio.
 *  - **Un rechazo del servidor** olvida lo anotado: ese envío no entra.
 *  - **El vuelto** es de ESTE envío: si el cobro que quedó es de otro (otra pestaña), no se muestra ninguno.
 * Previene: cobrar dos veces después de recargar, entregar un vuelto que no es y que reaparezca la venta anterior. Sin almacenamiento, la pantalla se comporta como siempre.
 */
export type VentaRegistrada = VentaCobrada &
  Readonly<{
    aCuenta: boolean;
    habitacion: string | null;
    mesa: Readonly<{ forma: "PARTE" | "ENTERA"; conPlatoCompartido: boolean }> | null;
  }>;

export type PreguntarPorLaVenta = (pedido: unknown) => Promise<Respuesta<VentaRegistrada | null>>;

export type CobroRecuperado = Readonly<{
  cuentaId: string;
  venta: VentaRegistrada;
  vuelto: string;
  cargadoA: string | undefined;
}>;

/** Lo que la pantalla de cobro usa para anotar, marcar como visto y olvidar. */
export type RegistroDelCobro = Readonly<{
  /** El mostrador o la mesa de quien cobra. */
  llave: string;
  anotar: (cuentaId: string, ejemplarId: string, vuelto: string) => void;
  visto: () => void;
  olvidar: () => void;
}>;

/** Cuándo se pregunta: enseguida y, mientras no figure (el pedido puede estar llegando), cada vez más espaciado. */
const ESPERAS_MS = [0, 2000, 3000, 5000, 10000, 20000] as const;
const PREFIJO = "pedernal:cobro-mandado:";

type Intento = Readonly<{ cuentaId: string; ejemplarId: string; vuelto: string; visto: boolean }>;

function leer(llave: string): Intento | null {
  try {
    const dato: unknown = JSON.parse(sessionStorage.getItem(PREFIJO + llave) ?? "null");
    if (typeof dato !== "object" || dato === null) return null;
    const { cuentaId, ejemplarId, vuelto, visto } = dato as Record<string, unknown>;
    return typeof cuentaId === "string" &&
      typeof ejemplarId === "string" &&
      typeof vuelto === "string"
      ? { cuentaId, ejemplarId, vuelto, visto: visto === true }
      : null;
  } catch {
    return null;
  }
}
function guardar(llave: string, intento: Intento | null): void {
  try {
    if (intento === null) sessionStorage.removeItem(PREFIJO + llave);
    else sessionStorage.setItem(PREFIJO + llave, JSON.stringify(intento));
  } catch {
    // Sin almacenamiento no se puede recordar: la recarga se comporta como antes.
  }
}

/** ¿Este documento es una recarga de la página en la que se está? (Entrar por el menú o por un enlace no lo es.) */
function esRecargaDeEstaPagina(): boolean {
  const [navegacion] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  return (
    navegacion?.type === "reload" && new URL(navegacion.name).pathname === window.location.pathname
  );
}

export function useCobroRegistrado(
  llave: string,
  preguntar: PreguntarPorLaVenta | undefined,
  opciones: Readonly<{
    soloLaCuenta?: string | undefined;
    esperasMs?: readonly number[];
    esRecarga?: () => boolean;
  }> = {},
) {
  const { soloLaCuenta, esperasMs = ESPERAS_MS, esRecarga = esRecargaDeEstaPagina } = opciones;
  const [recuperado, setRecuperado] = useState<CobroRecuperado | null>(null);
  const [buscando, setBuscando] = useState(true);
  const [noFigura, setNoFigura] = useState(false);
  const [vuelta, setVuelta] = useState(0);
  const [sinRespuesta, setSinRespuesta] = useState(false);
  // El cobro recordado cuyo resultado no se vio y todavía no se comprobó: para la franja «Sin conexión», está sin confirmar como cualquier envío (DEC-VEN-166).
  const [porVerificar, setPorVerificar] = useState(false);
  useMarcarSinConfirmar(porVerificar && recuperado === null);
  const ultima = useRef({ preguntar, esperasMs, esRecarga });
  useEffect(() => {
    ultima.current = { preguntar, esperasMs, esRecarga };
  });

  useEffect(() => {
    let intento = leer(llave);
    if (intento?.visto === true && !ultima.current.esRecarga()) {
      guardar(llave, null);
      intento = null;
    }
    const aplica =
      intento !== null &&
      (soloLaCuenta === undefined || intento.cuentaId === soloLaCuenta) &&
      ultima.current.preguntar !== undefined;
    let vivo = true;
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    const probar = async (vez: number, pendiente: Intento) => {
      const { preguntar: pregunta, esperasMs: esperas } = ultima.current;
      // Se mandó otra cosa desde esta pestaña: lo de antes ya no se busca.
      if (pregunta === undefined || leer(llave)?.ejemplarId !== pendiente.ejemplarId) return;
      let respuesta: Respuesta<VentaRegistrada | null> | null;
      try {
        respuesta = await pregunta({ cuentaId: pendiente.cuentaId });
      } catch {
        respuesta = null;
      }
      if (!vivo || leer(llave)?.ejemplarId !== pendiente.ejemplarId) return;
      setBuscando(false);
      const venta = respuesta?.ok === true ? respuesta.dato : null;
      if (venta !== null) {
        setNoFigura(false);
        setSinRespuesta(false);
        setRecuperado({
          cuentaId: pendiente.cuentaId,
          venta,
          vuelto: venta.ejemplarId === pendiente.ejemplarId ? pendiente.vuelto : "0.00",
          cargadoA: venta.habitacion === null ? undefined : rotuloDeCargado(venta.habitacion),
        });
        return;
      }
      // «No figura» solo cuando el servidor contestó que no está; si no contestó, no se sabe.
      setSinRespuesta(respuesta?.ok !== true);
      if (respuesta?.ok === true) setNoFigura(!pendiente.visto);
      const siguiente = esperas[vez + 1];
      if (siguiente !== undefined) {
        temporizador = setTimeout(() => void probar(vez + 1, pendiente), siguiente);
      }
    };
    temporizador = setTimeout(
      () => {
        setPorVerificar(aplica && intento?.visto === false);
        if (aplica && intento !== null) void probar(0, intento);
        else setBuscando(false);
      },
      aplica ? (ultima.current.esperasMs[0] ?? 0) : 0,
    );
    return () => {
      vivo = false;
      clearTimeout(temporizador);
    };
  }, [llave, soloLaCuenta, vuelta]);

  const registro = useMemo<RegistroDelCobro>(
    () => ({
      llave,
      anotar: (cuentaId, ejemplarId, vuelto) => {
        setNoFigura(false);
        setSinRespuesta(false);
        setPorVerificar(false);
        guardar(llave, { cuentaId, ejemplarId, vuelto, visto: false });
      },
      visto: () => {
        const intento = leer(llave);
        if (intento !== null) guardar(llave, { ...intento, visto: true });
      },
      olvidar: () => {
        setNoFigura(false);
        setSinRespuesta(false);
        setPorVerificar(false);
        guardar(llave, null);
      },
    }),
    [llave],
  );
  const descartar = useCallback(() => {
    setPorVerificar(false);
    guardar(llave, null);
    setRecuperado(null);
  }, [llave]);
  const reintentar = useCallback(() => {
    setSinRespuesta(false);
    setBuscando(true);
    setVuelta((v) => v + 1);
  }, []);

  return { recuperado, buscando, noFigura, sinRespuesta, registro, descartar, reintentar };
}

/**
 * Con el resultado a la vista, lo anotado queda como VISTO (vuelve solo al recargar); salir del resultado sin recargar lo olvida. La limpieza se difiere una vuelta: React puede desmontar y volver a
 * montar enseguida y eso no es salir.
 */
export function useOlvidarAlSalirDelResultado(
  hayResultado: boolean,
  registro: RegistroDelCobro | undefined,
): void {
  const pendiente = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(pendiente.current);
    if (!hayResultado) return;
    registro?.visto();
    return () => {
      pendiente.current = setTimeout(() => {
        registro?.olvidar();
      }, 0);
    };
  }, [hayResultado, registro]);
}

/** La misma acción; si el servidor la RECHAZA (no es un corte ni un error inesperado), olvida lo anotado: ese envío no entró. */
export function olvidandoElRechazo<R>(
  accion: (pedido: unknown) => Promise<Respuesta<R>>,
  registro: RegistroDelCobro | undefined,
): (pedido: unknown) => Promise<Respuesta<R>> {
  if (registro === undefined) return accion;
  return async (pedido) => {
    const respuesta = await accion(pedido);
    if (!respuesta.ok && respuesta.error.presentacion !== "INESPERADO") registro.olvidar();
    return respuesta;
  };
}
