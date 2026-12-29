-- 0303_revertir_sena_en_la_factura: quita la factura de la seña y su descuento, y deja los controles de 0301 como estaban. FRENA (55000) si hay facturas de seña, descuentos o facturaciones sin comprobante:
-- sin esas filas no se sabría qué seña ya se facturó ni qué cargo está cubierto. No se descarta sin decisión del dueño.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Repetirla ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0303_revertir_sena_en_la_factura.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion`.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.factura_de_sena') IS NULL THEN
    RAISE EXCEPTION '0303 no está aplicada' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.facturacion_de_estadia, public.factura_de_sena, public.sena_descontada IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.factura_de_sena) OR EXISTS (SELECT 1 FROM public.sena_descontada)
     OR EXISTS (SELECT 1 FROM public.facturacion_de_estadia WHERE comprobante_id IS NULL)
     OR EXISTS (SELECT 1 FROM public.comprobante WHERE origen_tipo IN ('SENA_DE_ESTADIA', 'REEMISION_DE_SENA_DE_ESTADIA')) THEN
    RAISE EXCEPTION 'hay señas facturadas o descontadas: no se puede revertir' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER comprobante_nota_de_sena ON public.comprobante;
DROP TRIGGER anulacion_de_cobro_de_reserva_sena_facturada ON public.anulacion_de_cobro_de_reserva;
DROP FUNCTION public.anulacion_de_sena_facturada();
CREATE OR REPLACE FUNCTION facturacion_de_estadia_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.hecha_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la factura de la estadía la pide la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'facturacion_persona_del_contexto';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.comprobante c
     WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id AND c.clase = 'FACTURA'
       AND c.origen_tipo IN ('ESTADIA', 'REEMISION_DE_ESTADIA') AND c.origen_id = NEW.id::text
  ) THEN
    RAISE EXCEPTION 'la factura es la que se pidió para esta facturación' USING ERRCODE = '23514', CONSTRAINT = 'facturacion_de_su_comprobante';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION cargo_facturado_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cargo public.cargo_de_folio%ROWTYPE;
BEGIN
  -- Con `read committed` una anulación `serializable` simultánea no vería esta factura: el alta exige serializable.
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'facturar noches exige una transacción serializable' USING ERRCODE = '25000', CONSTRAINT = 'cargo_facturado_aislamiento';
  END IF;
  -- CONTRATO: quien factura inserta sus cargos ORDENADOS por `cargo_id`. Esta fila se toma FOR UPDATE; dos facturas con cargos en común y distinto orden se trabarían entre sí (40P01).
  -- Un 40001 o 40P01 se reintenta: la clave de la facturación hace seguro repetir.
  -- La noche se toma: anularla a la vez espera, o esta espera a la anulación.
  SELECT * INTO v_cargo FROM public.cargo_de_folio c
   WHERE c.id = NEW.cargo_id AND c.empresa_id = NEW.empresa_id AND c.folio_id = NEW.folio_id FOR UPDATE;
  IF NOT FOUND OR v_cargo.estadia_id <> NEW.estadia_id OR v_cargo.origen NOT IN ('NOCHE_LIQUIDADA', 'NOCHE_NO_DORMIDA', 'CONSUMO')
     OR v_cargo.anula_cargo_id IS NOT NULL OR v_cargo.anulado_por_id IS NOT NULL THEN
    RAISE EXCEPTION 'se factura un cargo vivo de la cuenta de esa estadía' USING ERRCODE = '23514', CONSTRAINT = 'cargo_facturado_de_su_noche';
  END IF;
  IF (v_cargo.origen = 'CONSUMO') <> (NEW.origen_del_tipo IS NULL) THEN
    RAISE EXCEPTION 'el origen del tipo va en las noches y no en los consumos' USING ERRCODE = '23514', CONSTRAINT = 'cargo_facturado_tipo_ck';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.cargo_facturado cf
      JOIN public.facturacion_de_estadia f ON f.id = cf.facturacion_id AND f.empresa_id = cf.empresa_id
     WHERE cf.empresa_id = NEW.empresa_id AND cf.cargo_id = NEW.cargo_id
       AND public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
  ) THEN
    RAISE EXCEPTION 'ese cargo ya está facturado' USING ERRCODE = '23505', CONSTRAINT = 'cargo_facturado_un_vigente_uk';
  END IF;
  SELECT count(*) + 1 INTO NEW.vuelta FROM public.cargo_facturado cf WHERE cf.empresa_id = NEW.empresa_id AND cf.cargo_id = NEW.cargo_id;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION facturacion_de_estadia_verificar_total() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_facturacion uuid;
  v_suma numeric;
  v_total numeric;
BEGIN
  IF TG_TABLE_NAME = 'facturacion_de_estadia' THEN
    v_facturacion := NEW.id;
  ELSE
    v_facturacion := NEW.facturacion_id;
  END IF;
  SELECT sum(c.importe) INTO v_suma FROM public.cargo_facturado cf
    JOIN public.cargo_de_folio c ON c.id = cf.cargo_id AND c.empresa_id = cf.empresa_id
   WHERE cf.empresa_id = NEW.empresa_id AND cf.facturacion_id = v_facturacion;
  SELECT m.total INTO v_total FROM public.facturacion_de_estadia f
    JOIN public.comprobante m ON m.id = f.comprobante_id AND m.empresa_id = f.empresa_id
   WHERE f.empresa_id = NEW.empresa_id AND f.id = v_facturacion;
  IF v_suma IS NULL OR v_suma IS DISTINCT FROM v_total THEN
    RAISE EXCEPTION 'los cargos facturados suman el total de la factura' USING ERRCODE = '23514', CONSTRAINT = 'facturacion_total_de_sus_noches';
  END IF;
  RETURN NULL;
END
$$;

CREATE OR REPLACE FUNCTION cargo_facturado_frenar_anulacion() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM 1 FROM public.cargo_de_folio c WHERE c.id = NEW.anula_cargo_id AND c.empresa_id = NEW.empresa_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.cargo_facturado cf
      JOIN public.facturacion_de_estadia f ON f.id = cf.facturacion_id AND f.empresa_id = cf.empresa_id
     WHERE cf.empresa_id = NEW.empresa_id AND cf.cargo_id = NEW.anula_cargo_id
       AND public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
  ) THEN
    RAISE EXCEPTION 'un cargo facturado no se anula' USING ERRCODE = '23514', CONSTRAINT = 'cargo_facturado_no_se_anula';
  END IF;
  RETURN NEW;
END
$$;

-- La pregunta de la factura T vuelve a la de 0302 (si 0302 sigue aplicada).
DO $do$
BEGIN
  IF to_regclass('public.factura_t_de_estadia') IS NOT NULL THEN
    CREATE OR REPLACE FUNCTION public.cargo_en_factura_del_sistema(p_empresa uuid, p_cargo uuid) RETURNS boolean LANGUAGE sql STABLE
      SET search_path = pg_catalog, public, pg_temp AS
    $$
      SELECT EXISTS (SELECT 1 FROM public.cargo_facturado cf
                       JOIN public.facturacion_de_estadia f ON f.id = cf.facturacion_id AND f.empresa_id = cf.empresa_id
                      WHERE cf.empresa_id = p_empresa AND cf.cargo_id = p_cargo
                        AND (f.comprobante_id IS NULL OR public.factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)))
    $$;
  END IF;
END
$do$;

DROP TRIGGER factura_de_sena_sin_borrado ON public.factura_de_sena;
DROP TRIGGER factura_de_sena_sin_truncate ON public.factura_de_sena;
DROP TRIGGER sena_descontada_sin_borrado ON public.sena_descontada;
DROP TRIGGER sena_descontada_sin_truncate ON public.sena_descontada;
DROP FUNCTION public.sena_facturada_en_firme(uuid, uuid);
DROP FUNCTION public.sena_descontada_vigente(uuid, uuid);
DROP FUNCTION public.facturacion_de_estadia_sigue_valiendo(uuid, uuid);
DROP TABLE public.sena_descontada;
DROP TABLE public.factura_de_sena;
DROP FUNCTION public.sena_descontada_validar_alta();
DROP FUNCTION public.sena_descontada_verificar_tope();
DROP FUNCTION public.factura_de_sena_validar_alta();
DROP FUNCTION public.nota_de_sena_validar_alta();

ALTER TABLE public.facturacion_de_estadia ALTER COLUMN comprobante_id SET NOT NULL;
ALTER TABLE public.cobro_de_reserva DROP CONSTRAINT cobro_de_reserva_de_su_estadia_uk;
ALTER TABLE public.comprobante DROP CONSTRAINT comprobante_origen_tipo_ck;
ALTER TABLE public.comprobante ADD CONSTRAINT comprobante_origen_tipo_ck CHECK (origen_tipo IN
  ('MANUAL', 'EJEMPLAR_DE_TICKET', 'REEMISION_DE_TICKET', 'PROPINA_DE_TICKET', 'CORRECCION_DE_TICKET', 'SUSCRIPCION', 'ESTADIA', 'REEMISION_DE_ESTADIA'));

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0303_sena_en_la_factura.sql';
  END IF;
END
$$;
