-- 0252_revertir_titular_y_cargo_solo_gerente: repone el control de 0241 (seis datos), saca el piso de la plantilla que puso 0252 y quita la columna `titular`.
-- FRENA (55000) si alguna versión guardada tiene titular: quitar la columna borraría ese dato.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Repetirla ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0252_revertir_titular_y_cargo_solo_gerente.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion`.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'plantilla_de_presupuesto' AND column_name = 'titular') THEN
    RAISE EXCEPTION '0252 no está aplicada' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.plantilla_de_presupuesto IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.plantilla_de_presupuesto WHERE titular IS NOT NULL) THEN
    RAISE EXCEPTION 'hay titulares guardados: la reversión los borraría' USING ERRCODE = '55000';
  END IF;
END
$$;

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
  IF (NEW.banco, NEW.tipo_de_cuenta, NEW.cbu, NEW.alias, NEW.firmante, NEW.firma_id)
       IS DISTINCT FROM (v_anterior.banco, v_anterior.tipo_de_cuenta, v_anterior.cbu, v_anterior.alias, v_anterior.firmante, v_anterior.firma_id)
     AND NOT EXISTS (
    SELECT 1 FROM public.membresia m
     WHERE m.empresa_id = NEW.empresa_id AND m.persona_id = public.app_persona_id() AND m.rol = 'GERENTE' AND m.activo) THEN
    RAISE EXCEPTION 'los datos de cobro y de firma los cambia solo el gerente' USING ERRCODE = '23514', CONSTRAINT = 'plantilla_datos_de_cobro_solo_gerente';
  END IF;
  RETURN NEW;
END
$$;
ALTER TABLE public.plantilla_de_presupuesto DROP CONSTRAINT plantilla_de_presupuesto_titular_ck;
ALTER TABLE public.plantilla_de_presupuesto DROP COLUMN titular;

ALTER TABLE public.piso_de_plataforma DISABLE TRIGGER piso_de_plataforma_sin_borrado;
DELETE FROM public.piso_de_plataforma WHERE accion = 'presupuestos.configurar_documento' AND autor = 'migracion:0252';
ALTER TABLE public.piso_de_plataforma ENABLE TRIGGER piso_de_plataforma_sin_borrado;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0252_titular_y_cargo_solo_gerente.sql';
  END IF;
END
$$;
