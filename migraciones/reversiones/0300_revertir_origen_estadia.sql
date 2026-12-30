-- 0300_revertir_origen_estadia: repone la lista de orígenes de 0029 (sin `ESTADIA` ni `REEMISION_DE_ESTADIA`). FRENA (55000) si ya hay facturas de estadía: la lista vieja las dejaría inválidas y no se borran.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Repetirla ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0300_revertir_origen_estadia.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion`.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'comprobante_origen_tipo_ck' AND conrelid = to_regclass('public.comprobante') AND pg_get_constraintdef(oid) LIKE '%ESTADIA%') IS NULL THEN
    RAISE EXCEPTION '0300 no está aplicada' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.comprobante IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.comprobante WHERE origen_tipo IN ('ESTADIA', 'REEMISION_DE_ESTADIA')) THEN
    RAISE EXCEPTION 'hay facturas de estadía: no se puede revertir' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE public.comprobante DROP CONSTRAINT comprobante_origen_tipo_ck;
ALTER TABLE public.comprobante ADD CONSTRAINT comprobante_origen_tipo_ck CHECK (origen_tipo IN
  ('MANUAL', 'EJEMPLAR_DE_TICKET', 'REEMISION_DE_TICKET', 'PROPINA_DE_TICKET', 'CORRECCION_DE_TICKET', 'SUSCRIPCION'));

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0300_origen_estadia.sql';
  END IF;
END
$$;
