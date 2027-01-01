-- Reversión de 0420. FRENA (55000) si hay algún recurso por franja. Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso no vería las filas de las empresas).
-- Repetirla ya revertida avisa (55000) y no cambia nada. Borra solo la fila de 0420 del registro `migracion`.
DO $reversion$
BEGIN
  IF to_regclass('public.recurso_de_agenda') IS NULL THEN
    RAISE EXCEPTION '0420 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.recurso, public.categoria_del_recurso, public.habitacion_armado, public.bloqueo, public.estadia, public.ocupacion_de_agenda, public.recurso_de_agenda IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.recurso WHERE modelo <> 'NOCHE') OR EXISTS (SELECT 1 FROM public.recurso_de_agenda) THEN
    RAISE EXCEPTION 'hay recursos por franja: 0420 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;

  DROP TRIGGER categoria_del_recurso_solo_noches ON public.categoria_del_recurso;
  DROP TRIGGER habitacion_armado_solo_noches ON public.habitacion_armado;
  DROP TRIGGER bloqueo_solo_noches ON public.bloqueo;
  DROP TRIGGER estadia_solo_noches ON public.estadia;
  DROP TRIGGER ocupacion_solo_noches ON public.ocupacion_de_agenda;
  DROP FUNCTION public.recurso_exige_noche();

  -- El cuerpo de 0168, tal cual.
  CREATE OR REPLACE FUNCTION public.recurso_verificar_tipo() RETURNS trigger LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp AS
  $f$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.categoria_del_recurso a
     WHERE a.recurso_id = NEW.id AND a.empresa_id = NEW.empresa_id AND a.vigente_desde <= NEW.activo_desde
  ) THEN
    RAISE EXCEPTION 'una habitación no existe sin su tipo vigente desde el día de alta'
      USING ERRCODE = '23514', CONSTRAINT = 'recurso_con_tipo';
  END IF;
  RETURN NULL;
END
$f$;

  DROP TABLE public.recurso_de_agenda;
  DROP FUNCTION public.recurso_de_agenda_validar();
  REVOKE INSERT (modelo) ON public.recurso FROM pedernal_app;
  DROP INDEX public.recurso_nombre_uk;
  CREATE UNIQUE INDEX recurso_nombre_uk ON public.recurso (empresa_id, sucursal_id, nombre COLLATE sucursal_nombre_ci);
  ALTER TABLE public.recurso DROP CONSTRAINT recurso_modelo_ck;
  ALTER TABLE public.recurso ADD CONSTRAINT recurso_modelo_ck CHECK (modelo IN ('NOCHE'));
  DELETE FROM public.migracion WHERE nombre = '0420_recursos_de_agenda.sql';
END
$reversion$;
