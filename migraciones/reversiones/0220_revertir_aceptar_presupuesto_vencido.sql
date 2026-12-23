-- 0220_revertir_aceptar_presupuesto_vencido: quita la marca de «aceptado vencido» y su disparador; la base vuelve a como estaba antes.
-- FRENA (55000) si alguna aceptación vencida ya se registró: es la constancia de una decisión y no se descarta sin decisión del dueño (avisarle antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso no vería las filas de las empresas). Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0220_revertir_aceptar_presupuesto_vencido.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_vencidos bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.presupuesto') AND attname = 'aceptado_vencido' AND NOT attisdropped) THEN
    RAISE EXCEPTION '0220 no está aplicada' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.presupuesto IN ACCESS EXCLUSIVE MODE;
  SELECT count(*) INTO v_vencidos FROM public.presupuesto WHERE aceptado_vencido;
  IF v_vencidos > 0 THEN
    RAISE EXCEPTION 'hay % aceptaciones vencidas registradas: no se revierte sin decisión del dueño', v_vencidos USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER presupuesto_vencido ON presupuesto;
DROP FUNCTION presupuesto_validar_vencido();
ALTER TABLE presupuesto DROP CONSTRAINT presupuesto_aceptado_vencido_ck;
ALTER TABLE presupuesto DROP COLUMN aceptado_vencido;

DELETE FROM migracion WHERE nombre = '0220_aceptar_presupuesto_vencido.sql';
