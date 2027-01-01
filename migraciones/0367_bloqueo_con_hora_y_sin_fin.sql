-- 0367_bloqueo_con_hora_y_sin_fin: un bloqueo de habitación puede tener HORA (un arreglo de 6 horas) o no tener FECHA DE FIN (DEC-RES-175; dueño 31/12/2026). ADITIVA sobre las filas: tres columnas
-- nuevas (dos vacías y un `false` constante, sin reescribir la tabla); ninguna fila cambia de significado.
--
--  * Las noches siguen mandando: el bloqueo saca de la venta `[desde, hasta)`, como hoy. Con hora, `hasta` es el día en que TERMINA (puede ser el mismo `desde`: no saca ninguna noche). Sin fin,
--    `hasta` es el tope del módulo (2200-12-31) y saca todas las noches hasta que alguien lo levante.
--  * La hora es la de Argentina. No hay ningún proceso que «libere»: quien pregunta compara la hora actual con el fin.
--  * Dos bloqueos con hora o sin fin, sin levantar, no se pisan en la misma habitación (el que empieza justo cuando termina otro, entra).
--  * Toma la tabla `bloqueo` en exclusiva mientras valida las dos reglas nuevas contra las filas que ya existen y arma el índice.
--  * Ninguna función SECURITY DEFINER; `search_path` fijo. Reversión: `migraciones/reversiones/0367_revertir_bloqueo_con_hora_y_sin_fin.sql`. FRENA (55000) si hay algún bloqueo con hora o sin fin.

LOCK TABLE public.bloqueo IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF to_regclass('public.bloqueo') IS NULL OR to_regprocedure('public.bloqueo_validar_cambio()') IS NULL THEN
    RAISE EXCEPTION '0367 requiere 0172 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.bloqueo') AND attname IN ('hora_desde', 'hora_hasta', 'sin_fin') AND NOT attisdropped) THEN
    RAISE EXCEPTION 'alguna columna de 0367 ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE public.bloqueo
  ADD COLUMN hora_desde time,
  ADD COLUMN hora_hasta time,
  ADD COLUMN sin_fin boolean NOT NULL DEFAULT false;

-- Tres formas y ninguna más: por noches (como en 0172), con las dos horas, o sin fin (con o sin hora de inicio). Las horas son de minuto entero y menores que 24:00.
ALTER TABLE public.bloqueo DROP CONSTRAINT bloqueo_fechas_ck;
ALTER TABLE public.bloqueo ADD CONSTRAINT bloqueo_fechas_ck CHECK (
  desde BETWEEN date '2000-01-01' AND date '2200-12-31'
  AND (hora_desde IS NULL OR (hora_desde < time '24:00' AND EXTRACT(SECOND FROM hora_desde) = 0))
  AND (hora_hasta IS NULL OR (hora_hasta < time '24:00' AND EXTRACT(SECOND FROM hora_hasta) = 0))
  AND (
    (NOT sin_fin AND hora_desde IS NULL AND hora_hasta IS NULL AND hasta > desde AND hasta <= desde + 366)
    OR (NOT sin_fin AND hora_desde IS NOT NULL AND hora_hasta IS NOT NULL
        AND (hasta > desde OR (hasta = desde AND hora_hasta > hora_desde)) AND hasta <= desde + 366)
    OR (sin_fin AND hora_hasta IS NULL AND hasta = date '2200-12-31' AND desde < date '2200-12-31')
  )
);

-- Uno de horas que empieza y termina el mismo día no tiene ninguna noche: al levantarlo, `levantado_desde` puede ser igual a `hasta`. Por noches, sigue siendo estrictamente menor.
ALTER TABLE public.bloqueo DROP CONSTRAINT bloqueo_levantado_ck;
ALTER TABLE public.bloqueo ADD CONSTRAINT bloqueo_levantado_ck CHECK (
  (levantado_desde IS NULL) = (levantado_por IS NULL)
  AND (levantado_desde IS NULL) = (levantado_en IS NULL)
  AND (levantado_desde IS NULL OR (levantado_desde >= desde AND (levantado_desde < hasta OR (levantado_desde = hasta AND hora_desde IS NOT NULL))))
);

-- El intervalo en instantes de Argentina, cerrado al inicio y abierto al final. Sin fin: no termina; sin hora de inicio: desde las 00:00.
ALTER TABLE public.bloqueo ADD CONSTRAINT bloqueo_por_hora_sin_superposicion EXCLUDE USING gist (
  empresa_id WITH =,
  recurso_id WITH =,
  tstzrange(
    timezone('America/Argentina/Buenos_Aires', desde + COALESCE(hora_desde, time '00:00')),
    CASE WHEN sin_fin THEN NULL ELSE timezone('America/Argentina/Buenos_Aires', hasta + hora_hasta) END,
    '[)'
  ) WITH &&
) WHERE (levantado_desde IS NULL AND (hora_desde IS NOT NULL OR sin_fin));

-- La de 0172 más las tres columnas nuevas en la lista de lo que no cambia.
CREATE OR REPLACE FUNCTION public.bloqueo_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.desde IS DISTINCT FROM OLD.desde OR NEW.hasta IS DISTINCT FROM OLD.hasta
     OR NEW.motivo IS DISTINCT FROM OLD.motivo OR NEW.creado_por IS DISTINCT FROM OLD.creado_por
     OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en
     OR NEW.hora_desde IS DISTINCT FROM OLD.hora_desde OR NEW.hora_hasta IS DISTINCT FROM OLD.hora_hasta OR NEW.sin_fin IS DISTINCT FROM OLD.sin_fin THEN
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

GRANT INSERT (hora_desde, hora_hasta, sin_fin) ON public.bloqueo TO pedernal_app;

-- Verificación contra el catálogo: si algo no quedó, la transacción entera falla.
DO $$
BEGIN
  IF (SELECT count(*) FROM pg_constraint WHERE conrelid = 'public.bloqueo'::regclass AND convalidated
        AND conname IN ('bloqueo_fechas_ck', 'bloqueo_levantado_ck', 'bloqueo_por_hora_sin_superposicion')) <> 3 THEN
    RAISE EXCEPTION '0367: faltan restricciones validadas en bloqueo' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = 'public.bloqueo_validar_cambio()'::regprocedure
        AND prosrc LIKE '%NEW.hora_desde%' AND prosrc LIKE '%NEW.hora_hasta%' AND prosrc LIKE '%NEW.sin_fin%' AND NOT prosecdef) THEN
    RAISE EXCEPTION '0367: bloqueo_validar_cambio no quedó como debe' USING ERRCODE = '55000';
  END IF;
END
$$;
