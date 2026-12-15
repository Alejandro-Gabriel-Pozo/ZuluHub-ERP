-- 0187_revertir_corte_del_dia_del_libro: vuelve la fecha de negocio del libro a la de 0092 (zona de la empresa, corte 00:00, calculada siempre por la base). No toca filas: los asientos que ya tienen la fecha de su jornada de caja la conservan (son válidos). Se puede correr dos veces.

CREATE OR REPLACE FUNCTION asiento_de_saldo_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado text;
  v_clase record;
  v_original record;
BEGIN
  -- BRIEF: la fecha de negocio es la de la zona de la EMPRESA (`empresa.zona_horaria`, default Buenos Aires), no una constante; corte 00:00 (el libro es por empresa y no por sucursal: aceptado por el orquestador el 20/11, PR-LB-3 §12).
  SELECT public.fecha_de_negocio(NEW.hecho_en, e.zona_horaria, TIME '00:00') INTO NEW.fecha_negocio
    FROM public.empresa e WHERE e.id = NEW.empresa_id;

  -- La parte se lee con FOR SHARE: una anonimización concurrente (UPDATE de `parte.estado`) espera a este asiento o lo ve ya anonimizada.
  SELECT p.estado INTO v_estado
    FROM public.parte p WHERE p.id = NEW.parte_id AND p.empresa_id = NEW.empresa_id FOR SHARE;
  IF NOT FOUND THEN
    -- La política de UPDATE de `parte` excluye a las anonimizadas, y FOR SHARE la aplica: se distingue «no existe» de «anonimizada» sin bloqueo.
    SELECT p.estado INTO v_estado
      FROM public.parte p WHERE p.id = NEW.parte_id AND p.empresa_id = NEW.empresa_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'la parte no existe en esta empresa'
        USING ERRCODE = '23503', CONSTRAINT = 'asiento_de_saldo_parte_fkey';
    END IF;
  END IF;
  IF v_estado = 'ANONIMIZADA' THEN
    RAISE EXCEPTION 'una parte anonimizada no admite asientos'
      USING ERRCODE = '23514', CONSTRAINT = 'asiento_de_saldo_parte_anonimizada';
  END IF;

  SELECT c.signo, c.exige_detalle, c.admite_vencimiento INTO v_clase
    FROM public.clase_de_asiento c WHERE c.sentido = NEW.sentido AND c.clase = NEW.clase;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'la clase de asiento no existe para este sentido'
      USING ERRCODE = '23503', CONSTRAINT = 'asiento_de_saldo_clase_fkey';
  END IF;

  IF NEW.naturaleza = 'ORIGINAL' THEN
    -- BRIEF: el signo de la clase se exige SOLO al original (el espejo lleva el signo contrario).
    IF (v_clase.signo = '+' AND NEW.importe < 0) OR (v_clase.signo = '-' AND NEW.importe > 0) THEN
      RAISE EXCEPTION 'el signo del importe no es el de la clase'
        USING ERRCODE = '23514', CONSTRAINT = 'asiento_de_saldo_signo_de_la_clase';
    END IF;
    IF v_clase.exige_detalle AND NEW.detalle IS NULL THEN
      RAISE EXCEPTION 'la clase exige un detalle'
        USING ERRCODE = '23514', CONSTRAINT = 'asiento_de_saldo_detalle_obligatorio';
    END IF;
    IF NOT v_clase.exige_detalle AND NEW.detalle IS NOT NULL THEN
      RAISE EXCEPTION 'la clase no admite detalle'
        USING ERRCODE = '23514', CONSTRAINT = 'asiento_de_saldo_detalle_no_admitido';
    END IF;
    IF NEW.vence_el IS NOT NULL AND NOT v_clase.admite_vencimiento THEN
      RAISE EXCEPTION 'la clase no admite vencimiento'
        USING ERRCODE = '23514', CONSTRAINT = 'asiento_de_saldo_vencimiento_no_admitido';
    END IF;
    -- Una parte inactiva no se endeuda más, pero se le puede cobrar o pagar (reducir la deuda entra).
    IF v_estado = 'INACTIVA' AND NEW.importe > 0 THEN
      RAISE EXCEPTION 'una parte inactiva no admite asientos que aumenten su deuda'
        USING ERRCODE = '23514', CONSTRAINT = 'asiento_de_saldo_parte_inactiva';
    END IF;
  ELSE
    -- Espejo: mismo parte y sentido (los fija la FK `asiento_de_saldo_anula_fkey`), misma clase, importe invertido, mismo origen, y no sobre otro espejo.
    SELECT a.naturaleza, a.clase, a.importe, a.origen_tipo, a.origen_id, a.origen_orden INTO v_original
      FROM public.asiento_de_saldo a WHERE a.id = NEW.anula_a AND a.empresa_id = NEW.empresa_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'el asiento a anular no existe en esta empresa'
        USING ERRCODE = '23503', CONSTRAINT = 'asiento_de_saldo_anula_fkey';
    END IF;
    IF v_original.naturaleza <> 'ORIGINAL'
       OR NEW.clase <> v_original.clase
       OR NEW.importe <> -v_original.importe
       OR NEW.origen_tipo <> v_original.origen_tipo
       OR NEW.origen_id <> v_original.origen_id
       OR NEW.origen_orden <> v_original.origen_orden THEN
      RAISE EXCEPTION 'el espejo tiene que ser el original con el importe invertido, y no se anula una anulación'
        USING ERRCODE = '23514', CONSTRAINT = 'asiento_de_saldo_espejo_invalido';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0187_corte_del_dia_del_libro.sql';
  END IF;
END
$$;
