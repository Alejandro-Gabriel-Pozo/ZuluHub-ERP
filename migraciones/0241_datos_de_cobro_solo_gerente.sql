-- 0241_datos_de_cobro_solo_gerente: configurar la plantilla del documento pasa a poder delegarse, pero cambiar el CBU o el alias es solo del gerente y no se delega (dueño, 23/12/2026; DEC-VEN-126).
--  1. Piso nuevo SOLO_GERENTE para `presupuestos.cambiar_datos_de_cobro`: ninguna plantilla de rol ni rol propio puede llevarlo.
--  2. Se saca el piso SOLO_GERENTE de `presupuestos.configurar_documento` (0223): sigue siendo por omisión solo del gerente, y ahora se puede delegar. Nada más cambia de piso.
--  3. La base lo exige aunque la aplicación se equivoque: una versión de la plantilla con CBU o alias distintos de los de la anterior de la MISMA empresa solo la guarda su gerente activo.
-- No toca filas de la plantilla: las versiones guardadas y los PDF emitidos quedan como están.
-- Reversión: `migraciones/reversiones/0241_revertir_datos_de_cobro_solo_gerente.sql` (FRENA si algún rol ya tiene delegada la plantilla; repone el piso de 0223 tal como estaba).
DO $$
BEGIN
  IF to_regclass('public.plantilla_de_presupuesto') IS NULL OR to_regclass('public.piso_de_plataforma') IS NULL
     OR to_regclass('public.membresia') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL THEN
    RAISE EXCEPTION '0241 necesita 0002, 0094 y 0223 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE FUNCTION presupuesto_datos_de_cobro_solo_gerente() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cbu text;
  v_alias text;
BEGIN
  -- El dueño de la tabla (migraciones y reparaciones) no es una persona de la empresa: es el único que se saltea.
  IF current_user = (SELECT pg_catalog.pg_get_userbyid(c.relowner) FROM pg_catalog.pg_class c WHERE c.oid = TG_RELID) THEN
    RETURN NEW;
  END IF;
  -- Sin versión anterior quedan en NULL: cargar el primer CBU o alias también es un cambio.
  SELECT p.cbu, p.alias INTO v_cbu, v_alias
    FROM public.plantilla_de_presupuesto p WHERE p.empresa_id = NEW.empresa_id AND p.version = NEW.version - 1;
  IF (NEW.cbu IS DISTINCT FROM v_cbu OR NEW.alias IS DISTINCT FROM v_alias) AND NOT EXISTS (
    SELECT 1 FROM public.membresia m
     WHERE m.empresa_id = NEW.empresa_id AND m.persona_id = public.app_persona_id() AND m.rol = 'GERENTE' AND m.activo) THEN
    RAISE EXCEPTION 'el CBU y el alias los cambia solo el gerente' USING ERRCODE = '23514', CONSTRAINT = 'plantilla_datos_de_cobro_solo_gerente';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER plantilla_de_presupuesto_cobro BEFORE INSERT ON plantilla_de_presupuesto FOR EACH ROW EXECUTE FUNCTION presupuesto_datos_de_cobro_solo_gerente();

INSERT INTO piso_de_plataforma (accion, tipo, autor) VALUES
  ('presupuestos.cambiar_datos_de_cobro', 'SOLO_GERENTE', 'migracion:0241')
ON CONFLICT (accion) DO NOTHING;

-- Los pisos no se borran (disparador `sin_borrado`): se apaga SOLO para sacar la fila que sembró 0223, y se vuelve a encender. Si la plataforma ya la había cambiado, se frena.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.piso_de_plataforma
              WHERE accion = 'presupuestos.configurar_documento' AND (autor <> 'migracion:0223' OR version > 1 OR tipo <> 'SOLO_GERENTE')) THEN
    RAISE EXCEPTION 'la plataforma cambió el piso de la plantilla: avisar al dueño antes de sacarlo' USING ERRCODE = '55000';
  END IF;
END
$$;
ALTER TABLE public.piso_de_plataforma DISABLE TRIGGER piso_de_plataforma_sin_borrado;
DELETE FROM public.piso_de_plataforma WHERE accion = 'presupuestos.configurar_documento' AND autor = 'migracion:0223';
ALTER TABLE public.piso_de_plataforma ENABLE TRIGGER piso_de_plataforma_sin_borrado;
