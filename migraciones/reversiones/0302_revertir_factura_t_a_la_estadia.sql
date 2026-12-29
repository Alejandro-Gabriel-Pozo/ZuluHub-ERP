-- 0302_revertir_factura_t_a_la_estadia: quita el vínculo entre la factura T y la estadía y vuelve a cerrar la carga manual del reintegro. FRENA (55000) si hay algún vínculo (sin él no se
-- sabría qué noche ya está facturada) o alguna factura T cargada a mano con reintegro (la regla anterior no la admite). No se descarta sin decisión del dueño.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Repetirla ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0302_revertir_factura_t_a_la_estadia.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion`.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.factura_t_de_estadia') IS NULL THEN
    RAISE EXCEPTION '0302 no está aplicada' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.factura_t_de_estadia, public.noche_en_factura_t, public.quita_de_factura_t, public.comprobante_de_venta_cargado IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.factura_t_de_estadia) THEN
    RAISE EXCEPTION 'hay facturas T vinculadas: no se puede revertir' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.comprobante_de_venta_cargado WHERE origen = 'MANUAL' AND reintegro IS NOT NULL) THEN
    RAISE EXCEPTION 'hay facturas T cargadas a mano: no se puede revertir' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER comprobante_cargado_factura_t ON public.comprobante_de_venta_cargado;
DROP TRIGGER cargo_de_folio_en_factura_t ON public.cargo_de_folio;
DROP TRIGGER cargo_facturado_factura_t ON public.cargo_facturado;
DROP TABLE public.quita_de_factura_t;
DROP TABLE public.noche_en_factura_t;
DROP TABLE public.factura_t_de_estadia;
DROP FUNCTION public.comprobante_cargado_frenar_con_factura_t();
DROP FUNCTION public.noche_en_factura_t_frenar_anulacion();
DROP FUNCTION public.cargo_facturado_frenar_con_factura_t();
DROP FUNCTION public.quita_de_factura_t_validar_alta();
DROP FUNCTION public.factura_t_verificar_noches();
DROP FUNCTION public.noche_en_factura_t_validar_alta();
DROP FUNCTION public.factura_t_validar_alta();
DROP FUNCTION public.cargo_en_factura_del_sistema(uuid, uuid);
DROP FUNCTION public.cargo_en_factura_t(uuid, uuid);
DROP FUNCTION public.factura_t_vigente(uuid, uuid);

ALTER TABLE public.comprobante_de_venta_cargado DROP CONSTRAINT cvc_c_importado_ck;
ALTER TABLE public.comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_importado_ck CHECK (
  origen = 'ARCA'
  OR (otros_tributos IS NULL AND iva_calculado IS NULL AND diferencia_de_cierre IS NULL AND diferencia_de_iva IS NULL AND NOT diferencia_con_arca
      AND reintegro IS NULL AND receptor_tipo_documento IS NULL));
ALTER TABLE public.comprobante_de_venta_cargado DROP CONSTRAINT cvc_c_desglose_ck;
ALTER TABLE public.comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_desglose_ck CHECK (
  (origen = 'MANUAL' AND (
     (estado IN ('PENDIENTE_DE_COMPLETAR', 'ANULADO') AND neto_gravado IS NULL AND no_gravado IS NULL AND exento IS NULL AND iva IS NULL)
     OR (estado <> 'PENDIENTE_DE_COMPLETAR' AND neto_gravado IS NOT NULL AND no_gravado IS NOT NULL AND exento IS NOT NULL AND iva IS NOT NULL AND total = neto_gravado + no_gravado + exento + iva)))
  OR (origen = 'ARCA' AND (
     (neto_gravado IS NULL AND no_gravado IS NULL AND exento IS NULL AND iva IS NULL)
     OR (neto_gravado IS NOT NULL AND no_gravado IS NOT NULL AND exento IS NOT NULL AND iva IS NOT NULL))));

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0302_factura_t_a_la_estadia.sql';
  END IF;
END
$$;
