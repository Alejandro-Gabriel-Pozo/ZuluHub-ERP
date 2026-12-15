-- 0170_revertir_cambio_de_clase_vendible_reventa: deshace 0170_cambio_de_clase_vendible_reventa: la clase vuelve a ser inmutable (cuerpo de `producto_validar` de 0025), se quita el UPDATE de `clase_de_uso`
-- a `pedernal_app` y se borra `producto_clase_atada`. Solo ESTRECHA: no toca datos. Los productos cuya clase ya cambió quedan con la clase nueva (no se revierte un hecho; sería reescribir el pasado).
-- Avisar al dueño antes de correrlo: sin 0170 la pantalla «Cambiar clase» deja de funcionar y falla cerrada.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0170_revertir_cambio_de_clase_vendible_reventa.sql
--     COMMIT;
--
-- Borra su propia fila del registro `migracion` para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base' USING ERRCODE = '42501';
  END IF;
END
$$;

REVOKE UPDATE (clase_de_uso) ON producto FROM pedernal_app;

-- El cuerpo de 0025 (la clase no cambia nunca).
CREATE OR REPLACE FUNCTION producto_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_factor_venta bigint;
  v_factor_base bigint;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.clase_de_uso IS DISTINCT FROM OLD.clase_de_uso THEN
      RAISE EXCEPTION 'la clase de un producto no cambia después del alta'
        USING ERRCODE = '23514', CONSTRAINT = 'producto_clase_de_uso_inmutable';
    END IF;
    IF NEW.unidad_base_id IS DISTINCT FROM OLD.unidad_base_id OR NEW.dimension IS DISTINCT FROM OLD.dimension THEN
      RAISE EXCEPTION 'la unidad base de un producto no cambia después del alta'
        USING ERRCODE = '23514', CONSTRAINT = 'producto_unidad_inmutable';
    END IF;
    IF NEW.tipo IS DISTINCT FROM OLD.tipo OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'el tipo, la empresa y el id de un producto no cambian'
        USING ERRCODE = '23514', CONSTRAINT = 'producto_identidad_inmutable';
    END IF;
  END IF;
  -- El paso, llevado a la unidad base, tiene que caber exacto en 4 decimales: así toda cantidad válida convierte exacta (162, 166).
  SELECT factor_a_base INTO v_factor_venta FROM public.unidad_de_medida WHERE id = NEW.unidad_de_venta_id;
  SELECT factor_a_base INTO v_factor_base FROM public.unidad_de_medida WHERE id = NEW.unidad_base_id;
  IF v_factor_venta IS NOT NULL AND v_factor_base IS NOT NULL THEN
    -- `paso_minimo * 10000` es entero (4 decimales): el paso en base es `paso * v_factor_venta / v_factor_base`.
    IF ((NEW.paso_minimo * 10000) * v_factor_venta) % v_factor_base <> 0
       OR NEW.paso_minimo * v_factor_venta / v_factor_base >= 100000000000000 THEN
      RAISE EXCEPTION 'el paso mínimo no se puede llevar exacto a la unidad base con 4 decimales'
        USING ERRCODE = '23514', CONSTRAINT = 'producto_paso_no_exacto';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

DROP FUNCTION IF EXISTS producto_clase_atada(uuid, uuid);   -- (lleva su REVOKE y su GRANT)

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0170_cambio_de_clase_vendible_reventa.sql';
  END IF;
END
$$;
