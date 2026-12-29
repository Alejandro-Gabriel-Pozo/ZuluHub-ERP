import { useEffect, useSyncExternalStore } from "react";

/**
 * Cuántas cosas mandadas desde esta pantalla siguen sin confirmar (DEC-VEN-166). La franja «Sin conexión» no puede decir «no se envió nada» mientras hay una: el pedido pudo haber llegado.
 */
let cuantas = 0;
const oyentes = new Set<() => void>();
const avisar = () => {
  for (const oyente of oyentes) oyente();
};
const suscribir = (oyente: () => void) => {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
};

export function useMarcarSinConfirmar(activo: boolean): void {
  useEffect(() => {
    if (!activo) return;
    cuantas += 1;
    avisar();
    return () => {
      cuantas -= 1;
      avisar();
    };
  }, [activo]);
}

export function useHaySinConfirmar(): boolean {
  return useSyncExternalStore(
    suscribir,
    () => cuantas > 0,
    () => false,
  );
}
