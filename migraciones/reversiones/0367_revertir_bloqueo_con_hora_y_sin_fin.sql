-- Reversión de 0367. FRENA (55000) si hay algún bloqueo con hora o sin fin (levantado o no): volver atrás le cambiaría el significado. Se corre en UNA sola transacción, con el dueño de la base
-- (evade RLS: sin eso no vería las filas de las empresas). Repetirla ya revertida avisa (55000) y no cambia nada. Borra solo la fila de 0367 del registro `migracion`.
DO $reversion$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.bloqueo') AND attname = 'sin_fin' AND NOT attisdropped) THEN
    RAISE EXCEPTION '0367 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.bloqueo IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.bloqueo WHERE sin_fin OR hora_desde IS NOT NULL OR hora_hasta IS NOT NULL) THEN
    RAISE EXCEPTION 'hay bloqueos con hora o sin fin: 0367 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;

  ALTER TABLE public.bloqueo DROP CONSTRAINT bloqueo_por_hora_sin_superposicion;
  ALTER TABLE public.bloqueo DROP CONSTRAINT bloqueo_fechas_ck;
  ALTER TABLE public.bloqueo ADD CONSTRAINT bloqueo_fechas_ck CHECK (
    desde BETWEEN date '2000-01-01' AND date '2200-12-31'
    AND hasta > desde AND hasta <= desde + 366
  );
  ALTER TABLE public.bloqueo DROP CONSTRAINT bloqueo_levantado_ck;
  ALTER TABLE public.bloqueo ADD CONSTRAINT bloqueo_levantado_ck CHECK (
    (levantado_desde IS NULL) = (levantado_por IS NULL)
    AND (levantado_desde IS NULL) = (levantado_en IS NULL)
    AND (levantado_desde IS NULL OR (levantado_desde >= desde AND levantado_desde < hasta))
  );

  -- El cuerpo de 0172, tal cual.
  CREATE OR REPLACE FUNCTION public.bloqueo_validar_cambio() RETURNS trigger LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.desde IS DISTINCT FROM OLD.desde OR NEW.hasta IS DISTINCT FROM OLD.hasta
     OR NEW.motivo IS DISTINCT FROM OLD.motivo OR NEW.creado_por IS DISTINCT FROM OLD.creado_por
     OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'un bloqueo no cambia: se levanta'
      USING ERRCODE = '23514', CONSTRAINT = 'bloqueo_inmutable';
  END IF;
  IF OLD.levantado_desde IS NOT NULL THEN
    RAISE EXCEPTION 'el bloqueo ya está levantado'
      USING ERRCODE = '23514', CONSTRAINT = 'bloqueo_ya_levantado';
  END IF;
  IF NEW.levantado_desde IS NULL OR NEW.levantado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el bloqueo lo levanta la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'bloqueo_persona_del_contexto';
  END IF;
  RETURN NEW;
END
$$;

  -- Borrar las columnas borra también su permiso de alta.
  ALTER TABLE public.bloqueo DROP COLUMN hora_desde, DROP COLUMN hora_hasta, DROP COLUMN sin_fin;

  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0367_bloqueo_con_hora_y_sin_fin.sql';
  END IF;
END
$reversion$;
