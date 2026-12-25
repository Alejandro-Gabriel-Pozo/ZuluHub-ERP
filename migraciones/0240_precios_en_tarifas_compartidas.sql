-- 0240_precios_en_tarifas_compartidas: una tarifa vinculada también se edita en sus conceptos, precios y reglas, SI el cambio llega a las vinculadas (plan B' de Tarifas, tramo B3b).
-- Es ADITIVA: ningún dato cambia; reemplaza dos funciones de 0239 y suma una función y tres disparadores DIFERIDOS.
--
--  * Su reversión es un script aparte: `migraciones/reversiones/0240_revertir_precios_en_tarifas_compartidas.sql`.
--  * Ninguna función SECURITY DEFINER; toda función fija `search_path` y califica sus tablas con `public.`.
--  * Q1. Al CONFIRMAR, las vinculadas tienen los mismos conceptos vigentes (se suma a P1 de 0239).
--  * Q2. Al CONFIRMAR, por cada precio o regla escrito en una vinculada, ninguna otra que tenga historia de esa combinación (mismas noches, mismo tipo de la empresa, producto y ocupación) rige
--        distinto. Una que nunca la tuvo (asignó el tipo después de vincular) queda sin ese precio: no cotiza, no cotiza mal.
--  * Q3. En una vinculada no se carga precio ni regla para un tipo de habitación sin tipo de la empresa.

DO $$
BEGIN
  IF to_regprocedure('public.tarifa_compartida_pareja()') IS NULL THEN
    RAISE EXCEPTION 'los precios en tarifas compartidas requieren 0239 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.tarifa_compartida_precio_parejo()') IS NOT NULL THEN
    RAISE EXCEPTION 'los precios en tarifas compartidas nacen en 0240: la función ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

-- Ya nada se rechaza por estar vinculada (lo cuidan los diferidos), salvo un precio de un tipo sin asignar. La tarifa se sigue tomando FOR SHARE: cargar y vincular se serializan.
CREATE OR REPLACE FUNCTION tarifa_vinculada_sin_partes_nuevas() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_compartida uuid;
BEGIN
  SELECT t.compartida_id INTO v_compartida FROM public.tarifa t WHERE t.id = NEW.tarifa_id AND t.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_compartida IS NOT NULL AND TG_TABLE_NAME IN ('valor_de_tarifa', 'regla_de_tarifa') THEN
    IF NEW.categoria_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.categoria_de_recurso c WHERE c.empresa_id = NEW.empresa_id AND c.id = NEW.categoria_id AND c.tipo_de_empresa_id IS NULL
    ) THEN
      RAISE EXCEPTION 'una tarifa vinculada solo lleva precios de tipos de la empresa'
        USING ERRCODE = '23514', CONSTRAINT = 'tarifa_vinculada_tipo_sin_asignar';
    END IF;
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
            ORDER BY p.noches), ARRAY(
           SELECT ROW(c.producto_id, c.rol, c.cobro, c.incluido)::text FROM public.concepto_de_tarifa c
            WHERE c.empresa_id = t.empresa_id AND c.tarifa_id = t.id AND c.vigente
            ORDER BY 1))::text)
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

CREATE FUNCTION tarifa_compartida_precio_parejo() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_compartida uuid;
  v_noches     daterange;
  v_tipo       uuid;
  v_distintas  bigint;
BEGIN
  SELECT t.compartida_id INTO v_compartida FROM public.tarifa t WHERE t.empresa_id = NEW.empresa_id AND t.id = NEW.tarifa_id;
  IF v_compartida IS NULL THEN
    RETURN NULL;
  END IF;
  -- Una temporada dada de baja ya no cotiza: no hay nada que emparejar.
  SELECT p.noches INTO v_noches FROM public.periodo_de_tarifa p WHERE p.empresa_id = NEW.empresa_id AND p.id = NEW.periodo_id AND p.vigente;
  IF v_noches IS NULL THEN
    RETURN NULL;
  END IF;
  IF NEW.categoria_id IS NOT NULL THEN
    SELECT c.tipo_de_empresa_id INTO v_tipo FROM public.categoria_de_recurso c WHERE c.empresa_id = NEW.empresa_id AND c.id = NEW.categoria_id;
    IF v_tipo IS NULL THEN
      RAISE EXCEPTION 'una tarifa vinculada solo lleva precios de tipos de la empresa'
        USING ERRCODE = '23514', CONSTRAINT = 'tarifa_vinculada_tipo_sin_asignar';
    END IF;
  END IF;

  -- Por cada vinculada se busca lo suyo con una subconsulta correlacionada: fija el orden (sucursal, temporada, tipo y recién el precio, por índice) y el costo no depende de las estadísticas
  -- del momento; una carga de miles de filas en tablas recién llenadas no puede terminar recorriendo todos los precios por cada una. La que no tiene historia da NULL y no cuenta.
  IF TG_TABLE_NAME = 'valor_de_tarifa' THEN
    SELECT count(DISTINCT u.rige) INTO v_distintas FROM (
      SELECT (SELECT ROW(v.importe)::text FROM public.valor_de_tarifa v
               WHERE v.empresa_id = t.empresa_id AND v.periodo_id = p.id AND v.categoria_id = c.id
                 AND v.producto_id = NEW.producto_id AND v.clave_de_ocupacion = NEW.clave_de_ocupacion
                 AND v.adultos IS NOT DISTINCT FROM NEW.adultos AND v.armado_id IS NOT DISTINCT FROM NEW.armado_id
               ORDER BY v.vigente_desde DESC LIMIT 1) AS rige
        FROM public.tarifa t
        JOIN public.periodo_de_tarifa p ON p.empresa_id = t.empresa_id AND p.tarifa_id = t.id AND p.vigente AND p.noches = v_noches
        JOIN public.categoria_de_recurso c ON c.empresa_id = t.empresa_id AND c.sucursal_id = t.sucursal_id AND c.tipo_de_empresa_id = v_tipo
       WHERE t.empresa_id = NEW.empresa_id AND t.compartida_id = v_compartida) u;
  ELSE
    SELECT count(DISTINCT u.rige) INTO v_distintas FROM (
      SELECT (SELECT ROW(r.tipo_de_regla, r.valor)::text FROM public.regla_de_tarifa r
               WHERE r.empresa_id = t.empresa_id AND r.periodo_id = p.id AND r.cuando = NEW.cuando AND r.producto_id = NEW.producto_id
                 AND r.categoria_id IS NOT DISTINCT FROM c.id
                 AND r.dia_de_semana IS NOT DISTINCT FROM NEW.dia_de_semana AND r.clave_de_ocupacion IS NOT DISTINCT FROM NEW.clave_de_ocupacion
                 AND r.adultos IS NOT DISTINCT FROM NEW.adultos AND r.armado_id IS NOT DISTINCT FROM NEW.armado_id
               ORDER BY r.vigente_desde DESC LIMIT 1) AS rige
        FROM public.tarifa t
        JOIN public.periodo_de_tarifa p ON p.empresa_id = t.empresa_id AND p.tarifa_id = t.id AND p.vigente AND p.noches = v_noches
        LEFT JOIN public.categoria_de_recurso c ON c.empresa_id = t.empresa_id AND c.sucursal_id = t.sucursal_id AND c.tipo_de_empresa_id = v_tipo
       WHERE t.empresa_id = NEW.empresa_id AND t.compartida_id = v_compartida
         -- Una regla de un tipo solo se compara con las sucursales que tienen ese tipo; una de cualquier tipo, con todas.
         AND (NEW.categoria_id IS NULL OR c.id IS NOT NULL)) u;
  END IF;
  IF v_distintas > 1 THEN
    RAISE EXCEPTION 'las tarifas vinculadas quedarían con precios distintos'
      USING ERRCODE = '23514', CONSTRAINT = 'tarifa_compartida_dispareja';
  END IF;
  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER concepto_compartido_parejo AFTER INSERT OR UPDATE ON concepto_de_tarifa
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION tarifa_compartida_pareja();
CREATE CONSTRAINT TRIGGER valor_compartido_parejo AFTER INSERT ON valor_de_tarifa
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION tarifa_compartida_precio_parejo();
CREATE CONSTRAINT TRIGGER regla_compartida_pareja AFTER INSERT ON regla_de_tarifa
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION tarifa_compartida_precio_parejo();
