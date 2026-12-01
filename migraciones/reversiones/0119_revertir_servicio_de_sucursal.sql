-- 0119_revertir_servicio_de_sucursal: quita el servicio de la sucursal y las columnas `servicio_id` de la cuenta y el ticket, como estaban en 0118. FRENA (55000) si hay algún servicio: la tabla es de solo
-- inserción (un servicio no se borra) y su historial no se descarta sin decisión del dueño (avisarle antes de correrla). Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el
-- conteo no vería las filas de las empresas y la reversión pasaría con datos). Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0119_revertir_servicio_de_sucursal.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0119 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_servicios bigint := 0;
  v_cuentas bigint := 0;
  v_tickets bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.servicio_de_sucursal') IS NULL THEN
    RAISE EXCEPTION '0119 no está aplicada (servicio_de_sucursal no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_servicios FROM public.servicio_de_sucursal;
  IF v_servicios > 0 THEN
    RAISE EXCEPTION 'hay % servicios de sucursal: no se revierte sin decisión del dueño', v_servicios USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_cuentas FROM public.cuenta_consumo WHERE servicio_id IS NOT NULL;
  SELECT count(*) INTO v_tickets FROM public.ticket WHERE servicio_id IS NOT NULL;
  IF v_cuentas > 0 OR v_tickets > 0 THEN
    RAISE EXCEPTION 'hay cuentas o tickets con servicio (% y %): no se revierte', v_cuentas, v_tickets USING ERRCODE = '55000';
  END IF;
END
$$;

DROP INDEX IF EXISTS public.ticket_del_servicio_idx;
DROP INDEX IF EXISTS public.cuenta_del_servicio_idx;
ALTER TABLE public.ticket DROP CONSTRAINT IF EXISTS ticket_servicio_fkey;
ALTER TABLE public.ticket DROP COLUMN IF EXISTS servicio_id;
ALTER TABLE public.cuenta_consumo DROP CONSTRAINT IF EXISTS cuenta_servicio_fkey;
ALTER TABLE public.cuenta_consumo DROP COLUMN IF EXISTS servicio_id;

-- La tabla se quita con sus disparadores (los de DELETE y TRUNCATE frenan al dueño: se sueltan antes) y después sus funciones.
DROP TRIGGER IF EXISTS servicio_sin_borrar ON public.servicio_de_sucursal;
DROP TRIGGER IF EXISTS servicio_sin_truncate ON public.servicio_de_sucursal;
DROP TABLE public.servicio_de_sucursal;
DROP FUNCTION IF EXISTS public.servicio_validar_alta();
DROP FUNCTION IF EXISTS public.servicio_validar_cambio();
DROP FUNCTION IF EXISTS public.servicio_cierre_sin_mesas();
DROP FUNCTION IF EXISTS public.servicio_no_se_borra();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0119_servicio_de_sucursal.sql';
  END IF;
END
$$;
