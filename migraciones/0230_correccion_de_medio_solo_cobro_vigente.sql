-- 0230_correccion_de_medio_solo_cobro_vigente: no se corrige el medio de un cobro anulado o cuyo origen tiene una devolución vigente
-- (la misma regla que efecto-del-cobro.ts: solo VIGENTE). ADITIVA: una función y un disparador; no toca datos ni filas existentes.
-- Concurrencia: toma el MISMO candado por origen que la devolución (0114) y la anulación del cobro de un ingreso (0091).
-- Reversión: migraciones/reversiones/0230_revertir_correccion_de_medio_solo_cobro_vigente.sql
DO $$
BEGIN
  IF to_regprocedure('public.movimiento_de_dinero_devolvible_de_origen(uuid,text,uuid)') IS NULL THEN
    RAISE EXCEPTION '0230 necesita 0114 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.correccion_de_medio_exigir_cobro_vigente()') IS NOT NULL THEN
    RAISE EXCEPTION '0230 ya está aplicada' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE FUNCTION correccion_de_medio_exigir_cobro_vigente() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cobro record;
BEGIN
  SELECT c.origen_tipo, c.origen_id INTO v_cobro
    FROM public.cobro c WHERE c.empresa_id = NEW.empresa_id AND c.movimiento_id = NEW.cobro_id;
  IF NOT FOUND THEN
    RETURN NEW;  -- ya lo rechazan correccion_de_medio_alta y la clave foránea
  END IF;
  PERFORM public.movimiento_de_dinero_bloquear_entrada(NEW.empresa_id, v_cobro.origen_id);
  IF EXISTS (SELECT 1 FROM public.movimiento_caja a
              WHERE a.empresa_id = NEW.empresa_id AND a.anula_a = NEW.cobro_id AND a.clase = 'ANULACION')
     OR EXISTS (SELECT 1 FROM public.movimiento_de_dinero d
                 WHERE d.empresa_id = NEW.empresa_id
                   AND ((d.devuelve_origen_tipo = v_cobro.origen_tipo AND d.devuelve_origen_id = v_cobro.origen_id)
                        OR (v_cobro.origen_tipo = 'caja.movimiento_de_dinero' AND d.devuelve_a = v_cobro.origen_id))
                   AND NOT EXISTS (SELECT 1 FROM public.movimiento_caja a
                                    WHERE a.empresa_id = d.empresa_id AND a.anula_a = d.movimiento_id AND a.clase = 'ANULACION'))
  THEN
    RAISE EXCEPTION 'el cobro está anulado o devuelto: no se corrige su medio'
      USING ERRCODE = '23514', CONSTRAINT = 'correccion_de_medio_cobro_sin_efecto';
  END IF;
  RETURN NEW;
END
$$;

-- El nombre ordena el disparo DESPUÉS de correccion_de_medio_alta.
CREATE TRIGGER correccion_de_medio_cobro_vigente BEFORE INSERT ON correccion_de_medio
  FOR EACH ROW EXECUTE FUNCTION correccion_de_medio_exigir_cobro_vigente();

