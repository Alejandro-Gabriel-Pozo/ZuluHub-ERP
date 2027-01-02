-- Reversión de 0442. FRENA (55000) si hay tarifas de turnos: sus conceptos, valores y reglas quedarían inválidos y nada se borra.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.tarifa WHERE unidad_de_cobro = 'UNIDAD_TURNO')
     OR EXISTS (SELECT 1 FROM public.valor_de_tarifa WHERE categoria_id IS NULL) THEN
    RAISE EXCEPTION '0442 no se revierte con tarifas de turnos cargadas' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER concepto_unidad ON concepto_de_tarifa;
DROP FUNCTION concepto_de_la_unidad();
CREATE OR REPLACE FUNCTION valor_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.cargado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el valor lo carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'valor_persona_del_contexto';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.periodo_de_tarifa p
     WHERE p.id = NEW.periodo_id AND p.empresa_id = NEW.empresa_id AND p.vigente
       FOR SHARE
  ) THEN
    RAISE EXCEPTION 'no se cargan valores en un período dado de baja'
      USING ERRCODE = '23514', CONSTRAINT = 'valor_periodo_vigente';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.producto pr
     WHERE pr.id = NEW.producto_id AND pr.empresa_id = NEW.empresa_id AND pr.clase_de_uso = 'VENDIBLE' AND pr.se_vende
  ) THEN
    RAISE EXCEPTION 'el concepto de una tarifa es un producto vendible del catálogo'
      USING ERRCODE = '23514', CONSTRAINT = 'valor_producto_vendible';
  END IF;
  IF NEW.importe IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.concepto_de_tarifa c
     WHERE c.tarifa_id = NEW.tarifa_id AND c.empresa_id = NEW.empresa_id AND c.producto_id = NEW.producto_id AND c.vigente AND NOT c.incluido
       AND c.cobro = CASE NEW.clave_de_ocupacion WHEN 'ARMADO' THEN 'POR_ARMADO' WHEN 'ADULTOS' THEN 'POR_CANTIDAD_DE_ADULTOS'
                                                 WHEN 'ADULTO' THEN 'POR_PERSONA_ADULTA' WHEN 'MENOR' THEN 'POR_MENOR' END
       FOR SHARE
  ) THEN
    RAISE EXCEPTION 'la tarifa no cobra ese concepto de esa forma' USING ERRCODE = '23514', CONSTRAINT = 'valor_concepto_de_la_tarifa';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION regla_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.cargada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la regla la carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'regla_persona_del_contexto';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.periodo_de_tarifa p
     WHERE p.id = NEW.periodo_id AND p.empresa_id = NEW.empresa_id AND p.vigente
       FOR SHARE
  ) THEN
    RAISE EXCEPTION 'no se cargan reglas en un período dado de baja'
      USING ERRCODE = '23514', CONSTRAINT = 'regla_periodo_vigente';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.producto pr
     WHERE pr.id = NEW.producto_id AND pr.empresa_id = NEW.empresa_id AND pr.clase_de_uso = 'VENDIBLE' AND pr.se_vende
  ) THEN
    RAISE EXCEPTION 'el concepto de una regla es un producto vendible del catálogo'
      USING ERRCODE = '23514', CONSTRAINT = 'regla_producto_vendible';
  END IF;
  IF NEW.tipo_de_regla IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.concepto_de_tarifa c
     WHERE c.tarifa_id = NEW.tarifa_id AND c.empresa_id = NEW.empresa_id AND c.producto_id = NEW.producto_id AND c.vigente AND NOT c.incluido
       AND (NEW.clave_de_ocupacion IS NULL
            OR c.cobro = CASE NEW.clave_de_ocupacion WHEN 'ARMADO' THEN 'POR_ARMADO' WHEN 'ADULTOS' THEN 'POR_CANTIDAD_DE_ADULTOS'
                                                     WHEN 'ADULTO' THEN 'POR_PERSONA_ADULTA' WHEN 'MENOR' THEN 'POR_MENOR' END)
       FOR SHARE
  ) THEN
    RAISE EXCEPTION 'la tarifa no cobra ese concepto de esa forma' USING ERRCODE = '23514', CONSTRAINT = 'regla_concepto_de_la_tarifa';
  END IF;
  RETURN NEW;
END
$$;
DROP FUNCTION tarifa_es_de_turnos(uuid, uuid);
ALTER TABLE tarifa DROP CONSTRAINT tarifa_turnos_sin_compartir_ck;
DROP INDEX tarifa_de_turnos_uk;
ALTER TABLE valor_de_tarifa ALTER COLUMN categoria_id SET NOT NULL;
ALTER TABLE tarifa DROP CONSTRAINT tarifa_unidad_ck;
ALTER TABLE tarifa ADD CONSTRAINT tarifa_unidad_ck CHECK (unidad_de_cobro IN ('UNIDAD_NOCHE'));
ALTER TABLE concepto_de_tarifa DROP CONSTRAINT concepto_cobro_ck;
ALTER TABLE concepto_de_tarifa ADD CONSTRAINT concepto_cobro_ck CHECK (cobro IN ('POR_ARMADO', 'POR_CANTIDAD_DE_ADULTOS', 'POR_PERSONA_ADULTA', 'POR_MENOR'));
ALTER TABLE valor_de_tarifa DROP CONSTRAINT valor_clave_ck;
ALTER TABLE valor_de_tarifa ADD CONSTRAINT valor_clave_ck CHECK (COALESCE(
  (clave_de_ocupacion = 'ADULTOS' AND adultos BETWEEN 1 AND 99 AND armado_id IS NULL)
  OR (clave_de_ocupacion IN ('ADULTO', 'MENOR') AND adultos IS NULL AND armado_id IS NULL)
  OR (clave_de_ocupacion = 'ARMADO' AND adultos IS NULL AND armado_id IS NOT NULL), false
));
ALTER TABLE regla_de_tarifa DROP CONSTRAINT regla_ocupacion_ck;
ALTER TABLE regla_de_tarifa ADD CONSTRAINT regla_ocupacion_ck CHECK (COALESCE(
  (clave_de_ocupacion IS NULL AND adultos IS NULL AND armado_id IS NULL)
  OR (clave_de_ocupacion = 'ADULTOS' AND (adultos IS NULL OR adultos BETWEEN 1 AND 99) AND armado_id IS NULL)
  OR (clave_de_ocupacion IN ('ADULTO', 'MENOR') AND adultos IS NULL AND armado_id IS NULL)
  OR (clave_de_ocupacion = 'ARMADO' AND adultos IS NULL), false
));
ALTER TABLE regla_de_tarifa DROP CONSTRAINT regla_tipo_ck;
ALTER TABLE regla_de_tarifa ADD CONSTRAINT regla_tipo_ck CHECK (COALESCE(
  (tipo_de_regla IS NULL AND valor IS NULL)
  OR (tipo_de_regla = 'PORCENTAJE' AND valor BETWEEN -100 AND 1000)
  OR (tipo_de_regla = 'SUMA_FIJA' AND valor > -1000000000 AND valor < 1000000000 AND valor <> 0)
  OR (tipo_de_regla = 'REEMPLAZO' AND valor >= 0 AND valor < 1000000000
      AND categoria_id IS NOT NULL AND clave_de_ocupacion IS NOT NULL
      AND (clave_de_ocupacion <> 'ADULTOS' OR adultos IS NOT NULL) AND (clave_de_ocupacion <> 'ARMADO' OR armado_id IS NOT NULL)), false
));
