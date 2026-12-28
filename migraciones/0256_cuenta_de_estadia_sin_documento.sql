-- 0256_cuenta_de_estadia_sin_documento: la cuenta de una estadía se abre aunque al cliente le falte el documento; las noches se pasan y la pantalla avisa (dueño, 26/12/2026, DEC-RES-116).
--  * Solo cambia QUIÉN puede ser responsable de una cuenta de estadía: un cliente de la misma empresa y ACTIVO, tenga o no documento (también un alta rápida).
--  * Los consumos a la habitación (`ticket_de_habitacion_validar_alta`, 0255) y la cuenta corriente siguen pidiendo documento: acá no se tocan.
--  * No toca ni revalida ninguna fila existente.
--
-- Reversión: `migraciones/reversiones/0256_revertir_cuenta_de_estadia_sin_documento.sql`.

CREATE OR REPLACE FUNCTION folio_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.abierto_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la cuenta la abre la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'folio_persona_del_contexto';
  END IF;
  IF NEW.estado <> 'ABIERTO' THEN
    RAISE EXCEPTION 'una cuenta nace abierta' USING ERRCODE = '23514', CONSTRAINT = 'folio_nace_abierto';
  END IF;
  -- El responsable se toma FOR SHARE: anonimizarlo a la vez espera, y después se ve.
  PERFORM 1 FROM public.parte p
    WHERE p.id = NEW.responsable_parte_id AND p.empresa_id = NEW.empresa_id AND p.estado = 'ACTIVA' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'el responsable de la cuenta es un cliente identificado' USING ERRCODE = '23514', CONSTRAINT = 'folio_responsable_identificado';
  END IF;
  RETURN NEW;
END
$$;
