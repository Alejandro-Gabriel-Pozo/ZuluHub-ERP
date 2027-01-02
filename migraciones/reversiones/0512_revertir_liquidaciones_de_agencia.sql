-- 0512_revertir_liquidaciones_de_agencia: quita las tablas de 0512_liquidaciones_de_agencia. FRENA (55000) si tienen filas: no se descartan sin decisión del dueño. Una sola transacción, con un rol que evada RLS. Sin CASCADE.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.renglon_de_liquidacion_de_agencia') IS NULL THEN
    RAISE EXCEPTION '0512_liquidaciones_de_agencia no está aplicada (renglon_de_liquidacion_de_agencia no existe)' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.renglon_de_liquidacion_de_agencia IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.renglon_de_liquidacion_de_agencia) THEN
    RAISE EXCEPTION 'hay filas en renglon_de_liquidacion_de_agencia: 0512_liquidaciones_de_agencia no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.liquidacion_de_agencia') IS NULL THEN
    RAISE EXCEPTION '0512_liquidaciones_de_agencia no está aplicada (liquidacion_de_agencia no existe)' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.liquidacion_de_agencia IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.liquidacion_de_agencia) THEN
    RAISE EXCEPTION 'hay filas en liquidacion_de_agencia: 0512_liquidaciones_de_agencia no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER agencia_en_reserva_sin_liquidar ON public.agencia_en_reserva;
DROP TABLE public.renglon_de_liquidacion_de_agencia;
DROP TABLE public.liquidacion_de_agencia;
DROP FUNCTION public.liquidacion_de_agencia_validar();
DROP FUNCTION public.renglon_liq_agencia_validar();
DROP FUNCTION public.liquidacion_de_agencia_cuadra();
DROP FUNCTION public.agencia_en_reserva_sin_liquidar();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0512_liquidaciones_de_agencia.sql';
  END IF;
END
$$;
