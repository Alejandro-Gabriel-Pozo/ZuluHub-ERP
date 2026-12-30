-- Reversión de 0312. FRENA si hay resoluciones: borrarlas dejaría penalidades en la cuenta del cliente sin su registro en la reserva.
DO $$
BEGIN
  IF to_regclass('public.resolucion_de_sena') IS NULL THEN
    RAISE EXCEPTION '0312 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.resolucion_de_sena)
     OR EXISTS (SELECT 1 FROM public.asiento_de_saldo WHERE sentido = 'A_COBRAR' AND clase = 'PENALIDAD_DE_RESERVA') THEN
    RAISE EXCEPTION 'hay señas resueltas: 0312 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

-- El tope vuelve a ser el de 0310.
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
  SELECT v_cobrado - COALESCE(sum(m.importe), 0) INTO v_cobrado
    FROM public.devolucion_de_cobro_de_reserva d JOIN public.movimiento_de_dinero m ON m.empresa_id = d.empresa_id AND m.id = d.movimiento_de_dinero_id
   WHERE d.empresa_id = NEW.empresa_id AND d.estadia_id = NEW.estadia_id;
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

DROP TRIGGER anulacion_con_resolucion ON anulacion_de_cobro_de_reserva;
DROP TRIGGER devolucion_de_sena_a_favor ON devolucion_de_cobro_de_reserva;
DROP FUNCTION devolucion_de_sena_a_favor();
DROP TABLE anulacion_de_resolucion_de_sena;
DROP FUNCTION sena_dejada_a_favor(uuid, uuid);
DROP TABLE resolucion_de_sena;
DROP FUNCTION anulacion_de_resolucion_de_sena_validar_alta();
DROP FUNCTION resolucion_de_sena_validar_alta();
DROP FUNCTION anulacion_de_sena_resuelta();

ALTER TABLE public.clase_de_asiento DISABLE TRIGGER clase_de_asiento_solo_insercion;
DELETE FROM public.clase_de_asiento WHERE sentido = 'A_COBRAR' AND clase = 'PENALIDAD_DE_RESERVA';
ALTER TABLE public.clase_de_asiento ENABLE TRIGGER clase_de_asiento_solo_insercion;
DELETE FROM public.migracion WHERE nombre = '0312_resolucion_de_sena.sql';
