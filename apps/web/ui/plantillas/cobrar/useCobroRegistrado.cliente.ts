"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import type { VentaCobrada } from "./modelo-de-cobro";
import { rotuloDeCargado } from "./textos-de-cargar-a-la-habitacion";

/**
 * Lo que la pantalla de cobro recuerda para sobrevivir a una recarga (DEC-VEN-165). Antes de mandar anota QUÉ CUENTA se está cobrando (un id y el vuelto, sin datos de nadie) en `sessionStorage` de la pestaña;
 * al volver a abrirse le pregunta al servidor si ese cobro entró y, si entró, muestra el resultado en vez de ofrecer cobrar de nuevo. Se olvida al salir del resultado. Previene: cobrar dos veces después
 * de recargar (en el mostrador la recarga perdía la cuenta y el siguiente cobro salía con clave nueva). Sin almacenamiento, no hay nada que recuperar y la pantalla se comporta como siempre.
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

/** Lo que la pantalla de cobro usa para anotar y olvidar. */
export type RegistroDelCobro = Readonly<{
  anotar: (cuentaId: string, vuelto: string) => void;
  olvidar: () => void;
}>;

/** Cuándo se pregunta: enseguida y, si todavía no figura (el pedido puede estar llegando), dos veces más. */
const ESPERAS_MS = [0, 2000, 5000] as const;
const PREFIJO = "pedernal:cobro-mandado:";

type Intento = Readonly<{ cuentaId: string; vuelto: string }>;

function leer(llave: string): Intento | null {
  try {
    const dato: unknown = JSON.parse(sessionStorage.getItem(PREFIJO + llave) ?? "null");
    if (typeof dato !== "object" || dato === null) return null;
    const { cuentaId, vuelto } = dato as Record<string, unknown>;
    return typeof cuentaId === "string" && typeof vuelto === "string" ? { cuentaId, vuelto } : null;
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

export function useCobroRegistrado(
  llave: string,
  preguntar: PreguntarPorLaVenta | undefined,
  opciones: Readonly<{ soloLaCuenta?: string | undefined; esperasMs?: readonly number[] }> = {},
) {
  const { soloLaCuenta, esperasMs = ESPERAS_MS } = opciones;
  const [recuperado, setRecuperado] = useState<CobroRecuperado | null>(null);
  const [buscando, setBuscando] = useState(true);
  const ultima = useRef({ preguntar, esperasMs });
  useEffect(() => {
    ultima.current = { preguntar, esperasMs };
  });

  useEffect(() => {
    const intento = leer(llave);
    let vivo = true;
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    const probar = async (vez: number) => {
      const { preguntar: pregunta, esperasMs: esperas } = ultima.current;
      if (intento === null || pregunta === undefined) return;
      let venta: VentaRegistrada | null = null;
      try {
        const r = await pregunta({ cuentaId: intento.cuentaId });
        venta = r.ok ? r.dato : null;
      } catch {
        venta = null;
      }
      if (!vivo) return;
      if (venta !== null) {
        setRecuperado({
          cuentaId: intento.cuentaId,
          venta,
          vuelto: intento.vuelto,
          cargadoA: venta.habitacion === null ? undefined : rotuloDeCargado(venta.habitacion),
        });
        setBuscando(false);
        return;
      }
      // Después de la primera respuesta la pantalla ya se puede usar; se sigue preguntando por si el pedido llega tarde.
      setBuscando(false);
      const siguiente = esperas[vez + 1];
      if (siguiente !== undefined) {
        temporizador = setTimeout(() => void probar(vez + 1), siguiente);
      }
    };
    const aplica =
      intento !== null &&
      (soloLaCuenta === undefined || intento.cuentaId === soloLaCuenta) &&
      ultima.current.preguntar !== undefined;
    temporizador = setTimeout(
      () => {
        if (aplica) void probar(0);
        else setBuscando(false);
      },
      aplica ? (ultima.current.esperasMs[0] ?? 0) : 0,
    );
    return () => {
      vivo = false;
      clearTimeout(temporizador);
    };
  }, [llave, soloLaCuenta]);

  const registro = useMemo<RegistroDelCobro>(
    () => ({
      anotar: (cuentaId, vuelto) => {
        guardar(llave, { cuentaId, vuelto });
      },
      olvidar: () => {
        guardar(llave, null);
      },
    }),
    [llave],
  );
  const descartar = useCallback(() => {
    guardar(llave, null);
    setRecuperado(null);
  }, [llave]);

  return { recuperado, buscando, registro, descartar };
}

/**
 * Salir del resultado (ir a otra pantalla) olvida el cobro anotado; recargar no corre esta limpieza, así que se recupera. La limpieza se difiere una vuelta: React puede desmontar y volver a montar
 * enseguida y eso no es salir.
 */
export function useOlvidarAlSalirDelResultado(
  hayResultado: boolean,
  registro: RegistroDelCobro | undefined,
): void {
  const pendiente = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(pendiente.current);
    if (!hayResultado) return;
    return () => {
      pendiente.current = setTimeout(() => {
        registro?.olvidar();
      }, 0);
    };
  }, [hayResultado, registro]);
}
