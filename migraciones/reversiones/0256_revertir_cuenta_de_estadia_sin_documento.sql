-- 0256_revertir_cuenta_de_estadia_sin_documento: deshace 0256 (la cuenta de estadía vuelve a pedir documento al responsable, como en 0255). No toca datos.
-- FRENA (55000) si ya hay cuentas cuyo responsable no tiene documento: se abrieron con la regla nueva y decidir qué pasa con ellas es del dueño.
-- Necesita el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). Correr ANTES que la reversión de 0255, en una transacción. Se puede repetir.
-- Es UN SOLO bloque a propósito: si el freno salta, la función no se cambia, ni siquiera sin transacción.
DO $$
DECLARE
  v_cuentas bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  -- Nadie abre una cuenta ni saca un documento entre el conteo y el cambio.
  LOCK TABLE public.folio, public.parte IN SHARE ROW EXCLUSIVE MODE;
  SELECT count(*) INTO v_cuentas FROM public.folio f
    JOIN public.parte p ON p.id = f.responsable_parte_id AND p.empresa_id = f.empresa_id
   WHERE p.documento_numero IS NULL;
  IF v_cuentas > 0 THEN
    RAISE EXCEPTION 'hay % cuentas de estadía cuyo responsable no tiene documento: no se revierte sin decisión del dueño', v_cuentas USING ERRCODE = '55000';
  END IF;

  CREATE OR REPLACE FUNCTION public.folio_validar_alta() RETURNS trigger LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp AS
  $funcion$
  BEGIN
    IF NEW.abierto_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'la cuenta la abre la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'folio_persona_del_contexto';
    END IF;
    IF NEW.estado <> 'ABIERTO' THEN
      RAISE EXCEPTION 'una cuenta nace abierta' USING ERRCODE = '23514', CONSTRAINT = 'folio_nace_abierto';
    END IF;
    PERFORM 1 FROM public.parte p
      WHERE p.id = NEW.responsable_parte_id AND p.empresa_id = NEW.empresa_id AND p.estado = 'ACTIVA' AND p.documento_numero IS NOT NULL FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'el responsable de la cuenta es un cliente identificado' USING ERRCODE = '23514', CONSTRAINT = 'folio_responsable_identificado';
    END IF;
    RETURN NEW;
  END
  $funcion$;

  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0256_cuenta_de_estadia_sin_documento.sql';
  END IF;
END
$$;
