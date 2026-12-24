-- 0252_titular_y_cargo_solo_gerente: la plantilla del documento suma el «Titular de la cuenta» y vuelve a configurarla solo el gerente (dueño, 24/12/2026; DEC-VEN-136 y DEC-VEN-140).
--  1. Columna `titular` (puede quedar vacía: las versiones guardadas no se rellenan).
--  2. El cargo (se imprime junto a la firma) y el titular pasan a protegidos como el CBU: la base solo deja que los cambie el gerente activo de la empresa.
--  3. Piso SOLO_GERENTE para `presupuestos.configurar_documento` (repone el de 0223 que sacó 0241): ya no queda ningún dato delegable.
-- FRENA (55000), sin cambiar nada, si algún rol ya tiene delegada la plantilla: el permiso no se quita solo.
-- No toca filas: las versiones guardadas y los PDF emitidos quedan como están.
-- Reversión: `migraciones/reversiones/0252_revertir_titular_y_cargo_solo_gerente.sql` (FRENA si hay titular cargado).
DO $$
BEGIN
  IF to_regclass('public.plantilla_de_presupuesto') IS NULL OR to_regprocedure('public.presupuesto_datos_de_cobro_solo_gerente()') IS NULL
     OR to_regclass('public.version_de_plantilla') IS NULL OR to_regclass('public.version_de_rol') IS NULL THEN
    RAISE EXCEPTION '0252 necesita 0094, 0223 y 0241 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  -- El control de delegados mira los roles de TODAS las empresas: si quien migra no evade RLS vería cero filas y pasaría en falso.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION '0252 necesita que el rol que migra evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  -- Un piso distinto ya puesto por la plataforma no se pisa ni se ignora: se frena.
  IF EXISTS (SELECT 1 FROM public.piso_de_plataforma WHERE accion = 'presupuestos.configurar_documento' AND tipo <> 'SOLO_GERENTE') THEN
    RAISE EXCEPTION 'la plantilla del presupuesto ya tiene otro piso: resolverlo antes de migrar' USING ERRCODE = '55000';
  END IF;
  -- Con las tablas tomadas, nadie delega entre el control y el piso.
  LOCK TABLE public.version_de_plantilla, public.version_de_rol IN SHARE ROW EXCLUSIVE MODE;
  IF EXISTS (
       SELECT 1 FROM public.version_de_plantilla v
        WHERE v.numero = (SELECT max(x.numero) FROM public.version_de_plantilla x WHERE x.clave = v.clave)
          AND v.clave <> 'GERENTE' AND 'presupuestos.configurar_documento' = ANY (v.acciones))
     OR EXISTS (
       SELECT 1 FROM public.version_de_rol v
        WHERE v.numero = (SELECT max(x.numero) FROM public.version_de_rol x WHERE x.empresa_id = v.empresa_id AND x.rol_id = v.rol_id)
          AND 'presupuestos.configurar_documento' = ANY (v.acciones)) THEN
    RAISE EXCEPTION 'hay roles con la plantilla del presupuesto delegada: sacarles el permiso antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE plantilla_de_presupuesto ADD COLUMN titular text;
ALTER TABLE plantilla_de_presupuesto ADD CONSTRAINT plantilla_de_presupuesto_titular_ck CHECK (titular IS NULL OR texto_de_catalogo_valido(titular, 200));
GRANT INSERT (titular) ON plantilla_de_presupuesto TO pedernal_app;

CREATE OR REPLACE FUNCTION presupuesto_datos_de_cobro_solo_gerente() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_anterior public.plantilla_de_presupuesto;
BEGIN
  -- El dueño de la tabla (migraciones y reparaciones) no es una persona de la empresa: es el único que se saltea.
  IF current_user = (SELECT pg_catalog.pg_get_userbyid(c.relowner) FROM pg_catalog.pg_class c WHERE c.oid = TG_RELID) THEN
    RETURN NEW;
  END IF;
  -- Sin versión anterior quedan en NULL: cargar la primera plantilla también es un cambio.
  SELECT * INTO v_anterior
    FROM public.plantilla_de_presupuesto p WHERE p.empresa_id = NEW.empresa_id AND p.version = NEW.version - 1;
  IF (NEW.banco, NEW.tipo_de_cuenta, NEW.cbu, NEW.alias, NEW.titular, NEW.firmante, NEW.cargo, NEW.firma_id)
       IS DISTINCT FROM (v_anterior.banco, v_anterior.tipo_de_cuenta, v_anterior.cbu, v_anterior.alias, v_anterior.titular, v_anterior.firmante, v_anterior.cargo, v_anterior.firma_id)
     AND NOT EXISTS (
    SELECT 1 FROM public.membresia m
     WHERE m.empresa_id = NEW.empresa_id AND m.persona_id = public.app_persona_id() AND m.rol = 'GERENTE' AND m.activo) THEN
    RAISE EXCEPTION 'los datos de cobro y de firma los cambia solo el gerente' USING ERRCODE = '23514', CONSTRAINT = 'plantilla_datos_de_cobro_solo_gerente';
  END IF;
  RETURN NEW;
END
$$;

INSERT INTO piso_de_plataforma (accion, tipo, autor) VALUES
  ('presupuestos.configurar_documento', 'SOLO_GERENTE', 'migracion:0252')
ON CONFLICT (accion) DO NOTHING;
