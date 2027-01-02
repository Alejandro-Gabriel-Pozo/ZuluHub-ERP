-- 0442_precio_de_turno_en_tarifas: la tarifa de TURNOS de una sucursal (pieza 3 de Turnos; DEC-RES-191). Es UNA por sucursal: cada servicio usa su producto del catálogo como concepto y la
-- tarifa solo sirve para temporadas, reglas y feriados; un precio fijo sale del catálogo. No mueve plata.
--
-- CAMBIA restricciones y dos funciones de 0191/0219 por versiones que admiten más: toda fila de noche que hoy es válida lo sigue siendo (consulta de prueba abajo) y no se toca ningún dato.
-- `categoria_id` de `valor_de_tarifa` deja de ser NOT NULL; la obligación pasa a `valor_clave_ck` para las claves de noche.
-- Reversión: `migraciones/reversiones/0442_revertir_precio_de_turno_en_tarifas.sql` (FRENA si hay tarifas de turnos). Sin SECURITY DEFINER; `search_path` fijo; sin tablas nuevas; el único privilegio nuevo es ejecutar `tarifa_es_de_turnos` (la llaman los disparadores).
--
-- Consulta previa (debe dar 0 en las tres columnas):
--   SELECT (SELECT count(*) FROM tarifa WHERE unidad_de_cobro <> 'UNIDAD_NOCHE') AS tarifas_raras,
--          (SELECT count(*) FROM valor_de_tarifa WHERE categoria_id IS NULL OR clave_de_ocupacion NOT IN ('ADULTOS','ADULTO','MENOR','ARMADO')) AS valores_raros,
--          (SELECT count(*) FROM regla_de_tarifa WHERE clave_de_ocupacion NOT IN ('ADULTOS','ADULTO','MENOR','ARMADO')) AS reglas_raras;

DO $$
BEGIN
  IF to_regclass('public.concepto_de_tarifa') IS NULL OR to_regclass('public.tarifa_compartida') IS NULL THEN
    RAISE EXCEPTION '0442 requiere 0219 y 0237 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.tarifa_es_de_turnos(uuid, uuid)') IS NOT NULL THEN
    RAISE EXCEPTION '0442 ya está aplicada' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE tarifa DROP CONSTRAINT tarifa_unidad_ck;
ALTER TABLE tarifa ADD CONSTRAINT tarifa_unidad_ck CHECK (unidad_de_cobro IN ('UNIDAD_NOCHE', 'UNIDAD_TURNO'));
ALTER TABLE concepto_de_tarifa DROP CONSTRAINT concepto_cobro_ck;
ALTER TABLE concepto_de_tarifa ADD CONSTRAINT concepto_cobro_ck CHECK (cobro IN ('POR_ARMADO', 'POR_CANTIDAD_DE_ADULTOS', 'POR_PERSONA_ADULTA', 'POR_MENOR', 'POR_TURNO', 'POR_PERSONA'));
ALTER TABLE valor_de_tarifa DROP CONSTRAINT valor_clave_ck;
ALTER TABLE valor_de_tarifa ADD CONSTRAINT valor_clave_ck CHECK (COALESCE(
  (clave_de_ocupacion = 'ADULTOS' AND adultos BETWEEN 1 AND 99 AND armado_id IS NULL AND categoria_id IS NOT NULL)
  OR (clave_de_ocupacion IN ('ADULTO', 'MENOR') AND adultos IS NULL AND armado_id IS NULL AND categoria_id IS NOT NULL)
  OR (clave_de_ocupacion = 'ARMADO' AND adultos IS NULL AND armado_id IS NOT NULL AND categoria_id IS NOT NULL)
  OR (clave_de_ocupacion IN ('TURNO', 'PERSONA') AND adultos IS NULL AND armado_id IS NULL AND categoria_id IS NULL), false
));
ALTER TABLE regla_de_tarifa DROP CONSTRAINT regla_ocupacion_ck;
ALTER TABLE regla_de_tarifa ADD CONSTRAINT regla_ocupacion_ck CHECK (COALESCE(
  (clave_de_ocupacion IS NULL AND adultos IS NULL AND armado_id IS NULL)
  OR (clave_de_ocupacion = 'ADULTOS' AND (adultos IS NULL OR adultos BETWEEN 1 AND 99) AND armado_id IS NULL)
  OR (clave_de_ocupacion IN ('ADULTO', 'MENOR') AND adultos IS NULL AND armado_id IS NULL)
  OR (clave_de_ocupacion = 'ARMADO' AND adultos IS NULL)
  OR (clave_de_ocupacion IN ('TURNO', 'PERSONA') AND adultos IS NULL AND armado_id IS NULL AND categoria_id IS NULL), false
));
ALTER TABLE regla_de_tarifa DROP CONSTRAINT regla_tipo_ck;
ALTER TABLE regla_de_tarifa ADD CONSTRAINT regla_tipo_ck CHECK (COALESCE(
  (tipo_de_regla IS NULL AND valor IS NULL)
  OR (tipo_de_regla = 'PORCENTAJE' AND valor BETWEEN -100 AND 1000)
  OR (tipo_de_regla = 'SUMA_FIJA' AND valor > -1000000000 AND valor < 1000000000 AND valor <> 0)
  OR (tipo_de_regla = 'REEMPLAZO' AND valor >= 0 AND valor < 1000000000
      AND (categoria_id IS NOT NULL OR clave_de_ocupacion IN ('TURNO', 'PERSONA')) AND clave_de_ocupacion IS NOT NULL
      AND (clave_de_ocupacion <> 'ADULTOS' OR adultos IS NOT NULL) AND (clave_de_ocupacion <> 'ARMADO' OR armado_id IS NOT NULL)), false
));

ALTER TABLE valor_de_tarifa ALTER COLUMN categoria_id DROP NOT NULL;

-- Una sola tarifa de turnos por sucursal (pausada incluida). La de turnos no se comparte entre sucursales: el plan de tarifas compartidas es por tipo de habitación.
CREATE UNIQUE INDEX tarifa_de_turnos_uk ON tarifa (empresa_id, sucursal_id) WHERE unidad_de_cobro = 'UNIDAD_TURNO';
ALTER TABLE tarifa ADD CONSTRAINT tarifa_turnos_sin_compartir_ck CHECK (unidad_de_cobro <> 'UNIDAD_TURNO' OR compartida_id IS NULL);

CREATE FUNCTION tarifa_es_de_turnos(p_tarifa uuid, p_empresa uuid) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT COALESCE((SELECT t.unidad_de_cobro = 'UNIDAD_TURNO' FROM public.tarifa t WHERE t.id = p_tarifa AND t.empresa_id = p_empresa), false)
$$;
REVOKE ALL ON FUNCTION tarifa_es_de_turnos(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tarifa_es_de_turnos(uuid, uuid) TO pedernal_app;

-- Los cobros de turno van solo en la tarifa de turnos, y en ella no va ningún otro.
CREATE FUNCTION concepto_de_la_unidad() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF (NEW.cobro IN ('POR_TURNO', 'POR_PERSONA')) IS DISTINCT FROM public.tarifa_es_de_turnos(NEW.tarifa_id, NEW.empresa_id) THEN
    RAISE EXCEPTION 'esa forma de cobro no corresponde a la unidad de la tarifa' USING ERRCODE = '23514', CONSTRAINT = 'concepto_cobro_de_la_unidad';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER concepto_unidad BEFORE INSERT ON concepto_de_tarifa FOR EACH ROW EXECUTE FUNCTION concepto_de_la_unidad();

CREATE OR REPLACE FUNCTION valor_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.cargado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el valor lo carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'valor_persona_del_contexto';
  END IF;
  IF (NEW.clave_de_ocupacion IN ('TURNO', 'PERSONA')) IS DISTINCT FROM public.tarifa_es_de_turnos(NEW.tarifa_id, NEW.empresa_id) THEN
    RAISE EXCEPTION 'las claves de turno son solo de la tarifa de turnos' USING ERRCODE = '23514', CONSTRAINT = 'valor_clave_de_la_unidad';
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
                                                 WHEN 'ADULTO' THEN 'POR_PERSONA_ADULTA' WHEN 'MENOR' THEN 'POR_MENOR'
                                                 WHEN 'TURNO' THEN 'POR_TURNO' WHEN 'PERSONA' THEN 'POR_PERSONA' END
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
  IF public.tarifa_es_de_turnos(NEW.tarifa_id, NEW.empresa_id) THEN
    IF NEW.categoria_id IS NOT NULL OR NEW.clave_de_ocupacion NOT IN ('TURNO', 'PERSONA') THEN
      RAISE EXCEPTION 'una regla de turnos no lleva tipo de habitación ni ocupación de noche' USING ERRCODE = '23514', CONSTRAINT = 'regla_clave_de_la_unidad';
    END IF;
  ELSIF NEW.clave_de_ocupacion IN ('TURNO', 'PERSONA') THEN
    RAISE EXCEPTION 'las claves de turno son solo de la tarifa de turnos' USING ERRCODE = '23514', CONSTRAINT = 'regla_clave_de_la_unidad';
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
                                                     WHEN 'ADULTO' THEN 'POR_PERSONA_ADULTA' WHEN 'MENOR' THEN 'POR_MENOR'
                                                     WHEN 'TURNO' THEN 'POR_TURNO' WHEN 'PERSONA' THEN 'POR_PERSONA' END)
       FOR SHARE
  ) THEN
    RAISE EXCEPTION 'la tarifa no cobra ese concepto de esa forma' USING ERRCODE = '23514', CONSTRAINT = 'regla_concepto_de_la_tarifa';
  END IF;
  RETURN NEW;
END
$$;
