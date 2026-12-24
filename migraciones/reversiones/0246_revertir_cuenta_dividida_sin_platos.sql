-- 0246_revertir_cuenta_dividida_sin_platos: deshace 0246_cuenta_dividida_sin_platos (quita el disparador y la función). No pierde ningún dato: solo deja de impedir que una cuenta dividida quede sin platos.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0246_revertir_cuenta_dividida_sin_platos.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DROP TRIGGER IF EXISTS cuenta_hija_sin_platos ON linea_cuenta;
DROP FUNCTION IF EXISTS cuenta_hija_sin_platos();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0246_cuenta_dividida_sin_platos.sql';
  END IF;
END
$$;
