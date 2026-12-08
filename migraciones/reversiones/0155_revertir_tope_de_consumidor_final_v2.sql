-- 0155_revertir_tope_de_consumidor_final_v2: deshace 0155_tope_de_consumidor_final_v2 (PR-VFCP-TOPE-V2).
--
-- FRENA si `tope_de_consumidor_final` tiene filas que cargó una persona (`cargado_por` no nulo, incluidas las anulaciones): son decisiones de la plataforma con su quién y su motivo, y «no se borra, se anula».
-- Para dejar de aplicar la v2 en una base con clientes NO se usa este script: un ADMIN de plataforma con segundo factor la ANULA desde la consola (`tope_de_consumidor_final.cargar` con `anulaA = 2`) y la v1 vuelve a regir.
-- Sin cargas de una persona, la versión 2 sembrada (sin persona) se borra (como la 1 con la tabla en la reversión de 0153): se apaga SOLO el disparador de solo inserción durante el borrado, dentro de la misma transacción,
-- y se restaura `origen_ck` a «solo el número 1 puede no tener quién ni motivo». Con la v2 sembrada ya usada para emitir facturas, borrarla no cambia ningún comprobante (el monto es el mismo); AVISAR AL DUEÑO antes de correrlo en una base con clientes.
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0155_revertir_tope_de_consumidor_final_v2.sql
--     COMMIT;
--
-- Se puede repetir sin que cambie nada. Solo borra su propia fila del registro `migracion`.

DO $$
DECLARE
  v_personas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.tope_de_consumidor_final') IS NOT NULL THEN
    SELECT count(*) INTO v_personas FROM public.tope_de_consumidor_final WHERE cargado_por IS NOT NULL;
    IF v_personas > 0 THEN
      RAISE EXCEPTION 'hay % versiones del tope cargadas por una persona: no se borran; anular la versión 2 con la fila espejo desde la consola (anulaA = 2); avisar al dueño', v_personas USING ERRCODE = '55000';
    END IF;
    ALTER TABLE public.tope_de_consumidor_final DISABLE TRIGGER tope_de_consumidor_final_solo_insercion;
    DELETE FROM public.tope_de_consumidor_final WHERE numero = 2 AND cargado_por IS NULL;
    ALTER TABLE public.tope_de_consumidor_final ENABLE TRIGGER tope_de_consumidor_final_solo_insercion;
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
