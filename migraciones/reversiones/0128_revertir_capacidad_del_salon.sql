-- 0128_revertir_capacidad_del_salon: quita la capacidad operativa del salón. FRENA (no cambia nada) si hay datos que se perderían: alguna mesa con sillas cargadas, alguna ocupación de mesa o alguna unión
-- con sus sillas y comensales. Sin datos, quita las columnas nuevas de `union_de_mesas` y `mesa` y la tabla `ocupacion_de_mesa` con su función. Revertir el código y la base juntos. Se corre a mano, revisada, en una sola
-- transacción. No usa CASCADE. Se puede repetir. Borra la fila de 0128 del registro `migracion`. Avisar al dueño antes de revertir con datos.
--
--     BEGIN;
--     \i migraciones/reversiones/0128_revertir_capacidad_del_salon.sql
--     COMMIT;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'ocupacion_de_mesa') THEN
    IF EXISTS (SELECT 1 FROM public.ocupacion_de_mesa) THEN
      RAISE EXCEPTION 'hay ocupaciones de mesa guardadas: revertir borraría los comensales registrados' USING ERRCODE = '55000';
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'mesa' AND column_name = 'sillas') THEN
    IF EXISTS (SELECT 1 FROM public.mesa WHERE sillas IS NOT NULL) THEN
      RAISE EXCEPTION 'hay mesas con sillas cargadas: revertir borraría ese dato' USING ERRCODE = '55000';
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'union_de_mesas' AND column_name = 'sillas_sumadas') THEN
    IF EXISTS (SELECT 1 FROM public.union_de_mesas WHERE sillas_sumadas IS NOT NULL) THEN
      RAISE EXCEPTION 'hay uniones con sus sillas y comensales: revertir borraría ese dato' USING ERRCODE = '55000';
    END IF;
  END IF;
END
$$;

ALTER TABLE union_de_mesas DROP CONSTRAINT IF EXISTS union_capacidad_ck;
ALTER TABLE union_de_mesas
  DROP COLUMN IF EXISTS sillas_sumadas,
  DROP COLUMN IF EXISTS comensales_sumados,
  DROP COLUMN IF EXISTS sillas_resultantes,
  DROP COLUMN IF EXISTS comensales_resultantes;

DROP TABLE IF EXISTS ocupacion_de_mesa;
DROP FUNCTION IF EXISTS ocupacion_validar();

ALTER TABLE mesa DROP CONSTRAINT IF EXISTS mesa_sillas_ck;
ALTER TABLE mesa DROP COLUMN IF EXISTS sillas;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0128_capacidad_del_salon.sql';
  END IF;
END
$$;
