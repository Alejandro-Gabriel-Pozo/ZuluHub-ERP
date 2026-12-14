-- 0183_revertir_tarifas: quita las tarifas (tarifa, períodos, valores, reglas) y los feriados; la base vuelve a como estaba con 0182. FRENA (55000) si alguna de las cinco tablas tiene filas:
-- son la lista de precios del hotel y su historia, y no se descartan sin decisión del dueño (avisarle antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas y la reversión pasaría con datos). Repetirla con la migración ya
-- revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0183_revertir_tarifas.sql
--     COMMIT;
--
-- No usa CASCADE. No quita la extensión `btree_gist` (la usa 0172). Borra solo la fila de 0183 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_tarifas bigint := 0;
  v_periodos bigint := 0;
  v_valores bigint := 0;
  v_reglas bigint := 0;
  v_feriados bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.tarifa') IS NULL THEN
    RAISE EXCEPTION '0183 no está aplicada (tarifa no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_tarifas FROM public.tarifa;
  SELECT count(*) INTO v_periodos FROM public.periodo_de_tarifa;
  SELECT count(*) INTO v_valores FROM public.valor_de_tarifa;
  SELECT count(*) INTO v_reglas FROM public.regla_de_tarifa;
  SELECT count(*) INTO v_feriados FROM public.feriado;
  IF v_tarifas > 0 OR v_periodos > 0 OR v_valores > 0 OR v_reglas > 0 OR v_feriados > 0 THEN
    RAISE EXCEPTION 'hay datos (% tarifas, % períodos, % valores, % reglas, % feriados): no se revierte sin decisión del dueño',
      v_tarifas, v_periodos, v_valores, v_reglas, v_feriados
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- De la hoja a la raíz (valores y reglas apuntan al período, el período a la tarifa); antes, los disparadores que frenan DELETE y TRUNCATE aun al dueño. Después, sus funciones.
DROP TRIGGER IF EXISTS valor_solo_insercion ON public.valor_de_tarifa;
DROP TRIGGER IF EXISTS valor_sin_truncate ON public.valor_de_tarifa;
DROP TABLE public.valor_de_tarifa;
DROP TRIGGER IF EXISTS regla_solo_insercion ON public.regla_de_tarifa;
DROP TRIGGER IF EXISTS regla_sin_truncate ON public.regla_de_tarifa;
DROP TABLE public.regla_de_tarifa;
DROP TRIGGER IF EXISTS periodo_sin_borrado ON public.periodo_de_tarifa;
DROP TRIGGER IF EXISTS periodo_sin_truncate ON public.periodo_de_tarifa;
DROP TABLE public.periodo_de_tarifa;
DROP TRIGGER IF EXISTS tarifa_sin_borrado ON public.tarifa;
DROP TRIGGER IF EXISTS tarifa_sin_truncate ON public.tarifa;
DROP TABLE public.tarifa;
DROP TRIGGER IF EXISTS feriado_sin_borrado ON public.feriado;
DROP TRIGGER IF EXISTS feriado_sin_truncate ON public.feriado;
DROP TABLE public.feriado;
DROP FUNCTION IF EXISTS public.tarifa_validar_alta();
DROP FUNCTION IF EXISTS public.tarifa_validar_cambio();
DROP FUNCTION IF EXISTS public.periodo_validar_alta();
DROP FUNCTION IF EXISTS public.periodo_validar_cambio();
DROP FUNCTION IF EXISTS public.valor_validar_alta();
DROP FUNCTION IF EXISTS public.regla_validar_alta();
DROP FUNCTION IF EXISTS public.feriado_validar_alta();
DROP FUNCTION IF EXISTS public.feriado_validar_cambio();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0183_tarifas.sql';
  END IF;
END
$$;
