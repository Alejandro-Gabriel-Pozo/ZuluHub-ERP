-- 0511_revertir_agencia_en_reservas: quita las tablas de 0511_agencia_en_reservas. FRENA (55000) si tienen filas: no se descartan sin decisión del dueño. Una sola transacción, con un rol que evada RLS. Sin CASCADE.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.liquidacion_de_agencia') IS NOT NULL THEN
    RAISE EXCEPTION 'primero hay que revertir 0512_liquidaciones_de_agencia' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.agencia_en_reserva') IS NULL THEN
    RAISE EXCEPTION '0511_agencia_en_reservas no está aplicada (agencia_en_reserva no existe)' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.agencia_en_reserva IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.agencia_en_reserva) THEN
    RAISE EXCEPTION 'hay filas en agencia_en_reserva: 0511_agencia_en_reservas no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE public.agencia_en_reserva;
DROP FUNCTION public.agencia_asignacion_validar();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0511_agencia_en_reservas.sql';
  END IF;
END
$$;
