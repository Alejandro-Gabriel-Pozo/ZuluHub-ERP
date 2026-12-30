import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import type { Respuesta } from "../../../../src/capacidades/experiencia/respuesta";
import type { OperacionEnviada } from "./AvisoDeEnvio";

/**
 * Lo que se mandó desde ESTA página y todavía no está confirmado (dueño, 28/12/2026; DEC-VEN-171): con esto se puede salir de la hoja («Volver») y volver a ella («Sin confirmar») sin perder la clave de
 * idempotencia ni el pedido. Vive SOLO en memoria: nada en disco ni en el servidor, otra pestaña o equipo no lo ve. Ir de la mesa a su cobro lo conserva; el MENÚ vuelve a cargar la página y lo pierde,
 * igual que recargar: ahí rige DEC-VEN-165 (se pregunta). El servidor sigue siendo la única verdad: reenviar usa la misma clave y el mismo pedido. Se borra al cambiar de persona o de empresa.
 */
export type Pendiente = Readonly<{
  /** La cuenta que se vende o se cobra, o `anulacion:<ticket>`. */
  id: string;
  /** El mostrador o la mesa de quien lo mandó (la llave de DEC-VEN-165). */
  llave: string;
  /** De qué operación son los textos del aviso; la anulación de un ticket tiene los suyos en su cuadro. */
  operacion: OperacionEnviada;
  clave: string;
  pedido: Readonly<Record<string, unknown>>;
  mandar: (pedido: unknown) => Promise<Respuesta<unknown>>;
  /** El botón de la hoja que lo mandó y el total a la vista. */
  rotulo: string;
  total: string;
}>;

export type Resolucion = "HECHO" | "RECHAZADO";
type Oyente = (pendiente: Pendiente, resolucion: Resolucion, aLaVista: boolean) => void;

const pendientes = new Map<string, Pendiente>();
/** Cuántas hojas lo tienen a la vista ahora. */
const vistas = new Map<string, number>();
const oyentes = new Set<() => void>();
const alResolver = new Set<Oyente>();
let duenio: string | null = null;
let version = 0;

const avisar = () => {
  version += 1;
  for (const oyente of oyentes) oyente();
};
const suscribir = (oyente: () => void) => {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
};

export function anotarPendiente(pendiente: Pendiente): void {
  pendientes.set(pendiente.id, pendiente);
  avisar();
}

export function resolverPendiente(id: string, resolucion: Resolucion): void {
  const pendiente = pendientes.get(id);
  if (pendiente === undefined) return;
  pendientes.delete(id);
  avisar();
  for (const oyente of alResolver) oyente(pendiente, resolucion, (vistas.get(id) ?? 0) > 0);
}

export const leerPendiente = (id: string): Pendiente | undefined => pendientes.get(id);

/** El de este mostrador o mesa, esté o no a la vista. */
export const pendienteDeLaLlave = (llave: string, cuentaId?: string): Pendiente | undefined =>
  [...pendientes.values()].find(
    (p) => p.llave === llave && (cuentaId === undefined || p.id === cuentaId),
  );

/** De otra persona o empresa no se ve nada. */
export function declararDuenio(quien: string): void {
  if (duenio === quien) return;
  duenio = quien;
  pendientes.clear();
  avisar();
}

const mirar = (id: string | null, cuanto: 1 | -1) => {
  if (id === null) return;
  vistas.set(id, (vistas.get(id) ?? 0) + cuanto);
  avisar();
};

/**
 * Mientras la hoja que lo manda está montada, no está «suelto». Devuelve cómo decirle el id cuando recién se sabe (al mandar): es inmediato, para que no parpadee como suelto.
 */
export function useALaVista(idInicial: string | null): (id: string) => void {
  const actual = useRef(idInicial);
  useEffect(() => {
    mirar(actual.current, 1);
    return () => {
      mirar(actual.current, -1);
    };
  }, []);
  return useCallback((id: string) => {
    if (actual.current === id) return;
    mirar(actual.current, -1);
    actual.current = id;
    mirar(id, 1);
  }, []);
}

const useVersion = () =>
  useSyncExternalStore(
    suscribir,
    () => version,
    () => 0,
  );

/** ¿Hay algo sin confirmar con este id? */
export function useSinConfirmar(id: string | null): boolean {
  useVersion();
  return id !== null && pendientes.has(id);
}

/** ¿Queda algo mandado sin confirmar, con su hoja a la vista o no? Lo mira la franja «Sin conexión» (DEC-VEN-166). */
export function useHayPendientes(): boolean {
  useVersion();
  return pendientes.size > 0;
}

/** Para una lista de cuentas: cuáles tienen algo sin confirmar. */
export function useCuentasSinConfirmar(): Readonly<{ has: (id: string) => boolean }> {
  useVersion();
  return { has: (id) => pendientes.has(id) };
}

/** El de este mostrador o mesa que ninguna hoja está mostrando. */
export function usePendienteSuelto(llave: string, cuentaId?: string): Pendiente | undefined {
  useVersion();
  return [...pendientes.values()].find(
    (p) =>
      p.llave === llave &&
      (cuentaId === undefined || p.id === cuentaId) &&
      (vistas.get(p.id) ?? 0) === 0,
  );
}

export function useAlResolver(oyente: Oyente): void {
  useEffect(() => {
    alResolver.add(oyente);
    return () => {
      alResolver.delete(oyente);
    };
  }, [oyente]);
}
