-- 0247_revertir: saca el disparador de la noche en cero y su función, y borra la fila del registro. No toca datos.
-- Se corre a mano, revisada, en UNA sola transacción y con el dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0247_revertir_noche_sin_cargo_con_motivo.sql
--     COMMIT;
DO $$
BEGIN
  IF to_regprocedure('public.renglon_noche_sin_cargo_verificar()') IS NULL THEN
    RAISE EXCEPTION '0247 no está aplicada' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER renglon_noche_sin_cargo ON renglon_pactado;
DROP FUNCTION renglon_noche_sin_cargo_verificar();

DELETE FROM public.migracion WHERE nombre = '0247_noche_sin_cargo_con_motivo.sql';
