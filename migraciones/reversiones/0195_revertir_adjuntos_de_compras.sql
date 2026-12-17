-- 0195_revertir_adjuntos_de_compras: quita `archivo_adjunto` y `subida_de_archivo`; la base vuelve a como estaba con 0191. FRENA (55000) si alguna de las dos tablas tiene filas: son los comprobantes de plata
-- de Compras (facturas y pagos) y no se descartan sin decisión del dueño (avisarle antes de correrla). Los OBJETOS en el almacén (R2) no los toca ninguna migración.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0195_revertir_adjuntos_de_compras.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0195 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_adjuntos bigint := 0;
  v_subidas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.archivo_adjunto') IS NULL OR to_regclass('public.subida_de_archivo') IS NULL THEN
    RAISE EXCEPTION '0195 no está aplicada (faltan sus tablas)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_adjuntos FROM public.archivo_adjunto;
  SELECT count(*) INTO v_subidas FROM public.subida_de_archivo;
  IF v_adjuntos > 0 OR v_subidas > 0 THEN
    RAISE EXCEPTION 'hay adjuntos cargados (% adjuntos, % subidas): no se revierte sin decisión del dueño', v_adjuntos, v_subidas USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE public.archivo_adjunto;
DROP TABLE public.subida_de_archivo;
DROP FUNCTION public.archivo_adjunto_validar_alta();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0195_adjuntos_de_compras.sql';
  END IF;
END
$$;
