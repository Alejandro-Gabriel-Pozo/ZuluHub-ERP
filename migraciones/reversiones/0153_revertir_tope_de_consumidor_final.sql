-- 0153_revertir_tope_de_consumidor_final: deshace 0153_tope_de_consumidor_final (PR-VFCP-TOPE-CF).
--
-- FRENA si `tope_de_consumidor_final` tiene filas que cargó una persona (`cargado_por` no nulo, incluidas las anulaciones): son decisiones de la plataforma con su quién y su motivo, y «no se borra, se anula».
-- La fila sembrada (la versión 1, sin persona) NO cuenta: se borra con la tabla. AVISAR AL DUEÑO antes de correrla en una base con clientes.
-- EL CÓDIGO NUEVO SIN LA TABLA FALLA CERRADO (una factura a consumidor final sin identificar no se emite): revertir esta migración exige REVERTIR ANTES EL CÓDIGO, o esas facturas dejan de emitirse.
-- No usa CASCADE. Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0153_revertir_tope_de_consumidor_final.sql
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
  IF to_regclass('public.tope_de_consumidor_final') IS NOT NULL THEN
    SELECT count(*) INTO v_filas FROM public.tope_de_consumidor_final WHERE cargado_por IS NOT NULL;
  END IF;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay % versiones del tope cargadas por una persona: no se borran; avisar al dueño', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER IF EXISTS tope_de_consumidor_final_alta ON tope_de_consumidor_final;
DROP TRIGGER IF EXISTS tope_de_consumidor_final_solo_insercion ON tope_de_consumidor_final;
DROP TRIGGER IF EXISTS tope_de_consumidor_final_sin_truncate ON tope_de_consumidor_final;
-- La sembrada se borra con la tabla: los disparadores de solo inserción ya no están, y `DROP TABLE` no los dispara.
DROP TABLE IF EXISTS tope_de_consumidor_final;
DROP FUNCTION IF EXISTS tope_de_consumidor_final_validar_alta();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0153_tope_de_consumidor_final.sql';
  END IF;
END
$$;
