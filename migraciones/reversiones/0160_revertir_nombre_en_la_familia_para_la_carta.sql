-- 0160_revertir_nombre_en_la_familia_para_la_carta: deshace 0160_nombre_en_la_familia_para_la_carta (quita al rol público el SELECT de `miembro_de_familia.nombre_en_familia`).
--
-- NO pierde datos: solo quita un permiso de lectura. La carta pública deja de poder leer el nombre dentro de la familia (el lector de la carta dejaría de andar mientras tanto: revertir junto con el código de FAM-2).
-- No toca columnas, filas, políticas ni otros permisos.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0160_revertir_nombre_en_la_familia_para_la_carta.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'miembro_de_familia' AND column_name = 'nombre_en_familia') THEN
    REVOKE SELECT (nombre_en_familia) ON public.miembro_de_familia FROM pedernal_publico;
  END IF;
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0160_nombre_en_la_familia_para_la_carta.sql';
  END IF;
END
$$;
