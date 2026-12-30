-- 0291_revertir_nombre_para_mostrar: quita la columna (con su privilegio), su restricción, la política y el disparador. FRENA (55000) si hay algún nombre cargado: no se borra. El historial de `auditoria_empresa` queda.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Repetirla ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0291_revertir_nombre_para_mostrar.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion`.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.membresia') AND attname = 'nombre_para_mostrar' AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION '0291 no está aplicada' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.membresia IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.membresia WHERE nombre_para_mostrar IS NOT NULL) THEN
    RAISE EXCEPTION 'hay nombres para mostrar cargados: no se puede revertir' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP POLICY membresia_app_nombre_del_gerente ON public.membresia;
DROP TRIGGER membresia_nombre_para_mostrar_auditoria ON public.membresia;
DROP FUNCTION public.membresia_nombre_para_mostrar_auditar();
ALTER TABLE public.membresia DROP COLUMN nombre_para_mostrar;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0291_nombre_para_mostrar.sql';
  END IF;
END
$$;
