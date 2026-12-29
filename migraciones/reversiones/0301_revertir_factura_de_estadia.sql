-- 0301_revertir_factura_de_estadia: quita el vínculo entre las noches de una estadía y sus facturas, y el freno para anularlas. FRENA (55000) si hay alguna fila: sin ella no se sabría qué
-- noche ya está facturada y se podría facturar dos veces. No se descarta sin decisión del dueño.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Repetirla ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0301_revertir_factura_de_estadia.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion`.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.facturacion_de_estadia') IS NULL THEN
    RAISE EXCEPTION '0301 no está aplicada' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.facturacion_de_estadia, public.cargo_facturado IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.facturacion_de_estadia) OR EXISTS (SELECT 1 FROM public.cargo_facturado) THEN
    RAISE EXCEPTION 'hay noches facturadas: no se puede revertir' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER cargo_de_folio_facturado ON public.cargo_de_folio;
DROP TRIGGER cargo_facturado_sin_borrado ON public.cargo_facturado;
DROP TRIGGER cargo_facturado_sin_truncate ON public.cargo_facturado;
DROP TRIGGER facturacion_sin_borrado ON public.facturacion_de_estadia;
DROP TRIGGER facturacion_sin_truncate ON public.facturacion_de_estadia;
DROP TABLE public.cargo_facturado;
DROP TABLE public.facturacion_de_estadia;
DROP FUNCTION public.cargo_facturado_frenar_anulacion();
DROP FUNCTION public.facturacion_de_estadia_verificar_total();
DROP FUNCTION public.cargo_facturado_validar_alta();
DROP FUNCTION public.facturacion_de_estadia_validar_alta();
DROP FUNCTION public.factura_de_estadia_sigue_valiendo(uuid, uuid);

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0301_factura_de_estadia.sql';
  END IF;
END
$$;
