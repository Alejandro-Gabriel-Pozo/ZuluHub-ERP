-- 0254_revertir_consumos_a_la_habitacion: deshace 0254_consumos_a_la_habitacion (columnas, restricciones, disparadores y funciones) y devuelve a 0214 sus disparadores de las noches.
-- FRENA (55000) si hay un ticket cargado a una habitación, un cargo de consumo o una estadía que no permite consumos: son deuda del huésped y decisiones tomadas; no se descartan sin el dueño.
-- Necesita el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas).
--
-- Este script NO lo aplica el ejecutor de migraciones: se corre a mano, revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0254_revertir_consumos_a_la_habitacion.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`. Se puede repetir sin que cambie nada.
-- Es UN SOLO bloque a propósito: si el freno salta, nada de lo que sigue puede correr, ni siquiera sin transacción.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ticket' AND column_name = 'cargado_a_estadia_id') THEN
    LOCK TABLE public.estadia, public.ticket, public.cargo_de_folio IN ACCESS EXCLUSIVE MODE;
    EXECUTE 'SELECT (SELECT count(*) FROM public.ticket WHERE cargado_a_estadia_id IS NOT NULL)
                  + (SELECT count(*) FROM public.cargo_de_folio WHERE origen = ''CONSUMO'')
                  + (SELECT count(*) FROM public.estadia WHERE NOT permite_consumos)' INTO v_filas;
    IF v_filas > 0 THEN
      RAISE EXCEPTION 'hay consumos a la habitación o estadías que no los permiten (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
    END IF;

    DROP TRIGGER IF EXISTS documento_zz_no_de_habitacion ON public.documento_de_ticket;
    DROP TRIGGER IF EXISTS consumo_ticket_coherente ON public.ticket;
    DROP TRIGGER IF EXISTS consumo_cargo_coherente ON public.cargo_de_folio;
    DROP TRIGGER IF EXISTS cargo_de_consumo_alta ON public.cargo_de_folio;
    DROP TRIGGER IF EXISTS cobranza_de_habitacion_alta ON public.cobranza_de_ticket;
    DROP TRIGGER IF EXISTS ticket_de_habitacion_cambio ON public.ticket;
    DROP TRIGGER IF EXISTS ticket_de_habitacion_alta ON public.ticket;

    DROP TRIGGER cargo_de_folio_alta ON public.cargo_de_folio;
    CREATE TRIGGER cargo_de_folio_alta BEFORE INSERT ON public.cargo_de_folio
      FOR EACH ROW EXECUTE FUNCTION public.cargo_de_folio_validar_alta();
    DROP TRIGGER cargo_coherente ON public.cargo_de_folio;
    CREATE CONSTRAINT TRIGGER cargo_coherente AFTER INSERT OR UPDATE ON public.cargo_de_folio
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.cargo_verificar_renglon();

    ALTER TABLE public.cargo_de_folio DROP CONSTRAINT cargo_forma_ck;
    ALTER TABLE public.cargo_de_folio DROP CONSTRAINT cargo_origen_ck;
    ALTER TABLE public.cargo_de_folio ADD CONSTRAINT cargo_origen_ck CHECK (origen IN ('NOCHE_LIQUIDADA', 'NOCHE_NO_DORMIDA'));
    ALTER TABLE public.cargo_de_folio DROP COLUMN ticket_id;
    ALTER TABLE public.cargo_de_folio ALTER COLUMN renglon_id SET NOT NULL;
    ALTER TABLE public.cargo_de_folio ALTER COLUMN producto_id SET NOT NULL;
    ALTER TABLE public.ticket DROP CONSTRAINT ticket_habitacion_ck;
    ALTER TABLE public.ticket DROP COLUMN cargado_a_estadia_id;
    ALTER TABLE public.estadia DROP COLUMN permite_consumos;
  END IF;

  DROP FUNCTION IF EXISTS public.documento_de_habitacion_rechazar();
  DROP FUNCTION IF EXISTS public.consumo_verificar_ticket();
  DROP FUNCTION IF EXISTS public.cargo_de_consumo_validar_alta();
  DROP FUNCTION IF EXISTS public.cobranza_de_habitacion_rechazar();
  DROP FUNCTION IF EXISTS public.ticket_de_habitacion_validar_cambio();
  DROP FUNCTION IF EXISTS public.ticket_de_habitacion_validar_alta();

  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0254_consumos_a_la_habitacion.sql';
  END IF;
END
$$;
