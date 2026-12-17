-- 0199_revertir_nota_de_credito_aplicada_a_cuenta: deja la base como estaba con 0198. FRENA (55000) si hay filas en `nota_de_credito_aplicada_a_cuenta`: son registros de lo que cada nota de crédito
-- asentó en la cuenta de un cliente, y no se descartan sin decisión del dueño (avisarle antes de correrla). Con datos, revertir es DESTRUCTIVO y no se hace.
-- Se corre a mano, revisado, en UNA sola transacción y con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). El ejecutor de migraciones
-- no la aplica. Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0199_revertir_nota_de_credito_aplicada_a_cuenta.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0199 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.nota_de_credito_aplicada_a_cuenta') IS NULL THEN
    RAISE EXCEPTION '0199 no está aplicada (nota_de_credito_aplicada_a_cuenta no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_filas FROM public.nota_de_credito_aplicada_a_cuenta;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay notas de crédito aplicadas a cuentas de clientes (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER IF EXISTS nota_aplicada_solo_insercion ON public.nota_de_credito_aplicada_a_cuenta;
DROP TRIGGER IF EXISTS nota_aplicada_sin_truncate ON public.nota_de_credito_aplicada_a_cuenta;
DROP TABLE public.nota_de_credito_aplicada_a_cuenta;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0199_nota_de_credito_aplicada_a_cuenta.sql';
  END IF;
END
$$;
