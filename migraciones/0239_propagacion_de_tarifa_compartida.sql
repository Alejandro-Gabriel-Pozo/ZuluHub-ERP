-- 0239_propagacion_de_tarifa_compartida: una tarifa vinculada vuelve a poder editarse en su nombre, redondeo, estado y temporadas, SI el cambio llega a todas las vinculadas (plan B' de
-- Tarifas, tramo B3a). Conceptos, precios y reglas siguen sin editarse hasta B3b.
-- Es ADITIVA: ningún dato cambia; reemplaza dos funciones de 0237 y suma dos disparadores DIFERIDOS.
--
--  * Su reversión es un script aparte: `migraciones/reversiones/0239_revertir_propagacion_de_tarifa_compartida.sql`.
--  * Ninguna función SECURITY DEFINER; toda función fija `search_path` y califica sus tablas con `public.`.
--  * P1. Al CONFIRMAR, las tarifas de una compartida tienen el mismo nombre, redondeo, estado y las mismas noches de temporadas vigentes. Se compara el CONTENIDO: no hay ajuste de sesión ni
--        marca que la aplicación pueda declarar para saltearlo; una propagación a medias no se confirma.

DO $$
BEGIN
  IF to_regclass('public.tarifa_compartida') IS NULL OR to_regprocedure('public.tarifa_vinculada_sin_edicion()') IS NULL
     OR to_regprocedure('public.tarifa_vinculada_sin_partes_nuevas()') IS NULL THEN
    RAISE EXCEPTION 'la propagación de tarifas compartidas requiere 0237 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.tarifa_compartida_pareja()') IS NOT NULL THEN
    RAISE EXCEPTION 'la propagación nace en 0239: la función ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

-- Nombre, redondeo y estado ya no se rechazan fila por fila: los cuida P1 al confirmar. Mudarse de una compartida a otra sigue prohibido.
CREATE OR REPLACE FUNCTION tarifa_vinculada_sin_edicion() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF OLD.compartida_id IS NOT NULL AND NEW.compartida_id IS NOT NULL AND NEW.compartida_id IS DISTINCT FROM OLD.compartida_id THEN
    RAISE EXCEPTION 'una tarifa vinculada no pasa de una compartida a otra'
      USING ERRCODE = '23514', CONSTRAINT = 'tarifa_vinculada_no_se_muda';
  END IF;
  RETURN NEW;
END
$$;

-- Las temporadas pasan (las cuida P1); la tarifa se sigue tomando FOR SHARE, así cargar y vincular se serializan.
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

CREATE FUNCTION tarifa_compartida_pareja() RETURNS trigger LANGUAGE plpgsql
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

CREATE CONSTRAINT TRIGGER tarifa_compartida_pareja AFTER INSERT OR UPDATE ON tarifa
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION tarifa_compartida_pareja();
CREATE CONSTRAINT TRIGGER periodo_compartido_parejo AFTER INSERT OR UPDATE ON periodo_de_tarifa
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION tarifa_compartida_pareja();
