-- 0151_revertir_parte_anonimizada_rechaza_altas: deshace 0151_parte_anonimizada_rechaza_altas (borra los ocho disparadores y la función `parte_anonimizada_rechaza_alta`).
--
-- NO pierde datos: 0151 no creó ninguna tabla ni columna. Lo único que cambia es que, sin los disparadores, una persona anonimizada vuelve a poder recibir altas nuevas (órdenes de compra, comprobantes,
-- recepciones, devoluciones, ofertas, ficha de compra y tickets), con el riesgo de concurrencia que 0151 cierra: avisar al dueño antes de revertir.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0151_revertir_parte_anonimizada_rechaza_altas.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DROP TRIGGER IF EXISTS _0_parte_anonimizada_orden ON orden_de_compra;
DROP TRIGGER IF EXISTS _0_parte_anonimizada_orden_cambio ON orden_de_compra;
DROP TRIGGER IF EXISTS _0_parte_anonimizada_cp ON comprobante_de_proveedor;
DROP TRIGGER IF EXISTS _0_parte_anonimizada_recepcion ON recepcion;
DROP TRIGGER IF EXISTS _0_parte_anonimizada_devolucion ON devolucion_a_proveedor;
DROP TRIGGER IF EXISTS _0_parte_anonimizada_oferta ON oferta_de_proveedor;
DROP TRIGGER IF EXISTS _0_parte_anonimizada_ficha_de_compra ON ficha_de_compra_del_proveedor;
DROP TRIGGER IF EXISTS _0_parte_anonimizada_ticket ON ticket;
DROP FUNCTION IF EXISTS parte_anonimizada_rechaza_alta();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0151_parte_anonimizada_rechaza_altas.sql';
  END IF;
END
$$;
