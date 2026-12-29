-- 0282_revertir_respuesta_de_aplicacion_sobre_pedido: quita la tabla; la base vuelve a como estaba antes. FRENA (55000) si tiene una sola fila (avisarle al dueño antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0282_revertir_respuesta_de_aplicacion_sobre_pedido.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0282 del registro `migracion` para poder volver a aplicarla.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.respuesta_de_aplicacion_sobre_pedido') IS NULL THEN
    RAISE EXCEPTION '0282 no está aplicada (falta respuesta_de_aplicacion_sobre_pedido)' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.respuesta_de_aplicacion_sobre_pedido) THEN
    RAISE EXCEPTION 'hay respuestas de aplicaciones: no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE public.respuesta_de_aplicacion_sobre_pedido;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0282_respuesta_de_aplicacion_sobre_pedido.sql';
  END IF;
END
$$;
