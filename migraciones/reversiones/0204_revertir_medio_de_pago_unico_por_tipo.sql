-- 0204_revertir_medio_de_pago_unico_por_tipo: deshace 0204. Quita el índice único por tipo; NO pierde datos (un índice no guarda nada que no esté en la tabla).
-- Quita también SOLO la fila de esta migración del registro `migracion` (si la tabla existe), para que se pueda volver a aplicar; no toca ninguna otra fila.
-- Se corre a mano, revisada, en una sola transacción y con el dueño de la base. Repetible: DROP IF EXISTS y el DELETE no cambian nada la segunda vez.
--
--     BEGIN;
--     \i migraciones/reversiones/0204_revertir_medio_de_pago_unico_por_tipo.sql
--     COMMIT;

DROP INDEX IF EXISTS public.medio_de_pago_tipo_unico_uk;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0204_medio_de_pago_unico_por_tipo.sql';
  END IF;
END
$$;
