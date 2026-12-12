-- 0175_revertir_armados_y_camas: quita los armados, las camas y lo que admite cada habitación; `estadia` vuelve a como estaba con 0173 (sin armado ni cama, y con su función de cambio de entonces).
-- FRENA (55000) si alguna de las cuatro tablas tiene filas o si alguna estadía lleva armado o cama: son el rastro de qué se vendió y cómo se armó, y su historial no se descarta sin decisión
-- del dueño (avisarle antes de correrla). Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas y la reversión pasaría con
-- datos). Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0175_revertir_armados_y_camas.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0175 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
  v_estadias bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.armado') IS NULL THEN
    RAISE EXCEPTION '0175 no está aplicada (armado no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT (SELECT count(*) FROM public.armado) + (SELECT count(*) FROM public.cama) + (SELECT count(*) FROM public.armado_cama) + (SELECT count(*) FROM public.habitacion_armado) INTO v_filas;
  SELECT count(*) INTO v_estadias FROM public.estadia WHERE armado_id IS NOT NULL OR cama_id IS NOT NULL;
  IF v_filas > 0 OR v_estadias > 0 THEN
    RAISE EXCEPTION 'hay datos (% filas de catálogo, % estadías con armado o cama): no se revierte sin decisión del dueño', v_filas, v_estadias
      USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER IF EXISTS capacidad_verifica_armados ON public.capacidad_de_categoria;
DROP TRIGGER IF EXISTS categoria_del_recurso_verifica_armados ON public.categoria_del_recurso;
DROP FUNCTION IF EXISTS public.habitacion_armado_verificar_tipo();
DROP TRIGGER IF EXISTS estadia_armado_activo ON public.estadia;
DROP FUNCTION IF EXISTS public.estadia_exigir_armado_activo();
DROP TRIGGER IF EXISTS ocupacion_con_armado_admitido ON public.ocupacion_de_agenda;
DROP TRIGGER IF EXISTS estadia_con_armado_admitido ON public.estadia;
DROP FUNCTION IF EXISTS public.estadia_verificar_armado_admitido();

REVOKE INSERT (armado_id, cama_id), UPDATE (armado_id, cama_id) ON public.estadia FROM pedernal_app;
ALTER TABLE public.estadia DROP CONSTRAINT estadia_cama_con_armado_ck;
ALTER TABLE public.estadia DROP CONSTRAINT estadia_cama_ofrecida_fkey;
ALTER TABLE public.estadia DROP CONSTRAINT estadia_armado_fkey;
ALTER TABLE public.estadia DROP COLUMN cama_id;
ALTER TABLE public.estadia DROP COLUMN armado_id;

-- La función de cambio de la estadía, tal cual estaba en 0173.
CREATE OR REPLACE FUNCTION public.estadia_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.creada_por IS DISTINCT FROM OLD.creada_por OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en
     OR NEW.moneda IS DISTINCT FROM OLD.moneda OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'la identidad de una estadía no cambia'
      USING ERRCODE = '23514', CONSTRAINT = 'estadia_inmutable';
  END IF;
  IF OLD.estado IN ('FINALIZADA', 'CANCELADA', 'NO_SHOW') THEN
    RAISE EXCEPTION 'una estadía cerrada no cambia'
      USING ERRCODE = '23514', CONSTRAINT = 'estadia_cerrada';
  END IF;
  IF NEW.estado = OLD.estado THEN
    -- Sin cambio de estado: se corrigen datos o se reprograma. Las columnas de cierre no se tocan.
    IF NEW.entrada_registrada_por IS DISTINCT FROM OLD.entrada_registrada_por OR NEW.entrada_registrada_en IS DISTINCT FROM OLD.entrada_registrada_en
       OR NEW.salida_registrada_por IS DISTINCT FROM OLD.salida_registrada_por OR NEW.salida_registrada_en IS DISTINCT FROM OLD.salida_registrada_en
       OR NEW.cancelada_por IS DISTINCT FROM OLD.cancelada_por OR NEW.cancelada_en IS DISTINCT FROM OLD.cancelada_en
       OR NEW.motivo_de_cancelacion IS DISTINCT FROM OLD.motivo_de_cancelacion
       OR NEW.no_show_por IS DISTINCT FROM OLD.no_show_por OR NEW.no_show_en IS DISTINCT FROM OLD.no_show_en THEN
      RAISE EXCEPTION 'el rastro de un cambio de estado no se reescribe'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_rastro_inmutable';
    END IF;
    IF OLD.estado = 'EN_CASA' AND NEW.entrada IS DISTINCT FROM OLD.entrada THEN
      RAISE EXCEPTION 'la entrada ya registrada no se mueve'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_entrada_ya_registrada';
    END IF;
  ELSE
    IF NOT ((OLD.estado = 'CONFIRMADA' AND NEW.estado IN ('EN_CASA', 'CANCELADA', 'NO_SHOW')) OR (OLD.estado = 'EN_CASA' AND NEW.estado = 'FINALIZADA')) THEN
      RAISE EXCEPTION 'transición de estado no permitida: % a %', OLD.estado, NEW.estado
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_transicion';
    END IF;
    -- En una transición solo cambia lo suyo (y, al salir antes, la salida): los datos del huésped, la entrada y la habitación se quedan.
    IF NEW.entrada IS DISTINCT FROM OLD.entrada OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.titular IS DISTINCT FROM OLD.titular
       OR NEW.telefono IS DISTINCT FROM OLD.telefono OR NEW.email IS DISTINCT FROM OLD.email OR NEW.documento_tipo IS DISTINCT FROM OLD.documento_tipo
       OR NEW.documento_numero IS DISTINCT FROM OLD.documento_numero OR NEW.adultos IS DISTINCT FROM OLD.adultos OR NEW.menores IS DISTINCT FROM OLD.menores
       OR NEW.importe_pactado IS DISTINCT FROM OLD.importe_pactado OR NEW.nota IS DISTINCT FROM OLD.nota
       OR (NEW.estado <> 'FINALIZADA' AND NEW.salida IS DISTINCT FROM OLD.salida)
       OR (NEW.estado = 'FINALIZADA' AND NEW.salida > OLD.salida) THEN
      RAISE EXCEPTION 'un cambio de estado no cambia los datos de la estadía'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_transicion_pura';
    END IF;
    IF (NEW.estado = 'EN_CASA' AND NEW.entrada_registrada_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado = 'FINALIZADA' AND NEW.salida_registrada_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado = 'CANCELADA' AND NEW.cancelada_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado = 'NO_SHOW' AND NEW.no_show_por IS DISTINCT FROM public.app_persona_id()) THEN
      RAISE EXCEPTION 'el cambio de estado lo hace la persona del contexto'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_persona_del_contexto';
    END IF;
    IF NEW.estado = 'FINALIZADA' AND (NEW.entrada_registrada_por IS DISTINCT FROM OLD.entrada_registrada_por OR NEW.entrada_registrada_en IS DISTINCT FROM OLD.entrada_registrada_en) THEN
      RAISE EXCEPTION 'el rastro de la entrada no se reescribe'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_rastro_inmutable';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- Las tablas, de la hoja a la raíz; antes, los disparadores que frenan DELETE y TRUNCATE aun al dueño de la base. Después, sus funciones.
DROP TRIGGER IF EXISTS habitacion_armado_sin_borrado ON public.habitacion_armado;
DROP TRIGGER IF EXISTS habitacion_armado_sin_truncate ON public.habitacion_armado;
DROP TABLE public.habitacion_armado;
DROP TRIGGER IF EXISTS armado_cama_sin_borrado ON public.armado_cama;
DROP TRIGGER IF EXISTS armado_cama_sin_truncate ON public.armado_cama;
DROP TABLE public.armado_cama;
DROP TRIGGER IF EXISTS cama_sin_borrado ON public.cama;
DROP TRIGGER IF EXISTS cama_sin_truncate ON public.cama;
DROP TABLE public.cama;
DROP TRIGGER IF EXISTS armado_sin_borrado ON public.armado;
DROP TRIGGER IF EXISTS armado_sin_truncate ON public.armado;
DROP TABLE public.armado;
DROP FUNCTION IF EXISTS public.armado_validar_alta();
DROP FUNCTION IF EXISTS public.armado_validar_cambio();
DROP FUNCTION IF EXISTS public.cama_validar_alta();
DROP FUNCTION IF EXISTS public.cama_validar_cambio();
DROP FUNCTION IF EXISTS public.armado_cama_validar_alta();
DROP FUNCTION IF EXISTS public.armado_cama_validar_cambio();
DROP FUNCTION IF EXISTS public.habitacion_armado_validar();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0175_armados_y_camas.sql';
  END IF;
END
$$;
