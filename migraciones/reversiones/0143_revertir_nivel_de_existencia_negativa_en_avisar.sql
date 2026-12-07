-- 0143_revertir_nivel_de_existencia_negativa_en_avisar: deshace 0143 (DEC-STK-011 y DEC-STK-014): borra las filas `AVISAR` de `stock.existencia_negativa` que la migración insertó, y solo esas.
--
-- Qué reconoce como suyas: filas de empresa (sin sucursal) de `stock.existencia_negativa` en `AVISAR`, en versión 1 (nadie las cambió), cuyo `creado_en` es EXACTAMENTE el `aplicada_en` de 0143 en el registro `migracion`
-- (ambos son el `now()` de la transacción de la migración). Una fila que una persona creó o cambió después no se borra. Si 0143 no figura en el registro, frena sin borrar nada.
-- ATENCIÓN: sin esas filas, esas empresas vuelven a lo que decide el catálogo del código (`AVISAR` mientras DEC-STK-011 siga desplegado); revertir los datos sin el código no devuelve el comportamiento anterior.
--
-- `nivel_de_control` no admite borrados (disparador `nivel_de_control_sin_borrado`): este script lo apaga SOLO dentro de su transacción y lo vuelve a encender antes de terminar.
-- No la aplica el ejecutor: se corre a mano, revisada, en una sola transacción y con el rol dueño de la base (que evade RLS):
--
--     BEGIN;
--     \i migraciones/reversiones/0143_revertir_nivel_de_existencia_negativa_en_avisar.sql
--     COMMIT;
--
-- Se puede repetir sin que cambie nada. Al final borra su propia fila del registro `migracion`, para poder volver a aplicarla.

DO $$
DECLARE
  v_aplicada timestamptz;
  v_borradas bigint;
BEGIN
  IF to_regclass('public.nivel_de_control') IS NULL OR to_regclass('public.migracion') IS NULL THEN
    RAISE NOTICE 'sin nivel_de_control o sin registro de migraciones: no hay nada que revertir';
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'esta reversión necesita que el rol que la corre evade RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  SELECT m.aplicada_en INTO v_aplicada FROM public.migracion m WHERE m.nombre = '0143_nivel_de_existencia_negativa_en_avisar.sql';
  IF v_aplicada IS NULL THEN
    RAISE NOTICE '0143 no figura aplicada: no se borra nada';
    RETURN;
  END IF;

  ALTER TABLE public.nivel_de_control DISABLE TRIGGER nivel_de_control_sin_borrado;
  DELETE FROM public.nivel_de_control
   WHERE control = 'stock.existencia_negativa' AND sucursal_id IS NULL AND nivel = 'AVISAR'
     AND version = 1 AND creado_en = v_aplicada;
  GET DIAGNOSTICS v_borradas = ROW_COUNT;
  ALTER TABLE public.nivel_de_control ENABLE TRIGGER nivel_de_control_sin_borrado;
  RAISE NOTICE 'existencia negativa en AVISAR: % fila(s) de 0143 borradas', v_borradas;

  -- Sin esta fila, la migración figuraría aplicada y el ejecutor no volvería a correrla (el nombre lleva el «.sql», como lo guarda el registro).
  DELETE FROM public.migracion WHERE nombre = '0143_nivel_de_existencia_negativa_en_avisar.sql';
END
$$;
