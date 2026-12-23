-- 0224_revertir_emision_de_presupuesto: quita la emisión de presupuestos y sus disparadores; la base vuelve a como estaba antes (se podrá pasar a ENVIADO sin PDF).
-- FRENA (55000) si hay alguna emisión: son documentos firmados ya enviados a clientes; no se descartan sin decisión del dueño. Los PDF del almacén no se tocan.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Se revierte antes que 0223. Repetirla ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0224_revertir_emision_de_presupuesto.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion`.
DO $$
DECLARE
  v_emisiones bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.emision_de_presupuesto') IS NULL THEN
    RAISE EXCEPTION '0224 no está aplicada' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.emision_de_presupuesto IN ACCESS EXCLUSIVE MODE;
  SELECT count(*) INTO v_emisiones FROM public.emision_de_presupuesto;
  IF v_emisiones > 0 THEN
    RAISE EXCEPTION 'hay % presupuestos firmados: no se revierte sin decisión del dueño', v_emisiones USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER presupuesto_envio_con_emision ON public.presupuesto;
DROP TABLE public.emision_de_presupuesto;
DROP FUNCTION public.emision_de_presupuesto_validar_alta();
DROP FUNCTION public.emision_de_presupuesto_verificar_envio();
DROP FUNCTION public.presupuesto_exigir_emision();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0224_emision_de_presupuesto.sql';
  END IF;
END
$$;
