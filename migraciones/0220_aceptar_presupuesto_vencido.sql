-- 0220_aceptar_presupuesto_vencido: aceptar un presupuesto pasado su último día de validez queda registrado (dueño, 22/12/2026, DEC-VEN-125). Solo agrega: una columna, su restricción y un
-- disparador sobre `presupuesto` (0218); no cambia ninguna fila ni las funciones que ya existen. Las aceptaciones anteriores quedan en `false` (el módulo está cerrado: no hay ninguna).
-- Reversión: `migraciones/reversiones/0220_revertir_aceptar_presupuesto_vencido.sql` (frena si alguna aceptación vencida ya se registró).
--
-- La marca la comprueba la base: es verdadera exactamente cuando el día de la respuesta, en el calendario de Argentina, es posterior a `validez_hasta`. Después no se reescribe. Quién aceptó y
-- cuándo ya están en `respondido_por` y `respondido_en`.
DO $$
BEGIN
  IF to_regclass('public.presupuesto') IS NULL THEN
    RAISE EXCEPTION '0220 necesita 0218 aplicada antes' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE presupuesto ADD COLUMN aceptado_vencido boolean NOT NULL DEFAULT false;
ALTER TABLE presupuesto ADD CONSTRAINT presupuesto_aceptado_vencido_ck
  CHECK (NOT aceptado_vencido OR (estado IN ('ACEPTADO', 'ANULADO') AND respondido_en IS NOT NULL));

CREATE FUNCTION presupuesto_validar_vencido() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.estado = 'ACEPTADO' AND OLD.estado <> 'ACEPTADO' THEN
    IF NEW.aceptado_vencido IS DISTINCT FROM ((NEW.respondido_en AT TIME ZONE 'America/Argentina/Buenos_Aires')::date > NEW.validez_hasta) THEN
      RAISE EXCEPTION 'la aceptación dice si el presupuesto estaba vencido ese día' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_vencido_al_aceptar';
    END IF;
  ELSIF NEW.aceptado_vencido IS DISTINCT FROM OLD.aceptado_vencido THEN
    RAISE EXCEPTION 'la marca de aceptado vencido no se reescribe' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_vencido_inmutable';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER presupuesto_vencido BEFORE UPDATE ON presupuesto FOR EACH ROW EXECUTE FUNCTION presupuesto_validar_vencido();

GRANT UPDATE (aceptado_vencido) ON presupuesto TO pedernal_app;
