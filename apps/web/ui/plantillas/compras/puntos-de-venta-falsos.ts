import type { AccionesDePuntoDeVenta } from "./SelectorDePuntoDeVenta.cliente";

/** Para las pruebas de las pantallas: un proveedor con los puntos de venta 1 a 5 y sin permiso de alta. */
export const PUNTOS_DE_VENTA_FALSOS: AccionesDePuntoDeVenta = {
  cargar: () =>
    Promise.resolve({ ok: true, dato: { puntos: [1, 2, 3, 4, 5], puedeDarDeAlta: false } }),
  darDeAlta: () => Promise.resolve({ ok: true, dato: { yaEstaba: false } }),
};
