-- 0214_revertir_cuenta_de_la_estadia: quita la cuenta de la estadía (cuenta, vínculo, liquidación y cargos) y el permiso de marcar un renglón como pasado; la base vuelve a como la dejaron los
-- renglones pactados. FRENA (55000) si alguna de las cuatro tablas tiene filas: es lo que el huésped debe y su historia, y no se descarta sin decisión del dueño (avisarle antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS), ANTES que la reversión de los renglones. Repetirla avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0214_revertir_cuenta_de_la_estadia.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_folios bigint := 0;
  v_vinculos bigint := 0;
  v_liquidaciones bigint := 0;
  v_cargos bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.folio') IS NULL THEN
    RAISE EXCEPTION '0214 no está aplicada (folio no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_folios FROM public.folio;
  SELECT count(*) INTO v_vinculos FROM public.vinculo_folio_estadia;
  SELECT count(*) INTO v_liquidaciones FROM public.liquidacion;
  SELECT count(*) INTO v_cargos FROM public.cargo_de_folio;
  IF v_folios > 0 OR v_vinculos > 0 OR v_liquidaciones > 0 OR v_cargos > 0 THEN
    RAISE EXCEPTION 'hay datos (% cuentas, % vínculos, % liquidaciones, % cargos): no se revierte sin decisión del dueño', v_folios, v_vinculos, v_liquidaciones, v_cargos
      USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER renglon_cargado_coherente ON public.renglon_pactado;
REVOKE UPDATE (liquidacion_id) ON public.renglon_pactado FROM pedernal_app;
ALTER TABLE public.renglon_pactado DROP CONSTRAINT renglon_liquidacion_fkey;
DROP TRIGGER cargo_de_folio_sin_borrado ON public.cargo_de_folio;
DROP TRIGGER cargo_de_folio_sin_truncate ON public.cargo_de_folio;
DROP TABLE public.cargo_de_folio;
DROP TRIGGER liquidacion_sin_borrado ON public.liquidacion;
DROP TRIGGER liquidacion_sin_truncate ON public.liquidacion;
DROP TABLE public.liquidacion;
DROP TRIGGER vinculo_folio_sin_borrado ON public.vinculo_folio_estadia;
DROP TRIGGER vinculo_folio_sin_truncate ON public.vinculo_folio_estadia;
DROP TABLE public.vinculo_folio_estadia;
DROP TRIGGER folio_sin_borrado ON public.folio;
DROP TRIGGER folio_sin_truncate ON public.folio;
DROP TABLE public.folio;
DROP FUNCTION public.folio_validar_alta();
DROP FUNCTION public.folio_validar_cambio();
DROP FUNCTION public.liquidacion_validar_alta();
DROP FUNCTION public.cargo_de_folio_validar_alta();
DROP FUNCTION public.cargo_de_folio_validar_cambio();
DROP FUNCTION public.cargo_verificar_renglon();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0214_cuenta_de_la_estadia.sql';
  END IF;
END
$$;
