-- 0280_revertir_adjuntos_de_respuestas: quita los adjuntos de las respuestas; la base vuelve a como estaba con 0252. FRENA (55000) si hay algún adjunto registrado: son comprobantes recibidos y no se descartan sin decisión del dueño (avisarle antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0280_revertir_adjuntos_de_respuestas.sql
--     COMMIT;
--
-- No usa CASCADE. Las marcas de revisión se pueden volver a generar; los objetos del almacén no se tocan. Borra solo la fila de 0280 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.adjunto_de_respuesta') IS NULL THEN
    RAISE EXCEPTION '0280 no está aplicada (falta adjunto_de_respuesta)' USING ERRCODE = '55000';
  END IF;
  SELECT (SELECT count(*) FROM public.adjunto_de_respuesta) + (SELECT count(*) FROM public.correo_sin_pedido) INTO v_filas;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay correos o adjuntos recibidos (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE public.revision_de_adjuntos;
DROP TABLE public.adjunto_de_respuesta;
DROP TABLE public.correo_sin_pedido;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0280_adjuntos_de_respuestas.sql';
  END IF;
END
$$;
