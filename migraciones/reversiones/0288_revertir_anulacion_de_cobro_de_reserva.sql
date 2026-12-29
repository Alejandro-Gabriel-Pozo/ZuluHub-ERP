-- Reversión de 0288. FRENA si hay anulaciones: borrarlas dejaría una seña anulada en Caja que vuelve a contar como cobrada.
DO $$
BEGIN
  IF to_regclass('public.anulacion_de_cobro_de_reserva') IS NULL THEN
    RAISE EXCEPTION '0288 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.anulacion_de_cobro_de_reserva) THEN
    RAISE EXCEPTION 'hay señas anuladas: 0288 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

-- El tope vuelve a ser el de 0259.
CREATE OR REPLACE FUNCTION cobro_de_reserva_verificar_tope() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cobrado numeric;
  v_debe numeric;
BEGIN
  SELECT COALESCE(sum(m.importe), 0) INTO v_cobrado
    FROM public.cobro_de_reserva c JOIN public.movimiento_de_dinero m ON m.empresa_id = c.empresa_id AND m.id = c.ingreso_id
   WHERE c.empresa_id = NEW.empresa_id AND c.estadia_id = NEW.estadia_id;
  SELECT COALESCE((SELECT sum(f.importe) FROM public.cargo_de_folio f WHERE f.empresa_id = NEW.empresa_id AND f.estadia_id = NEW.estadia_id), 0)
       + COALESCE((SELECT sum(r.importe) FROM public.renglon_pactado r
                    WHERE r.empresa_id = NEW.empresa_id AND r.estadia_id = NEW.estadia_id AND r.estado = 'VIGENTE' AND r.liquidacion_id IS NULL), 0)
    INTO v_debe;
  IF v_cobrado > v_debe THEN
    RAISE EXCEPTION 'lo cobrado no pasa lo que debe la estadía' USING ERRCODE = '23514', CONSTRAINT = 'cobro_de_reserva_tope';
  END IF;
  RETURN NULL;
END
$$;

DROP TABLE public.anulacion_de_cobro_de_reserva;
DROP FUNCTION public.anulacion_de_cobro_de_reserva_validar_alta();
ALTER TABLE public.cobro_de_reserva DROP CONSTRAINT cobro_de_reserva_id_empresa_estadia_uk;
DELETE FROM public.migracion WHERE nombre = '0288_anulacion_de_cobro_de_reserva.sql';
