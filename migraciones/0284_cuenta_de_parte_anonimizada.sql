-- 0284_cuenta_de_parte_anonimizada: la base rechaza cargar, confirmar o marcar «Con problema» un CBU de una ficha ANONIMIZADA (dueño, 26/12/2026, 3e). Las tablas de la cuenta del proveedor (0281) son posteriores
-- a 0151 y no quedaron cubiertas: sin esto, un alta que llega a la vez que la anonimización puede volver a escribir datos personales (quién atendió, quién avisó) en una ficha ya vaciada.
-- Molde de 0151 (lectura plana y después `FOR SHARE`), con una diferencia: el estado se vuelve a mirar en la lectura que bloquea, así una anonimización que confirma en el medio también se ve sin SERIALIZABLE.
-- ADITIVA: solo agrega una función y tres disparadores; no cambia tablas ni datos. Reversión: `migraciones/reversiones/0284_revertir_cuenta_de_parte_anonimizada.sql`.
-- DEPENDE de 0034 (`parte`) y 0281. Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).
DO $$
BEGIN
  IF to_regclass('public.parte') IS NULL OR to_regclass('public.cuenta_bancaria_del_proveedor') IS NULL OR to_regclass('public.confirmacion_de_cuenta') IS NULL
     OR to_regclass('public.problema_de_cuenta') IS NULL THEN
    RAISE EXCEPTION '0284 necesita 0034 y 0281 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.cuenta_de_parte_anonimizada_rechaza_alta()') IS NOT NULL THEN
    RAISE EXCEPTION 'la función cuenta_de_parte_anonimizada_rechaza_alta ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE FUNCTION cuenta_de_parte_anonimizada_rechaza_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_parte uuid;
  v_estado text;
BEGIN
  IF TG_TABLE_NAME = 'cuenta_bancaria_del_proveedor' THEN
    v_parte := (to_jsonb(NEW) ->> 'proveedor_id')::uuid;
  ELSE
    SELECT c.proveedor_id INTO v_parte FROM public.cuenta_bancaria_del_proveedor c WHERE c.id = (to_jsonb(NEW) ->> 'cuenta_id')::uuid AND c.empresa_id = NEW.empresa_id;
  END IF;
  -- Si la cuenta o la parte no existen, no rechaza acá: lo hace la clave foránea.
  SELECT p.estado INTO v_estado FROM public.parte p WHERE p.id = v_parte AND p.empresa_id = NEW.empresa_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF v_estado <> 'ANONIMIZADA' THEN
    SELECT p.estado INTO v_estado FROM public.parte p WHERE p.id = v_parte AND p.empresa_id = NEW.empresa_id FOR SHARE;
    -- La política de cambios de `parte` esconde a las anonimizadas a este bloqueo: no encontrarla acá es que se anonimizó en el medio.
    IF NOT FOUND THEN
      v_estado := 'ANONIMIZADA';
    END IF;
  END IF;
  IF v_estado = 'ANONIMIZADA' THEN
    RAISE EXCEPTION 'una parte anonimizada no admite datos de cuenta nuevos' USING ERRCODE = '23514', CONSTRAINT = 'cuenta_parte_anonimizada';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER _0_parte_anonimizada_cuenta BEFORE INSERT ON cuenta_bancaria_del_proveedor FOR EACH ROW EXECUTE FUNCTION cuenta_de_parte_anonimizada_rechaza_alta();
CREATE TRIGGER _0_parte_anonimizada_confirmacion BEFORE INSERT ON confirmacion_de_cuenta FOR EACH ROW EXECUTE FUNCTION cuenta_de_parte_anonimizada_rechaza_alta();
CREATE TRIGGER _0_parte_anonimizada_problema BEFORE INSERT ON problema_de_cuenta FOR EACH ROW EXECUTE FUNCTION cuenta_de_parte_anonimizada_rechaza_alta();
