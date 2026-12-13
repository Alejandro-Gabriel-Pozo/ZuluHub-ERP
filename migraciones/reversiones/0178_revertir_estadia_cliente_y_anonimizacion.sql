-- 0178_revertir_estadia_cliente_y_anonimizacion: quita el vínculo de la estadía con un cliente y la marca de anonimización; el disparador de cambio vuelve al cuerpo de 0175.
-- FRENA (55000) si alguna estadía tiene `parte_id` o `anonimizada_en`: son el rastro de a qué cliente pertenece una estadía y de que sus datos personales se vaciaron, y no se descartan sin decisión del dueño (avisarle antes
-- de correrla). Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas y la reversión pasaría con datos). Repetirla con la migración ya revertida avisa (55000)
-- y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0178_revertir_estadia_cliente_y_anonimizacion.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0178 del registro `migracion` para poder volver a aplicarla.
DO
$$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'estadia' AND column_name = 'parte_id'
  ) THEN
    RAISE EXCEPTION '0178 ya está revertida: no hay nada que revertir'
      USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.estadia WHERE parte_id IS NOT NULL OR anonimizada_en IS NOT NULL) THEN
    RAISE EXCEPTION 'hay estadías vinculadas a un cliente o anonimizadas: no se revierte sin decisión del dueño'
      USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION estadia_validar_cambio() RETURNS trigger LANGUAGE plpgsql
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
       OR NEW.armado_id IS DISTINCT FROM OLD.armado_id OR NEW.cama_id IS DISTINCT FROM OLD.cama_id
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

DROP TRIGGER IF EXISTS estadia_cliente_vivo ON estadia;
DROP FUNCTION IF EXISTS estadia_verificar_cliente_vivo();
DROP INDEX IF EXISTS estadia_parte_idx;
ALTER TABLE estadia DROP CONSTRAINT IF EXISTS estadia_anonimizada_ck;
ALTER TABLE estadia DROP CONSTRAINT IF EXISTS estadia_parte_fkey;
ALTER TABLE estadia DROP COLUMN IF EXISTS anonimizada_en;
ALTER TABLE estadia DROP COLUMN IF EXISTS parte_id;

DO
$$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0178_estadia_cliente_y_anonimizacion.sql';
  END IF;
END
$$;
