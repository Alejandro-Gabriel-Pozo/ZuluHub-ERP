-- 0129_revertir_rubros_de_gasto_e_imputacion: deshace 0129 (rubros de gasto, naturaleza y período del comprobante, rubro del renglón e imputación por sucursal) y devuelve `cp_nivel_ck` a sus cuatro valores.
--
-- FRENA (55000, sin confirmación que lo salte) si hay algún rubro de gasto, alguna imputación, algún comprobante GASTO o algún renglón con rubro: es el registro de gastos y no se pierde en silencio. Si solo hay
-- datos de `periodo` (un mes cargado a mano) los borra: avisar al dueño antes. No usa CASCADE. Se corre a mano, revisada, en una sola transacción y con el rol dueño de la base (que evade RLS):
--
--     BEGIN;
--     \i migraciones/reversiones/0129_revertir_rubros_de_gasto_e_imputacion.sql
--     COMMIT;
--
-- Revertir el código y la base juntos. Se puede repetir sin que cambie nada. Solo borra su propia fila del registro `migracion`.

DO $$
DECLARE
  v_gastos bigint := 0;
  v_rubros bigint := 0;
  v_imputaciones bigint := 0;
  v_renglones bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name = 'naturaleza') THEN
    SELECT count(*) INTO v_gastos FROM public.comprobante_de_proveedor WHERE naturaleza = 'GASTO' OR nivel = 'GASTO';
  END IF;
  IF to_regclass('public.rubro_de_gasto') IS NOT NULL THEN
    SELECT count(*) INTO v_rubros FROM public.rubro_de_gasto;
  END IF;
  IF to_regclass('public.imputacion_de_comprobante') IS NOT NULL THEN
    SELECT count(*) INTO v_imputaciones FROM public.imputacion_de_comprobante;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'linea_de_comprobante' AND column_name = 'concepto_id') THEN
    SELECT count(*) INTO v_renglones FROM public.linea_de_comprobante WHERE concepto_id IS NOT NULL;
  END IF;
  IF v_gastos + v_rubros + v_imputaciones + v_renglones > 0 THEN
    RAISE EXCEPTION 'hay % gastos, % rubros, % imputaciones y % renglones con rubro: esta reversión los borraría; avisar al dueño y decidir con respaldo, fuera de esta reversión',
      v_gastos, v_rubros, v_imputaciones, v_renglones USING ERRCODE = '55000';
  END IF;
END
$$;

-- Hijas primero (los disparadores de una tabla se van con ella).
DROP TABLE IF EXISTS imputacion_de_comprobante;

DROP TRIGGER IF EXISTS comprobante_gasto_coherente ON comprobante_de_proveedor;
DROP TRIGGER IF EXISTS linea_de_comprobante_gasto_coherente ON linea_de_comprobante;
DROP TRIGGER IF EXISTS linea_de_comprobante_rubro ON linea_de_comprobante;
DROP FUNCTION IF EXISTS compras_gasto_coherente();
DROP FUNCTION IF EXISTS imputacion_de_comprobante_suma_cien();
DROP FUNCTION IF EXISTS linea_de_comprobante_rubro_activo();

DROP INDEX IF EXISTS linea_de_comprobante_concepto_ix;
ALTER TABLE IF EXISTS linea_de_comprobante DROP CONSTRAINT IF EXISTS linea_de_comprobante_concepto_ck;
ALTER TABLE IF EXISTS linea_de_comprobante DROP CONSTRAINT IF EXISTS linea_de_comprobante_concepto_fkey;
ALTER TABLE IF EXISTS linea_de_comprobante DROP COLUMN IF EXISTS concepto_id;

ALTER TABLE IF EXISTS comprobante_de_proveedor DROP CONSTRAINT IF EXISTS cp_gasto_completo_ck;
ALTER TABLE IF EXISTS comprobante_de_proveedor DROP CONSTRAINT IF EXISTS cp_naturaleza_nivel_ck;
ALTER TABLE IF EXISTS comprobante_de_proveedor DROP CONSTRAINT IF EXISTS cp_nivel_gasto_ck;
ALTER TABLE IF EXISTS comprobante_de_proveedor DROP CONSTRAINT IF EXISTS cp_nivel_ck;
ALTER TABLE IF EXISTS comprobante_de_proveedor ADD CONSTRAINT cp_nivel_ck
  CHECK (nivel IN ('COMPRA_SIMPLE', 'CON_COMPROBANTE', 'RECEPCION_SEPARADA', 'TRES_VIAS'));
ALTER TABLE IF EXISTS comprobante_de_proveedor DROP COLUMN IF EXISTS periodo;
ALTER TABLE IF EXISTS comprobante_de_proveedor DROP COLUMN IF EXISTS naturaleza;

DROP TABLE IF EXISTS rubro_de_gasto;
DROP FUNCTION IF EXISTS rubro_de_gasto_validar();

-- Sin esta fila, la migración figuraría aplicada y el ejecutor no volvería a correrla (el nombre lleva el «.sql», como lo guarda el registro).
DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0129_rubros_de_gasto_e_imputacion.sql';
  END IF;
END
$$;
