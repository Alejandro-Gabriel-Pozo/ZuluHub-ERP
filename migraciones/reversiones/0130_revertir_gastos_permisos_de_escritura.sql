-- 0130_revertir_gastos_permisos_de_escritura: deshace 0130 (quita al rol de la aplicación el permiso de escribir la naturaleza y el período del comprobante, el rubro del renglón y la imputación por sucursal).
--
-- FRENA (55000, sin confirmación que lo salte) si ya hay algún gasto o alguna imputación: con gastos cargados, quitar el permiso dejaría al código de GS-2 sin poder escribir lo que ya usa. No borra ningún dato. Se corre a mano,
-- revisada, en una sola transacción y con el rol dueño de la base (que evade RLS):
--
--     BEGIN;
--     \i migraciones/reversiones/0130_revertir_gastos_permisos_de_escritura.sql
--     COMMIT;
--
-- Revertir el código y la base juntos. Se puede repetir sin que cambie nada. Solo borra su propia fila del registro `migracion`.

DO $$
DECLARE
  v_gastos bigint := 0;
  v_imputaciones bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name = 'naturaleza') THEN
    SELECT count(*) INTO v_gastos FROM public.comprobante_de_proveedor WHERE naturaleza = 'GASTO' OR nivel = 'GASTO';
  END IF;
  IF to_regclass('public.imputacion_de_comprobante') IS NOT NULL THEN
    SELECT count(*) INTO v_imputaciones FROM public.imputacion_de_comprobante;
  END IF;
  IF v_gastos + v_imputaciones > 0 THEN
    RAISE EXCEPTION 'hay % gastos y % imputaciones: quitar el permiso de escritura los dejaría sin el código que los usa; avisar al dueño y decidir fuera de esta reversión', v_gastos, v_imputaciones USING ERRCODE = '55000';
  END IF;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name = 'naturaleza') THEN
    REVOKE INSERT (naturaleza, periodo) ON public.comprobante_de_proveedor FROM pedernal_app;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'linea_de_comprobante' AND column_name = 'concepto_id') THEN
    REVOKE INSERT (concepto_id) ON public.linea_de_comprobante FROM pedernal_app;
  END IF;
  IF to_regclass('public.imputacion_de_comprobante') IS NOT NULL THEN
    REVOKE INSERT (empresa_id, comprobante_id, numero, sucursal_id, porcentaje) ON public.imputacion_de_comprobante FROM pedernal_app;
  END IF;
END
$$;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0130_gastos_permisos_de_escritura.sql';
  END IF;
END
$$;
