-- 0146_revertir_compras_diferencias_esperando_documento: deshace 0146 SIN BORRAR NADA (pedido del dueño, 06/12/2026): devuelve cada fila a un estado que el modelo de 0067 admite y deja todo el rastro respaldado.
--   1) las diferencias ESPERANDO_DOCUMENTO vuelven a ABIERTA y ANTES su pedido (resolución, motivo, quién y cuándo) se copia a `diferencia_esperando_respaldada`;
--   2) las RESUELTA siguen RESUELTA (el modelo viejo ya admite «resuelta con resolución y motivo»), las ANULADA siguen anuladas;
--   3) `vinculo_de_diferencia` y `cobertura_de_documento` NO se borran: se renombran a `…_revertida` (los datos quedan, sin disparadores que los usen);
--      (si están vacías no hay nada que conservar y se quitan, para no frenar una reversión posterior de 0067);
--      las columnas `pedida_por`, `pedida_en` y `base_de_comparacion` de la diferencia también se renombran (`…_revertida`);
--   4) se quitan los disparadores nuevos y vuelven los CHECK y el disparador de 0067.
-- Reaplicar 0146 (que se vuelve a correr porque esta reversión borra su fila del registro) devuelve las tablas y columnas renombradas a su lugar y las diferencias que seguían ABIERTAS vuelven a esperar documento.
--
-- No la aplica el ejecutor: se corre a mano, revisada, en una sola transacción y con el rol dueño de la base (que evade RLS):
--
--     BEGIN;
--     \i migraciones/reversiones/0146_revertir_compras_diferencias_esperando_documento.sql
--     COMMIT;
--
-- Se puede repetir sin que cambie nada. Solo borra su propia fila del registro `migracion`. Requiere 0067 aplicada. No usa CASCADE.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, no ve ni respalda las filas' USING ERRCODE = '55000';
  END IF;
END
$$;

-- Primero se quitan los disparadores nuevos (dejan de usar los vínculos y la cobertura).
DROP TRIGGER IF EXISTS comprobante_anulado_deshace_vinculos ON comprobante_de_proveedor;
DROP TRIGGER IF EXISTS devolucion_anulada_deshace_vinculos ON devolucion_a_proveedor;
DROP TRIGGER IF EXISTS diferencia_3_anulada_deshace_vinculos ON diferencia_de_compra;
DROP TRIGGER IF EXISTS diferencia_0_fija_la_base ON diferencia_de_compra;
DO $$
BEGIN
  IF to_regclass('public.vinculo_de_diferencia') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS vinculo_1_alta ON public.vinculo_de_diferencia;
    DROP TRIGGER IF EXISTS vinculo_2_resuelve ON public.vinculo_de_diferencia;
    DROP TRIGGER IF EXISTS vinculo_3_cambia ON public.vinculo_de_diferencia;
    DROP TRIGGER IF EXISTS vinculo_4_version ON public.vinculo_de_diferencia;
    DROP TRIGGER IF EXISTS vinculo_sin_borrado ON public.vinculo_de_diferencia;
    DROP TRIGGER IF EXISTS vinculo_sin_truncate ON public.vinculo_de_diferencia;
  END IF;
  IF to_regclass('public.cobertura_de_documento') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS cobertura_1_alta_valida ON public.cobertura_de_documento;
    DROP TRIGGER IF EXISTS cobertura_2_solo_cambia_lo_cubierto ON public.cobertura_de_documento;
    DROP TRIGGER IF EXISTS cobertura_3_version ON public.cobertura_de_documento;
    DROP TRIGGER IF EXISTS cobertura_sin_borrado ON public.cobertura_de_documento;
    DROP TRIGGER IF EXISTS cobertura_sin_truncate ON public.cobertura_de_documento;
    DROP TRIGGER IF EXISTS cobertura_coincide ON public.cobertura_de_documento;
  END IF;
END
$$;

-- El respaldo de lo pedido (no lo ve la aplicación: RLS forzada, sin privilegios para el rol de la aplicación). Se crea solo si hay algo que respaldar.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'diferencia_de_compra' AND column_name = 'pedida_por') THEN
    RETURN;
  END IF;
  -- (una condición aparte: PL/pgSQL planea toda la expresión y la tabla puede no existir)
  IF to_regclass('public.diferencia_esperando_respaldada') IS NOT NULL OR EXISTS (SELECT 1 FROM public.diferencia_de_compra d WHERE d.estado = 'ESPERANDO_DOCUMENTO') THEN
    CREATE TABLE IF NOT EXISTS public.diferencia_esperando_respaldada (
      empresa_id    uuid NOT NULL REFERENCES public.empresa (id),
      diferencia_id uuid NOT NULL,
      resolucion    text NOT NULL,
      motivo        text NOT NULL,
      pedida_por    uuid REFERENCES public.persona (id),
      pedida_en     timestamptz,
      respaldada_en timestamptz NOT NULL DEFAULT now(),
      restaurada_en timestamptz,
      CONSTRAINT diferencia_esperando_respaldada_pkey PRIMARY KEY (empresa_id, diferencia_id),
      CONSTRAINT diferencia_esperando_respaldada_fkey FOREIGN KEY (diferencia_id, empresa_id) REFERENCES public.diferencia_de_compra (id, empresa_id));
    REVOKE ALL ON public.diferencia_esperando_respaldada FROM PUBLIC;
    ALTER TABLE public.diferencia_esperando_respaldada ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.diferencia_esperando_respaldada FORCE ROW LEVEL SECURITY;
    INSERT INTO public.diferencia_esperando_respaldada (empresa_id, diferencia_id, resolucion, motivo, pedida_por, pedida_en)
    SELECT d.empresa_id, d.id, d.resolucion, d.motivo, d.pedida_por, d.pedida_en FROM public.diferencia_de_compra d WHERE d.estado = 'ESPERANDO_DOCUMENTO'
    ON CONFLICT (empresa_id, diferencia_id) DO UPDATE SET resolucion = EXCLUDED.resolucion, motivo = EXCLUDED.motivo, pedida_por = EXCLUDED.pedida_por,
      pedida_en = EXCLUDED.pedida_en, respaldada_en = now(), restaurada_en = NULL;
  END IF;
END
$$;

-- Repetible: sin la tabla (0067 ya revertida) no queda nada por devolver; con ella, todo lo siguiente va junto.
DO $envoltura$
BEGIN
  IF to_regclass('public.diferencia_de_compra') IS NOT NULL THEN
    EXECUTE $bloque$
ALTER TABLE diferencia_de_compra DISABLE TRIGGER diferencia_1_cambia;
ALTER TABLE diferencia_de_compra DROP CONSTRAINT IF EXISTS diferencia_resolucion_estado_ck;
ALTER TABLE diferencia_de_compra DROP CONSTRAINT IF EXISTS diferencia_estado_ck;
ALTER TABLE diferencia_de_compra DROP CONSTRAINT IF EXISTS diferencia_base_ck;
ALTER TABLE diferencia_de_compra DROP CONSTRAINT IF EXISTS diferencia_pedida_ck;
UPDATE diferencia_de_compra SET estado = 'ABIERTA', resolucion = NULL, motivo = NULL, resuelta_por = NULL, resuelta_en = NULL WHERE estado = 'ESPERANDO_DOCUMENTO';
DO $$
BEGIN
  -- Lo pedido ya está en el respaldo: la fila abierta no lleva el pedido (el modelo viejo no lo conoce).
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'diferencia_de_compra' AND column_name = 'pedida_por') THEN
    UPDATE public.diferencia_de_compra SET pedida_por = NULL, pedida_en = NULL WHERE estado = 'ABIERTA';
  END IF;
END
$$;
ALTER TABLE diferencia_de_compra ADD CONSTRAINT diferencia_estado_ck CHECK (estado IN ('ABIERTA', 'RESUELTA', 'ANULADA'));
-- Abierta = sin resolución ni autor; resuelta = con resolución y momento; salvo «dentro de tolerancia» toda resolución lleva motivo escrito (el texto de 0067).
ALTER TABLE diferencia_de_compra ADD CONSTRAINT diferencia_resolucion_estado_ck CHECK ((estado <> 'ABIERTA' OR (resolucion IS NULL AND resuelta_por IS NULL AND resuelta_en IS NULL))
  AND (estado <> 'RESUELTA' OR (resolucion IS NOT NULL AND resuelta_en IS NOT NULL))
  AND (resolucion IS NULL OR resolucion = 'DENTRO_DE_TOLERANCIA' OR motivo IS NOT NULL));

-- El disparador de 0067, tal cual.
CREATE OR REPLACE FUNCTION compras_diferencia_cambia() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_libres text[] := ARRAY['estado', 'resolucion', 'motivo', 'resuelta_por', 'resuelta_en', 'version', 'actualizado_en'];
BEGIN
  IF (to_jsonb(NEW) - v_libres) IS DISTINCT FROM (to_jsonb(OLD) - v_libres) THEN
    RAISE EXCEPTION 'de una diferencia solo cambian su estado y su resolución' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_inmutable';
  END IF;
  IF NEW.estado = OLD.estado THEN
    IF NEW.resolucion IS DISTINCT FROM OLD.resolucion OR NEW.motivo IS DISTINCT FROM OLD.motivo OR NEW.resuelta_por IS DISTINCT FROM OLD.resuelta_por
       OR NEW.resuelta_en IS DISTINCT FROM OLD.resuelta_en THEN
      RAISE EXCEPTION 'la resolución solo se fija al resolver la diferencia' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_inmutable';
    END IF;
    RETURN NEW;
  END IF;
  IF NOT ((OLD.estado = 'ABIERTA' AND NEW.estado IN ('RESUELTA', 'ANULADA')) OR (OLD.estado = 'RESUELTA' AND NEW.estado = 'ANULADA')) THEN
    RAISE EXCEPTION 'transición de estado no permitida: % -> %', OLD.estado, NEW.estado USING ERRCODE = '23514', CONSTRAINT = 'diferencia_transicion_invalida';
  END IF;
  IF NEW.estado = 'RESUELTA' THEN
    NEW.resuelta_en := now();
  ELSE
    -- Al anularse con la conciliación, lo que ya estaba resuelto conserva su resolución y su autor (queda el rastro).
    NEW.resolucion := OLD.resolucion;
    NEW.motivo := OLD.motivo;
    NEW.resuelta_por := OLD.resuelta_por;
    NEW.resuelta_en := OLD.resuelta_en;
  END IF;
  RETURN NEW;
END
$$;
ALTER TABLE diferencia_de_compra ENABLE TRIGGER diferencia_1_cambia;
    $bloque$;
  END IF;
END
$envoltura$;

-- Renombrar, no borrar: columnas y tablas con su contenido.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'diferencia_de_compra' AND column_name = 'base_de_comparacion') THEN
    ALTER TABLE public.diferencia_de_compra ALTER COLUMN base_de_comparacion DROP NOT NULL;
    ALTER TABLE public.diferencia_de_compra RENAME COLUMN base_de_comparacion TO base_de_comparacion_revertida;
    ALTER TABLE public.diferencia_de_compra RENAME COLUMN pedida_por TO pedida_por_revertida;
    ALTER TABLE public.diferencia_de_compra RENAME COLUMN pedida_en TO pedida_en_revertida;
  END IF;
  -- Con filas se renombran (el dato queda); vacías no tienen nada que conservar y se quitan (así no frenan una reversión posterior de 0067).
  IF to_regclass('public.vinculo_de_diferencia') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.vinculo_de_diferencia) THEN
      ALTER TABLE public.vinculo_de_diferencia RENAME TO vinculo_de_diferencia_revertida;
    ELSE
      DROP TABLE public.vinculo_de_diferencia;
    END IF;
  END IF;
  IF to_regclass('public.cobertura_de_documento') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.cobertura_de_documento) THEN
      ALTER TABLE public.cobertura_de_documento RENAME TO cobertura_de_documento_revertida;
    ELSE
      DROP TABLE public.cobertura_de_documento;
    END IF;
  END IF;
END
$$;

-- Las funciones nuevas ya no las usa ningún disparador.
DROP FUNCTION IF EXISTS compras_documento_anulado_deshace_vinculos();
DROP FUNCTION IF EXISTS compras_diferencia_anulada_deshace_vinculos();
DROP FUNCTION IF EXISTS compras_diferencia_fija_la_base();
DROP FUNCTION IF EXISTS compras_vinculo_de_diferencia_alta();
DROP FUNCTION IF EXISTS compras_vinculo_de_diferencia_resuelve();
DROP FUNCTION IF EXISTS compras_vinculo_de_diferencia_cambia();
DROP FUNCTION IF EXISTS compras_cobertura_alta_valida();
DROP FUNCTION IF EXISTS compras_cobertura_solo_cambia_lo_cubierto();
DROP FUNCTION IF EXISTS compras_cobertura_coincide_con_los_vinculos();

-- Sin esta fila, la migración figuraría aplicada y el ejecutor no volvería a correrla.
DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0146_compras_diferencias_esperando_documento.sql';
  END IF;
END
$$;
