-- 0219_revertir_conceptos_de_tarifa_y_precio_por_armado: quita los conceptos y el precio por armado; devuelve restricciones y funciones a como las dejaron 0191 y 0213. FRENA (55000) si hay algo cargado con lo
-- nuevo (conceptos, precios o reglas por armado o por persona, o noches pactadas con esas claves): es precio del hotel y su historia, y no se descarta sin decisión del dueño.
-- Se corre en UNA sola transacción, con el dueño de la base:  BEGIN; \i migraciones/reversiones/0219_revertir_conceptos_de_tarifa_y_precio_por_armado.sql  COMMIT;
DO $$
DECLARE
  v_conceptos bigint;
  v_valores bigint;
  v_reglas bigint;
  v_renglones bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.concepto_de_tarifa') IS NULL THEN
    RAISE EXCEPTION '0219 no está aplicada (concepto_de_tarifa no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_conceptos FROM public.concepto_de_tarifa;
  SELECT count(*) INTO v_valores FROM public.valor_de_tarifa WHERE armado_id IS NOT NULL OR clave_de_ocupacion IN ('ADULTO', 'ARMADO');
  SELECT count(*) INTO v_reglas FROM public.regla_de_tarifa WHERE armado_id IS NOT NULL OR clave_de_ocupacion IN ('ADULTO', 'ARMADO');
  SELECT count(*) INTO v_renglones FROM public.renglon_pactado WHERE clave_de_ocupacion IN ('ADULTO', 'ARMADO', 'INCLUIDO', 'MENOR_INCLUIDO');
  IF v_conceptos > 0 OR v_valores > 0 OR v_reglas > 0 OR v_renglones > 0 THEN
    RAISE EXCEPTION 'hay datos (% conceptos, % precios, % reglas, % noches pactadas): no se revierte sin decisión del dueño',
      v_conceptos, v_valores, v_reglas, v_renglones USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER tarifa_nace_con_base ON public.tarifa;
DROP TRIGGER concepto_sin_borrado ON public.concepto_de_tarifa;
DROP TRIGGER concepto_sin_truncate ON public.concepto_de_tarifa;
DROP TABLE public.concepto_de_tarifa;
DROP FUNCTION public.tarifa_verificar_base();
DROP FUNCTION public.concepto_validar_alta();
DROP FUNCTION public.concepto_validar_cambio();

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
  RETURN NEW;
END
$$;

ALTER TABLE public.valor_de_tarifa DROP CONSTRAINT valor_clave_ck;
ALTER TABLE public.valor_de_tarifa ADD CONSTRAINT valor_clave_ck CHECK (COALESCE(
    (clave_de_ocupacion = 'ADULTOS' AND adultos BETWEEN 1 AND 99) OR (clave_de_ocupacion = 'MENOR' AND adultos IS NULL), false
  ));
ALTER TABLE public.valor_de_tarifa DROP CONSTRAINT valor_vigencia_uk;
ALTER TABLE public.valor_de_tarifa ADD CONSTRAINT valor_vigencia_uk UNIQUE NULLS NOT DISTINCT (empresa_id, periodo_id, categoria_id, producto_id, clave_de_ocupacion, adultos, vigente_desde);
ALTER TABLE public.valor_de_tarifa DROP COLUMN armado_id;
ALTER TABLE public.regla_de_tarifa DROP CONSTRAINT regla_ocupacion_ck;
ALTER TABLE public.regla_de_tarifa ADD CONSTRAINT regla_ocupacion_ck CHECK (COALESCE(
    (clave_de_ocupacion IS NULL AND adultos IS NULL)
    OR (clave_de_ocupacion = 'ADULTOS' AND (adultos IS NULL OR adultos BETWEEN 1 AND 99))
    OR (clave_de_ocupacion = 'MENOR' AND adultos IS NULL), false
  ));
ALTER TABLE public.regla_de_tarifa DROP CONSTRAINT regla_tipo_ck;
ALTER TABLE public.regla_de_tarifa ADD CONSTRAINT regla_tipo_ck CHECK (COALESCE(
    (tipo_de_regla IS NULL AND valor IS NULL)
    OR (tipo_de_regla = 'PORCENTAJE' AND valor BETWEEN -100 AND 1000)
    OR (tipo_de_regla = 'SUMA_FIJA' AND valor > -1000000000 AND valor < 1000000000 AND valor <> 0)
    OR (tipo_de_regla = 'REEMPLAZO' AND valor >= 0 AND valor < 1000000000
        AND categoria_id IS NOT NULL AND clave_de_ocupacion IS NOT NULL AND (clave_de_ocupacion = 'MENOR' OR adultos IS NOT NULL)), false
  ));
ALTER TABLE public.regla_de_tarifa DROP CONSTRAINT regla_vigencia_uk;
ALTER TABLE public.regla_de_tarifa ADD CONSTRAINT regla_vigencia_uk UNIQUE NULLS NOT DISTINCT (
    empresa_id, periodo_id, cuando, dia_de_semana, producto_id, categoria_id, clave_de_ocupacion, adultos, vigente_desde
  );
ALTER TABLE public.regla_de_tarifa DROP COLUMN armado_id;
ALTER TABLE public.renglon_pactado DROP CONSTRAINT renglon_clave_ck;
ALTER TABLE public.renglon_pactado ADD CONSTRAINT renglon_clave_ck CHECK (clave_de_ocupacion IS NULL OR clave_de_ocupacion IN ('ADULTOS', 'MENOR'));
ALTER TABLE public.renglon_pactado DROP CONSTRAINT renglon_origen_ck;
ALTER TABLE public.renglon_pactado ADD CONSTRAINT renglon_origen_ck CHECK (COALESCE(
    (origen = 'TARIFA' AND tarifa_id IS NOT NULL AND valor_id IS NOT NULL AND origen_del_precio IN ('BASE', 'DIA_DE_SEMANA', 'FERIADO'))
    OR (origen IN ('MANUAL', 'PACTADO') AND tarifa_id IS NULL AND valor_id IS NULL AND origen_del_precio IS NULL), false
  ));

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0219_conceptos_de_tarifa_y_precio_por_armado.sql';
  END IF;
END
$$;
