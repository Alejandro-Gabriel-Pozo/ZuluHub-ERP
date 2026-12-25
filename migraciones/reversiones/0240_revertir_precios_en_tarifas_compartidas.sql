-- 0240_revertir_precios_en_tarifas_compartidas: la base vuelve a como estaba tras 0239 (en una vinculada, conceptos, precios y reglas no se editan). No toca datos.
--     \i migraciones/reversiones/0240_revertir_precios_en_tarifas_compartidas.sql
-- No usa CASCADE. Borra solo la fila de 0240 del registro `migracion` para poder volver a aplicarla.

DO $$
BEGIN
  IF to_regprocedure('public.tarifa_compartida_precio_parejo()') IS NULL THEN
    RAISE EXCEPTION '0240 no está aplicada (tarifa_compartida_precio_parejo no existe)' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER regla_compartida_pareja ON public.regla_de_tarifa;
DROP TRIGGER valor_compartido_parejo ON public.valor_de_tarifa;
DROP TRIGGER concepto_compartido_parejo ON public.concepto_de_tarifa;
DROP FUNCTION public.tarifa_compartida_precio_parejo();

CREATE OR REPLACE FUNCTION tarifa_vinculada_sin_partes_nuevas() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_compartida uuid;
BEGIN
  SELECT t.compartida_id INTO v_compartida FROM public.tarifa t WHERE t.id = NEW.tarifa_id AND t.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_compartida IS NOT NULL AND TG_TABLE_NAME <> 'periodo_de_tarifa' THEN
    RAISE EXCEPTION 'una tarifa vinculada no se edita'
      USING ERRCODE = '23514', CONSTRAINT = 'tarifa_vinculada_sin_edicion';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION tarifa_compartida_pareja() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_tarifa     uuid;
  v_compartida uuid;
  v_distintas  bigint;
BEGIN
  IF TG_TABLE_NAME = 'tarifa' THEN
    v_tarifa := NEW.id;
  ELSE
    v_tarifa := NEW.tarifa_id;
  END IF;
  SELECT t.compartida_id INTO v_compartida FROM public.tarifa t WHERE t.empresa_id = NEW.empresa_id AND t.id = v_tarifa;
  IF v_compartida IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT count(DISTINCT ROW(t.nombre, t.redondeo, t.estado, ARRAY(
           SELECT p.noches FROM public.periodo_de_tarifa p
            WHERE p.empresa_id = t.empresa_id AND p.tarifa_id = t.id AND p.vigente
            ORDER BY p.noches))::text)
    INTO v_distintas
    FROM public.tarifa t
   WHERE t.empresa_id = NEW.empresa_id AND t.compartida_id = v_compartida;
  IF v_distintas > 1 THEN
    RAISE EXCEPTION 'las tarifas vinculadas quedarían distintas'
      USING ERRCODE = '23514', CONSTRAINT = 'tarifa_compartida_dispareja';
  END IF;
  RETURN NULL;
END
$$;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0240_precios_en_tarifas_compartidas.sql';
  END IF;
END
$$;
