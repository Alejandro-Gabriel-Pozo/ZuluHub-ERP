-- 0236_revertir_respuesta_sin_envio: vuelve a exigir el envío para aceptar o rechazar un presupuesto (como en 0218).
-- FRENA (55000) si ya hay respuestas registradas sin envío: la restricción anterior no las admite y no se descartan sin decisión del dueño.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Repetirla ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0236_revertir_respuesta_sin_envio.sql
--     COMMIT;
--
-- Borra solo la fila de esta migración del registro `migracion`.
DO $$
DECLARE
  v_sin_envio bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = to_regprocedure('public.presupuesto_validar_cambio()') AND prosrc LIKE '%presupuesto_respuesta_sin_envio%') THEN
    RAISE EXCEPTION '0236 no está aplicada' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.presupuesto IN ACCESS EXCLUSIVE MODE;
  SELECT count(*) INTO v_sin_envio FROM public.presupuesto WHERE respondido_en IS NOT NULL AND enviado_en IS NULL;
  IF v_sin_envio > 0 THEN
    RAISE EXCEPTION 'hay % respuestas registradas sin envío: no se revierte sin decisión del dueño', v_sin_envio USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE public.presupuesto DROP CONSTRAINT presupuesto_envio_ck;
ALTER TABLE public.presupuesto ADD CONSTRAINT presupuesto_envio_ck CHECK (
  (enviado_en IS NULL) = (enviado_por IS NULL)
  AND (estado NOT IN ('ENVIADO', 'ACEPTADO', 'RECHAZADO') OR enviado_en IS NOT NULL)
  AND (estado <> 'BORRADOR' OR enviado_en IS NULL)
);

CREATE OR REPLACE FUNCTION presupuesto_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.numero IS DISTINCT FROM OLD.numero OR NEW.huella IS DISTINCT FROM OLD.huella OR NEW.reemplaza_a IS DISTINCT FROM OLD.reemplaza_a
     OR NEW.creado_por IS DISTINCT FROM OLD.creado_por OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'la identidad de un presupuesto no cambia' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_identidad_inmutable';
  END IF;
  IF NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'cada cambio sube la versión en uno' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_version_correlativa';
  END IF;
  IF OLD.estado IN ('RECHAZADO', 'ANULADO') THEN
    RAISE EXCEPTION 'un presupuesto rechazado o anulado no cambia' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_final';
  END IF;
  IF NEW.estado = OLD.estado THEN
    -- Editar el contenido: solo en BORRADOR, y siempre con una revisión nueva.
    IF OLD.estado <> 'BORRADOR' THEN
      RAISE EXCEPTION 'un presupuesto enviado no se edita: se hace otro que lo reemplace' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_solo_borrador_se_edita';
    END IF;
    IF NEW.revision <> OLD.revision + 1 THEN
      RAISE EXCEPTION 'editar sube la revisión en uno' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_revision_correlativa';
    END IF;
    PERFORM 1 FROM public.parte_rol r WHERE r.empresa_id = NEW.empresa_id AND r.parte_id = NEW.parte_id AND r.rol = 'CUSTOMER' AND r.activo FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'un presupuesto se le hace a un cliente de la empresa' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_cliente';
    END IF;
  ELSE
    IF NOT (
      (OLD.estado = 'BORRADOR' AND NEW.estado IN ('ENVIADO', 'ANULADO'))
      OR (OLD.estado = 'ENVIADO' AND NEW.estado IN ('ACEPTADO', 'RECHAZADO', 'ANULADO'))
      OR (OLD.estado = 'ACEPTADO' AND NEW.estado = 'ANULADO')
    ) THEN
      RAISE EXCEPTION 'transición de estado no permitida' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_transicion';
    END IF;
    IF NEW.parte_id IS DISTINCT FROM OLD.parte_id OR NEW.modo_de_precio IS DISTINCT FROM OLD.modo_de_precio OR NEW.total IS DISTINCT FROM OLD.total
       OR NEW.validez_hasta IS DISTINCT FROM OLD.validez_hasta OR NEW.revision IS DISTINCT FROM OLD.revision
       OR NEW.titulo IS DISTINCT FROM OLD.titulo OR NEW.subtitulo IS DISTINCT FROM OLD.subtitulo OR NEW.destinatario IS DISTINCT FROM OLD.destinatario
       OR NEW.servicio_desde IS DISTINCT FROM OLD.servicio_desde OR NEW.servicio_hasta IS DISTINCT FROM OLD.servicio_hasta THEN
      RAISE EXCEPTION 'cambiar de estado no cambia el contenido' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_estado_sin_contenido';
    END IF;
    IF (NEW.estado = 'ENVIADO' AND NEW.enviado_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado IN ('ACEPTADO', 'RECHAZADO') AND NEW.respondido_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado = 'ANULADO' AND NEW.anulado_por IS DISTINCT FROM public.app_persona_id()) THEN
      RAISE EXCEPTION 'la marca es de la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_marca_de_persona';
    END IF;
    -- Las marcas de etapas anteriores no se reescriben.
    IF (OLD.enviado_en IS NOT NULL AND (NEW.enviado_en IS DISTINCT FROM OLD.enviado_en OR NEW.enviado_por IS DISTINCT FROM OLD.enviado_por))
       OR (OLD.respondido_en IS NOT NULL AND (NEW.respondido_en IS DISTINCT FROM OLD.respondido_en OR NEW.respondido_por IS DISTINCT FROM OLD.respondido_por)) THEN
      RAISE EXCEPTION 'un envío o una respuesta ya registrados no se reescriben' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_marca_inmutable';
    END IF;
  END IF;
  NEW.actualizado_en := now();
  RETURN NEW;
END
$$;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0236_respuesta_sin_envio.sql';
  END IF;
END
$$;
