-- 0155_revertir_tope_de_consumidor_final_v2: deshace la parte de 0155_tope_de_consumidor_final_v2 que se puede deshacer (PR-VFCP-TOPE-V2).
--
-- La tabla es de SOLO INSERCIÓN: la fila de la versión 2 NO se borra. Si existe, este script FRENA y no cambia nada. Para dejar de aplicarla, un ADMIN de plataforma con segundo factor la ANULA desde la consola
-- (`tope_de_consumidor_final.cargar` con `anulaA = 2`): la fila espejo hace que la v1 vuelva a regir. La restricción `origen_ck` relajada es inofensiva (las cargas de una persona siguen exigiendo quién y por qué).
-- Solo si la fila 2 no existe (la migración no llegó a sembrarla), restaura `origen_ck` a «solo el número 1 puede no tener quién ni motivo». Para borrar la tabla entera hay que revertir 0153 (que frena si hay cargas de una persona).
-- Este script NO lo aplica el ejecutor de migraciones: se corre a mano, revisado, en una sola transacción y con el rol dueño de la base. AVISAR AL DUEÑO antes de correrlo en una base con clientes.
--
--     BEGIN;
--     \i migraciones/reversiones/0155_revertir_tope_de_consumidor_final_v2.sql
--     COMMIT;
--
-- Se puede repetir sin que cambie nada. Solo borra su propia fila del registro `migracion`.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.tope_de_consumidor_final') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.tope_de_consumidor_final WHERE numero = 2) THEN
      RAISE EXCEPTION 'la versión 2 del tope existe y la tabla es de solo inserción: no se borra; anularla con la fila espejo desde la consola (anulaA = 2); avisar al dueño' USING ERRCODE = '55000';
    END IF;
    ALTER TABLE public.tope_de_consumidor_final DROP CONSTRAINT IF EXISTS tope_de_consumidor_final_origen_ck;
    ALTER TABLE public.tope_de_consumidor_final ADD CONSTRAINT tope_de_consumidor_final_origen_ck CHECK (
      (numero = 1 AND cargado_por IS NULL AND motivo IS NULL)
      OR (cargado_por IS NOT NULL AND cargado_por <> '' AND motivo IS NOT NULL)
    );
  END IF;
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0155_tope_de_consumidor_final_v2.sql';
  END IF;
END
$$;
