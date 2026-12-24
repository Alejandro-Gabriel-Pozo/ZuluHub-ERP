-- 0249_revertir_cuenta_cerrada_sin_consumo: deshace 0249_cuenta_cerrada_sin_consumo (quita la tabla y sus dos funciones). ATENCIÓN: PIERDE el registro de las cuentas cerradas sin consumo (las cuentas quedan anuladas y la auditoría conserva quién, cuándo y por qué).
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0249_revertir_cuenta_cerrada_sin_consumo.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DROP TABLE IF EXISTS cuenta_cerrada_sin_consumo;
DROP FUNCTION IF EXISTS cuenta_cerrada_sin_consumo_al_insertar();
DROP FUNCTION IF EXISTS cuenta_cerrada_sin_consumo_quedo_anulada();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0249_cuenta_cerrada_sin_consumo.sql';
  END IF;
END
$$;
