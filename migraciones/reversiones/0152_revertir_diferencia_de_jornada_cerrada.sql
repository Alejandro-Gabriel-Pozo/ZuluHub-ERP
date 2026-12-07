-- 0152_revertir_diferencia_de_jornada_cerrada: deshace 0152_diferencia_de_jornada_cerrada (PR-CAJ-8a).
--
-- FRENA SIEMPRE si `diferencia_de_jornada_cerrada` tiene filas: son correcciones de dinero de jornadas cerradas y «no se borra, se anula»; la base anterior no tiene dónde guardarlas. No hay
-- confirmación que lo salte: con filas, se anula cada una con otra de signo contrario (o se resuelve con el dueño) antes de pensar en revertir. AVISAR AL DUEÑO.
-- Sin filas, borra el disparador, la función, la tabla y la restricción `NOT VALID` de `movimiento_caja` (la vía vieja `corrige_jornada` vuelve a admitir filas nuevas). No usa CASCADE.
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0152_revertir_diferencia_de_jornada_cerrada.sql
--     COMMIT;
--
-- Se puede repetir sin que cambie nada. Solo borra su propia fila del registro `migracion`.

DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.diferencia_de_jornada_cerrada') IS NOT NULL THEN
    SELECT count(*) INTO v_filas FROM public.diferencia_de_jornada_cerrada;
  END IF;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay % diferencias de jornada cerrada registradas: no se borran (son correcciones de dinero); avisar al dueño', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE IF EXISTS movimiento_caja DROP CONSTRAINT IF EXISTS movimiento_caja_sin_corrige_jornada_ck;
DROP TRIGGER IF EXISTS diferencia_de_jornada_cerrada_alta ON diferencia_de_jornada_cerrada;
DROP TABLE IF EXISTS diferencia_de_jornada_cerrada;
DROP FUNCTION IF EXISTS diferencia_de_jornada_cerrada_validar_alta();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0152_diferencia_de_jornada_cerrada.sql';
  END IF;
END
$$;
