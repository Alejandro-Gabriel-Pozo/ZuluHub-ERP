-- 0217_revertir_alicuota_en_materia_prima_e_insumo: deshace 0217: `producto_clase_sin_venta_ck` vuelve a la forma de 0025 (una clase que no vende no tiene alícuota).
-- ENDURECE el control: FRENA (55000) si ya hay materias primas o insumos con alícuota; hay que decidir qué se hace con esos datos antes de revertir. No toca ninguna fila. Se corre a mano, revisada, en una transacción:
--
--     BEGIN;
--     \i migraciones/reversiones/0217_revertir_alicuota_en_materia_prima_e_insumo.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_filas bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_filas FROM public.producto WHERE clase_de_uso IN ('MATERIA_PRIMA', 'INSUMO') AND alicuota_iva IS NOT NULL;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay % materias primas o insumos con alícuota: decidir qué se hace con ese dato antes de revertir', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE public.producto
  DROP CONSTRAINT IF EXISTS producto_clase_sin_venta_ck,
  ADD CONSTRAINT producto_clase_sin_venta_ck CHECK (
    clase_de_uso IN ('VENDIBLE', 'REVENTA')
    OR (alicuota_iva IS NULL AND seccion_de_carta_id IS NULL AND nombre_de_cocina IS NULL AND descripcion_en_carta IS NULL));

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0217_alicuota_en_materia_prima_e_insumo.sql';
  END IF;
END
$$;
