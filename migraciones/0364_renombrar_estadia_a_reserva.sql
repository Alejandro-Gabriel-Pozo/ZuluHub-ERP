-- 0364_renombrar_estadia_a_reserva: nombres internos (dueño, 31/12/2026: «Si renombrar. Es necesario»; DEC-FIS-155). No cambia ningún texto que vea el cliente.
--  * `ticket.cargado_a_estadia_id` -> `cargado_a_renglon_de_reserva_id`, con su clave foránea, su restricción y su índice. La tabla `estadia` NO se renombra.
--  * Origen de comprobante `ESTADIA` -> `RESERVA` y `REEMISION_DE_ESTADIA` -> `REEMISION_DE_RESERVA`. La identidad del comprobante incluye el origen y un comprobante no se reescribe:
--    si ya hay alguno con el origen viejo, ABORTA (en producción no puede haberlo: la factura de estadía no salió; en una base de pruebas se resuelve a mano).
--  * RENAME no reescribe el cuerpo de las funciones: se redefinen las que nombraban la columna o el origen, y al final se verifica que no quede ninguna.
--  * El código anterior a este cambio no funciona sobre esta base (lee la columna vieja): migrar y desplegar van juntos.
--  * Reversión: `migraciones/reversiones/0364_revertir_renombrar_estadia_a_reserva.sql`. FRENA si hay comprobantes con el origen nuevo.

LOCK TABLE public.ticket, public.comprobante IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.ticket RENAME COLUMN cargado_a_estadia_id TO cargado_a_renglon_de_reserva_id;
ALTER TABLE public.ticket RENAME CONSTRAINT ticket_estadia_cargada_fkey TO ticket_renglon_de_reserva_cargado_fkey;
ALTER TABLE public.ticket RENAME CONSTRAINT ticket_habitacion_ck TO ticket_cargado_a_renglon_de_reserva_ck;
ALTER INDEX public.ticket_cargado_a_estadia_ix RENAME TO ticket_cargado_a_renglon_de_reserva_ix;

ALTER TABLE public.comprobante DROP CONSTRAINT comprobante_origen_tipo_ck;
DO $$
BEGIN
  -- Agregar el CHECK mira TODAS las filas (también las que RLS le escondería a quien migra): si hay una, se aborta todo.
  ALTER TABLE public.comprobante ADD CONSTRAINT comprobante_origen_tipo_ck CHECK (origen_tipo IN
  ('MANUAL', 'EJEMPLAR_DE_TICKET', 'REEMISION_DE_TICKET', 'PROPINA_DE_TICKET', 'CORRECCION_DE_TICKET', 'SUSCRIPCION', 'RESERVA', 'REEMISION_DE_RESERVA',
   'SENA_DE_ESTADIA', 'REEMISION_DE_SENA_DE_ESTADIA', 'RETENCION_DE_SENA'));
EXCEPTION WHEN check_violation THEN
  RAISE EXCEPTION '0364: hay comprobantes con origen ESTADIA o REEMISION_DE_ESTADIA; no se reescriben. Hay que resolverlos antes de migrar' USING ERRCODE = '55000';
END
$$;

CREATE OR REPLACE FUNCTION public.cargo_de_consumo_validar_alta()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_estado_del_folio text;
  v_estado_de_la_estadia text;
  v_fecha_del_ticket date;
  v_zona text;
  v_corte time;
BEGIN
  IF NEW.cargado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el cargo lo hace la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'cargo_persona_del_contexto';
  END IF;
  IF NEW.anulado_por_id IS NOT NULL THEN
    RAISE EXCEPTION 'un cargo nace vivo' USING ERRCODE = '23514', CONSTRAINT = 'cargo_nace_vivo';
  END IF;
  SELECT f.estado INTO v_estado_del_folio FROM public.folio f WHERE f.id = NEW.folio_id AND f.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_estado_del_folio IS DISTINCT FROM 'ABIERTO' THEN
    RAISE EXCEPTION 'una cuenta cerrada no admite cargos' USING ERRCODE = '23514', CONSTRAINT = 'cargo_cuenta_cerrada';
  END IF;
  -- Cargar y anular, solo antes de la salida.
  SELECT e.estado INTO v_estado_de_la_estadia FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_estado_de_la_estadia IS DISTINCT FROM 'EN_CASA' THEN
    RAISE EXCEPTION 'la estadía ya no está en la casa' USING ERRCODE = '23514', CONSTRAINT = 'cargo_estadia_no_en_casa';
  END IF;
  IF NEW.anula_cargo_id IS NULL THEN
    SELECT t.fecha_negocio INTO v_fecha_del_ticket FROM public.ticket t
     WHERE t.id = NEW.ticket_id AND t.empresa_id = NEW.empresa_id AND t.sucursal_id = NEW.sucursal_id
       AND t.cargado_a_renglon_de_reserva_id = NEW.estadia_id AND t.estado = 'EMITIDO' AND t.total = NEW.importe;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'el cargo es el total del ticket cargado a esa estadía' USING ERRCODE = '23514', CONSTRAINT = 'cargo_de_su_ticket';
    END IF;
    -- El cargo cae en la misma jornada que la venta.
    NEW.fecha_negocio := v_fecha_del_ticket;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM public.cargo_de_folio c
       WHERE c.id = NEW.anula_cargo_id AND c.empresa_id = NEW.empresa_id AND c.folio_id = NEW.folio_id AND c.anula_cargo_id IS NULL
         AND c.ticket_id = NEW.ticket_id AND c.estadia_id = NEW.estadia_id AND c.importe = -NEW.importe AND c.origen = NEW.origen
    ) THEN
      RAISE EXCEPTION 'el inverso es el negativo exacto de un cargo, del mismo ticket' USING ERRCODE = '23514', CONSTRAINT = 'cargo_inverso_exacto';
    END IF;
    SELECT e.zona_horaria, s.hora_de_corte INTO v_zona, v_corte
      FROM public.empresa e JOIN public.sucursal s ON s.empresa_id = e.id
     WHERE e.id = NEW.empresa_id AND s.id = NEW.sucursal_id;
    NEW.fecha_negocio := public.fecha_de_negocio(NEW.cargado_en, v_zona, v_corte);
  END IF;
  RETURN NEW;
END
$function$
;

CREATE OR REPLACE FUNCTION public.cobranza_de_habitacion_rechazar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.ticket t WHERE t.id = NEW.ticket_id AND t.empresa_id = NEW.empresa_id AND t.cargado_a_renglon_de_reserva_id IS NOT NULL) THEN
    RAISE EXCEPTION 'un ticket cargado a una habitación no se cobra en la caja del bar' USING ERRCODE = '23514', CONSTRAINT = 'cobranza_de_ticket_de_habitacion';
  END IF;
  RETURN NEW;
END
$function$
;

CREATE OR REPLACE FUNCTION public.documento_de_habitacion_rechazar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.ticket t WHERE t.id = NEW.ticket_id AND t.empresa_id = NEW.empresa_id AND t.cargado_a_renglon_de_reserva_id IS NOT NULL) THEN
    RAISE EXCEPTION 'un ticket cargado a una habitación no se factura por separado' USING ERRCODE = '23514', CONSTRAINT = 'ticket_de_habitacion_no_se_factura';
  END IF;
  RETURN NEW;
END
$function$
;

CREATE OR REPLACE FUNCTION public.factura_cargada_validar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_factura record;
  v_asiento record;
BEGIN
  IF NEW.cargada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la factura la carga a la cuenta la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_persona_del_contexto';
  END IF;
  SELECT c.clase, c.estado, c.origen_tipo, c.total, c.moneda, c.receptor_parte_id, c.creado_por, c.condicion_de_venta, c.importe_a_cuenta INTO v_factura
    FROM public.comprobante c WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_factura.clase IS DISTINCT FROM 'FACTURA' THEN
    RAISE EXCEPTION 'solo una factura se carga a la cuenta del cliente'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_solo_facturas';
  END IF;
  IF NEW.cargada_por IS DISTINCT FROM v_factura.creado_por THEN
    RAISE EXCEPTION 'la factura la carga a la cuenta quien la emitió'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_emisor';
  END IF;
  IF NEW.resultado = 'SIN_EFECTO' THEN
    -- Solo condiciones que no cambian: el origen y el receptor de un comprobante no se modifican. Otro motivo lo rechaza el CHECK de la tabla.
    IF (NEW.motivo_sin_efecto = 'ORIGEN_NO_MANUAL' AND v_factura.origen_tipo IN ('MANUAL', 'RESERVA'))
       OR (NEW.motivo_sin_efecto = 'SIN_CLIENTE' AND v_factura.receptor_parte_id IS NOT NULL)
       OR (NEW.motivo_sin_efecto = 'SIN_CUENTA_CORRIENTE' AND coalesce('CUENTA_CORRIENTE' = ANY (v_factura.condicion_de_venta), false)) THEN
      RAISE EXCEPTION 'la marca sin efecto solo vale si la condición que dice el motivo no puede cambiar'
        USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_motivo_permanente';
    END IF;
    RETURN NEW;
  END IF;
  IF v_factura.moneda IS DISTINCT FROM 'ARS' OR v_factura.estado IS DISTINCT FROM 'AUTORIZADO' OR v_factura.origen_tipo NOT IN ('MANUAL', 'RESERVA') OR v_factura.receptor_parte_id IS NULL
     OR NOT coalesce('CUENTA_CORRIENTE' = ANY (v_factura.condicion_de_venta), false) OR coalesce(v_factura.importe_a_cuenta, v_factura.total) IS DISTINCT FROM NEW.importe THEN
    RAISE EXCEPTION 'la factura cargada tiene que estar en pesos, autorizada, ser a mano o de estadía, a cuenta corriente, tener cliente y cargarse por lo que va a la cuenta'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_factura_valida';
  END IF;
  SELECT a.sentido, a.clase, a.naturaleza, a.importe, a.parte_id, a.origen_tipo, a.origen_id, a.origen_orden, a.registrado_por INTO v_asiento
    FROM public.asiento_de_saldo a WHERE a.empresa_id = NEW.empresa_id AND a.id = NEW.asiento_id;
  IF NOT FOUND OR v_asiento.sentido IS DISTINCT FROM 'A_COBRAR' OR v_asiento.clase IS DISTINCT FROM 'CARGO_DE_FACTURA_A_CUENTA' OR v_asiento.naturaleza IS DISTINCT FROM 'ORIGINAL'
     OR v_asiento.importe IS DISTINCT FROM NEW.importe OR v_asiento.parte_id IS DISTINCT FROM v_factura.receptor_parte_id OR v_asiento.registrado_por IS DISTINCT FROM NEW.cargada_por
     OR v_asiento.origen_tipo IS DISTINCT FROM 'fiscal.comprobante' OR v_asiento.origen_id IS DISTINCT FROM NEW.comprobante_id OR v_asiento.origen_orden IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'el asiento de la marca tiene que ser el cargo de ESA factura, a su cliente y por lo que va a la cuenta'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_asiento_valido';
  END IF;
  RETURN NEW;
END
$function$
;

CREATE OR REPLACE FUNCTION public.facturacion_de_estadia_validar_alta()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.hecha_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la factura de la estadía la pide la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'facturacion_persona_del_contexto';
  END IF;
  IF NEW.comprobante_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.comprobante c
     WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id AND c.clase = 'FACTURA'
       AND c.origen_tipo IN ('RESERVA', 'REEMISION_DE_RESERVA') AND c.origen_id = NEW.id::text
  ) THEN
    RAISE EXCEPTION 'la factura es la que se pidió para esta facturación' USING ERRCODE = '23514', CONSTRAINT = 'facturacion_de_su_comprobante';
  END IF;
  RETURN NEW;
END
$function$
;

CREATE OR REPLACE FUNCTION public.ticket_de_habitacion_validar_alta()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_estado text;
  v_permite boolean;
  v_parte uuid;
BEGIN
  SELECT e.estado, e.permite_consumos, e.parte_id INTO v_estado, v_permite, v_parte FROM public.estadia e
   WHERE e.id = NEW.cargado_a_renglon_de_reserva_id AND e.empresa_id = NEW.empresa_id AND e.sucursal_id = NEW.sucursal_id FOR SHARE;
  IF v_estado IS DISTINCT FROM 'EN_CASA' THEN
    RAISE EXCEPTION 'solo se carga a una estadía con el huésped en la casa' USING ERRCODE = '23514', CONSTRAINT = 'ticket_estadia_no_en_casa';
  END IF;
  IF v_permite IS NOT TRUE THEN
    RAISE EXCEPTION 'la estadía no permite cargar consumos' USING ERRCODE = '23514', CONSTRAINT = 'ticket_estadia_sin_consumos';
  END IF;
  -- Solo al folio del huésped: una persona (no una agencia o empresa) con documento HOY y sin otra persona como responsable de la cuenta.
  PERFORM 1 FROM public.parte p
   WHERE p.id = v_parte AND p.empresa_id = NEW.empresa_id AND p.naturaleza = 'HUMANA' AND p.estado = 'ACTIVA' AND p.documento_numero IS NOT NULL FOR SHARE;
  IF NOT FOUND OR EXISTS (
    SELECT 1 FROM public.vinculo_folio_estadia v
      JOIN public.folio f ON f.id = v.folio_id AND f.empresa_id = v.empresa_id
     WHERE v.estadia_id = NEW.cargado_a_renglon_de_reserva_id AND v.empresa_id = NEW.empresa_id AND v.principal AND f.responsable_parte_id <> v_parte
  ) THEN
    RAISE EXCEPTION 'la estadía no permite cargar consumos: la cuenta no es del huésped' USING ERRCODE = '23514', CONSTRAINT = 'ticket_estadia_sin_consumos';
  END IF;
  RETURN NEW;
END
$function$
;

CREATE OR REPLACE FUNCTION public.ticket_de_habitacion_validar_cambio()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.cargado_a_renglon_de_reserva_id IS DISTINCT FROM OLD.cargado_a_renglon_de_reserva_id THEN
    RAISE EXCEPTION 'la habitación cargada al ticket no se cambia' USING ERRCODE = '23514', CONSTRAINT = 'ticket_cargado_a_estadia_inmutable';
  END IF;
  IF NEW.cargado_a_renglon_de_reserva_id IS NOT NULL AND NEW.ejemplar_vigente IS DISTINCT FROM OLD.ejemplar_vigente AND NEW.estado <> 'ANULADO' THEN
    RAISE EXCEPTION 'un ticket cargado a una habitación no se corrige' USING ERRCODE = '23514', CONSTRAINT = 'ticket_de_habitacion_no_se_corrige';
  END IF;
  RETURN NEW;
END
$function$
;

DO $$
DECLARE
  v_quedan text;
BEGIN
  SELECT string_agg(n.nspname || '.' || p.proname, ', ') INTO v_quedan
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND (p.prosrc ~ 'cargado_a_estadia_id' OR p.prosrc ~ '''(REEMISION_DE_)?ESTADIA''');
  IF v_quedan IS NOT NULL THEN
    RAISE EXCEPTION '0364: quedan funciones con el nombre viejo: %', v_quedan USING ERRCODE = '55000';
  END IF;
END
$$;
