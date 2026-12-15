-- 0187_corte_del_dia_del_libro: la fecha de negocio de un asiento del libro de saldos (opción B de la propuesta del 14/12/2026, aprobada por Padre con su ajuste; DEC-CCL-015).
-- QUÉ HACE:
--   1. NO ADITIVO (AVISO): reemplaza, con UN `CREATE OR REPLACE`, el cuerpo de `asiento_de_saldo_validar_alta` (0092, el único que lo define). Cambia SOLO el cálculo de
--      `fecha_negocio`; el resto del cuerpo es el vigente de 0092, byte a byte. Reglas nuevas:
--        · ORIGINAL con cobros de Caja del mismo origen opaco (cobranza a cuenta de T1b, cobranza de un ticket): la fecha es la de la jornada de la sesión de esos cobros,
--          y otra fecha mandada se rechaza;
--        · el resto: sin fecha, la de siempre (corte 00:00 de la empresa); con fecha, solo en [día local del hecho − 1, día local del hecho].
--   2. Un ORIGINAL con origen de Caja (`caja.movimiento_de_dinero`, `ventas.cobranza_de_ticket`) sin su cobro en la base se rechaza (falla cerrado).
--   La aplicación todavía NO puede mandar la fecha (sin GRANT de la columna: todo nace cerrado; entra con T7, cuando alguien la use). La rama del rango es la
--   cerradura para entonces.
-- NO toca filas: los asientos existentes conservan su fecha (sin UPDATE ni relleno). La columna ya existía y es NOT NULL.
-- Reversión: `migraciones/reversiones/0187_revertir_corte_del_dia_del_libro.sql` — restaura el cuerpo de 0092 byte a byte y no pierde datos (las fechas
--   ya asentadas quedan como están, son válidas).
-- DEPENDE de 0027 (caja: cobro, movimiento_caja, sesion_caja, fecha_de_negocio) y 0092. Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).

CREATE OR REPLACE FUNCTION asiento_de_saldo_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_zona text;
  v_de_la_caja date;
  v_jornadas bigint := 0;
  v_estado text;
  v_clase record;
  v_original record;
BEGIN
  -- 0187 (corte del día del libro; DEC-CCL-015): la fecha de negocio.
  --   1. Un asiento ORIGINAL que nace de un cobro de Caja (hay filas de `cobro` con su mismo origen opaco: el ingreso de dinero de una cobranza a cuenta, la cobranza
  --      de un ticket) cae en la JORNADA DE LA SESIÓN de esos cobros (`sesion_caja.fecha_negocio`): si no viene, se toma esa; si viene otra, se rechaza
  --      (`asiento_de_saldo_fecha_negocio_distinta_de_la_caja`). Así el libro y la caja nunca quedan en días distintos, también con un turno que cruza el corte.
  --   2. El resto (sin cobro de Caja, y todo espejo, que cae el día en que se anula): sin fecha, la de siempre (zona de la empresa, corte 00:00, PR-LB-3 §12);
  --      con fecha, solo dentro de [día local de `hecho_en` − 1, día local de `hecho_en`] (`asiento_de_saldo_fecha_negocio_fuera_de_rango`).
  SELECT e.zona_horaria INTO v_zona FROM public.empresa e WHERE e.id = NEW.empresa_id;
  IF NEW.naturaleza = 'ORIGINAL' THEN
    SELECT min(s.fecha_negocio), count(DISTINCT s.fecha_negocio) INTO v_de_la_caja, v_jornadas
      FROM public.cobro c
      JOIN public.movimiento_caja m ON m.id = c.movimiento_id AND m.empresa_id = c.empresa_id
      JOIN public.sesion_caja s ON s.id = m.sesion_id AND s.empresa_id = m.empresa_id
     WHERE c.empresa_id = NEW.empresa_id AND c.origen_tipo = NEW.origen_tipo AND c.origen_id = NEW.origen_id;
  END IF;
  -- Falla cerrado (Padre, 14/12/2026): un ORIGINAL con un origen de Caja y SIN su cobro en la base no cae al corte 00:00: se rechaza. Si un flujo asentara antes de
  -- registrar el cobro, la fecha quedaría mal en silencio; así salta en las pruebas.
  IF NEW.naturaleza = 'ORIGINAL' AND NEW.origen_tipo IN ('caja.movimiento_de_dinero', 'ventas.cobranza_de_ticket') AND v_de_la_caja IS NULL THEN
    RAISE EXCEPTION 'el asiento cita un cobro de caja que no existe'
      USING ERRCODE = '23514', CONSTRAINT = 'asiento_de_saldo_cobro_de_caja_inexistente';
  END IF;
  IF v_jornadas > 1 THEN
    RAISE EXCEPTION 'los cobros de este origen están en jornadas de caja distintas'
      USING ERRCODE = '23514', CONSTRAINT = 'asiento_de_saldo_fecha_negocio_distinta_de_la_caja';
  ELSIF v_de_la_caja IS NOT NULL THEN
    IF NEW.fecha_negocio IS NOT NULL AND NEW.fecha_negocio <> v_de_la_caja THEN
      RAISE EXCEPTION 'la fecha de negocio del asiento no es la de la jornada de caja de su cobro'
        USING ERRCODE = '23514', CONSTRAINT = 'asiento_de_saldo_fecha_negocio_distinta_de_la_caja';
    END IF;
    NEW.fecha_negocio := v_de_la_caja;
  ELSIF NEW.fecha_negocio IS NULL THEN
    NEW.fecha_negocio := public.fecha_de_negocio(NEW.hecho_en, v_zona, TIME '00:00');
  ELSIF NEW.fecha_negocio NOT BETWEEN (NEW.hecho_en AT TIME ZONE v_zona)::date - 1 AND (NEW.hecho_en AT TIME ZONE v_zona)::date THEN
    RAISE EXCEPTION 'la fecha de negocio del asiento está fuera del rango de su hecho'
      USING ERRCODE = '23514', CONSTRAINT = 'asiento_de_saldo_fecha_negocio_fuera_de_rango';
  END IF;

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
