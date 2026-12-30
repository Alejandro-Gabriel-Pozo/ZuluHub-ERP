-- Reversión de 0310. FRENA si hay devoluciones: borrarlas dejaría plata que salió de la caja sin su registro en la reserva.
DO $$
BEGIN
  IF to_regclass('public.devolucion_de_cobro_de_reserva') IS NULL THEN
    RAISE EXCEPTION '0310 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.devolucion_de_cobro_de_reserva)
     OR EXISTS (SELECT 1 FROM public.asiento_de_saldo WHERE sentido = 'A_COBRAR' AND clase = 'DEVOLUCION_DE_SENA') THEN
    RAISE EXCEPTION 'hay señas devueltas: 0310 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

-- El tope vuelve a ser el de 0288.
CREATE OR REPLACE FUNCTION cobro_de_reserva_verificar_tope() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cobrado numeric;
  v_debe numeric;
BEGIN
  SELECT COALESCE(sum(m.importe), 0) INTO v_cobrado
    FROM public.cobro_de_reserva c JOIN public.movimiento_de_dinero m ON m.empresa_id = c.empresa_id AND m.id = c.ingreso_id
   WHERE c.empresa_id = NEW.empresa_id AND c.estadia_id = NEW.estadia_id
     AND NOT EXISTS (SELECT 1 FROM public.anulacion_de_cobro_de_reserva a WHERE a.empresa_id = c.empresa_id AND a.cobro_id = c.id);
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

DO $$
BEGIN
  IF to_regclass('public.factura_de_sena') IS NOT NULL THEN
    DROP TRIGGER factura_de_sena_devuelta ON public.factura_de_sena;
  END IF;
END
$$;
DROP FUNCTION public.factura_de_sena_devuelta();
DROP TRIGGER anulacion_con_devoluciones ON public.anulacion_de_cobro_de_reserva;
DROP FUNCTION public.anulacion_de_sena_devuelta();
DROP TABLE public.devolucion_de_cobro_de_reserva;
DROP FUNCTION public.devolucion_de_cobro_de_reserva_validar_alta();
ALTER TABLE public.clase_de_asiento DISABLE TRIGGER clase_de_asiento_solo_insercion;
DELETE FROM public.clase_de_asiento WHERE sentido = 'A_COBRAR' AND clase = 'DEVOLUCION_DE_SENA';
ALTER TABLE public.clase_de_asiento ENABLE TRIGGER clase_de_asiento_solo_insercion;
DELETE FROM public.migracion WHERE nombre = '0310_devolucion_de_cobro_de_reserva.sql';
