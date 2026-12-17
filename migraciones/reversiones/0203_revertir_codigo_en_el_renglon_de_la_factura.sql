-- 0203_revertir_codigo_en_el_renglon_de_la_factura: deshace la migración 0203 (la columna `comprobante_linea.codigo`).
--
-- FALLA CERRADO, SIN BORRAR, si ya hay renglones con código: es un dato congelado de un registro fiscal y quitarlo no se hace sin que el dueño lo decida (avisar al dueño y
-- resolver con él antes; este script no se fuerza). Con la columna sin ningún valor no se pierde nada. Ojo con el código: `comprobante_linea.codigo` la escribe el repositorio
-- de fiscal; sin la columna, emitir falla, así que conviene bajar primero ese código.
--
-- Este script NO lo aplica el ejecutor de migraciones (que solo toma los archivos `NNNN_nombre.sql` de la carpeta `migraciones/`): se corre a mano, revisado, en una sola
-- transacción y con el rol dueño de la base (que evade RLS, o el conteo de abajo no vería nada):
--
--     BEGIN;
--     \i migraciones/reversiones/0203_revertir_codigo_en_el_renglon_de_la_factura.sql
--     COMMIT;
--
-- Deja `comprobante_linea` como estaba después de 0194. No usa CASCADE. Solo borra su propia fila del registro `migracion`, para que la migración se pueda volver a aplicar.
-- Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_con_codigo bigint := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada'
      USING ERRCODE = '55000';
  END IF;

  -- Con la columna ya borrada (una repetición) no hay renglones con código que contar.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'comprobante_linea' AND column_name = 'codigo'
  ) THEN
    EXECUTE 'SELECT count(*) FROM public.comprobante_linea WHERE codigo IS NOT NULL' INTO v_con_codigo;
  END IF;
  IF v_con_codigo > 0 THEN
    RAISE EXCEPTION 'hay % renglones de comprobante con código: la reversión no los borra (son registros fiscales); avisar al dueño', v_con_codigo
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- El privilegio de la columna y su restricción caen con ella.
ALTER TABLE comprobante_linea DROP COLUMN IF EXISTS codigo;

-- Sin esta fila, la migración figuraría aplicada y el ejecutor no volvería a correrla.
DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0203_codigo_en_el_renglon_de_la_factura.sql';
  END IF;
END
$$;
