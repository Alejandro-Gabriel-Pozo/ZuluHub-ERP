-- 0259_cobro_de_reserva: el vínculo entre una ESTADÍA y cada cobro de SEÑA hecho por ella (tramo T5 de Reservas, PR 1; dueño 28/12/2026).
-- Es ADITIVA: una tabla nueva y sus disparadores; no toca filas ni funciones existentes. No guarda el importe: la plata es del ingreso de dinero de Caja (una sola fuente).
--
-- Reglas de esta migración (las mismas de 0001 en adelante):
--  * Su reversión es un script aparte, revisado: `migraciones/reversiones/0259_revertir_cobro_de_reserva.sql`. FRENA (55000) si la tabla tiene filas.
--  * Ninguna función SECURITY DEFINER. Toda función fija `search_path` y califica sus tablas con `public.`. Nadie recibe UPDATE, DELETE ni TRUNCATE. RLS activa y FORZADA; una política por comando.
--    Toda clave foránea entre tablas de empresa es COMPUESTA. `id` con `uuidv7()` (lo manda la app: es la idempotencia del cobro).
--  * DEPENDE de 0001, 0034 (`parte`), 0091 (`movimiento_de_dinero`), 0092 y 0182 (el libro y la clase SEÑA), 0173 (`estadia`), 0213 (`renglon_pactado`) y 0214 (la cuenta).
--
-- Decisiones de diseño (probadas por `test/integracion/reservas-cobro-casos.ts`):
--  C1. Una fila por cobro, solo alta. El ingreso de dinero y el asiento de la seña van en la MISMA transacción; cada uno sirve a UN cobro.
--  C2. El ingreso es una ENTRADA de la sucursal de la estadía; el asiento es una SEÑA original, de ese ingreso y del cliente de la estadía. No se cobra una estadía cancelada o que no se presentó.
--  C3. TOPE: lo cobrado de una estadía no pasa lo que debe (cargos de su cuenta más noches pactadas sin pasar). Una noche sin precio no se cobra. La estadía se toma FOR UPDATE y se exige serializable.
--      El tope se controla al cobrar; bajar un precio después puede dejar saldo a favor del huésped (se ve en la cuenta).

DO $$
BEGIN
  IF to_regclass('public.estadia') IS NULL OR to_regclass('public.parte') IS NULL OR to_regclass('public.movimiento_de_dinero') IS NULL
     OR to_regclass('public.asiento_de_saldo') IS NULL OR to_regclass('public.renglon_pactado') IS NULL OR to_regclass('public.cargo_de_folio') IS NULL
     OR to_regprocedure('public.solo_insercion()') IS NULL OR to_regprocedure('public.sin_borrado()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('pg_catalog.uuidv7()') IS NULL THEN
    RAISE EXCEPTION '0259 requiere 0001, 0034, 0091, 0092, 0173, 0182, 0213 y 0214 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.cobro_de_reserva') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla de 0259 ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE cobro_de_reserva (
  id               uuid NOT NULL DEFAULT uuidv7(),
  empresa_id       uuid NOT NULL,
  sucursal_id      uuid NOT NULL,
  estadia_id       uuid NOT NULL,
  cliente_parte_id uuid NOT NULL,
  ingreso_id       uuid NOT NULL,   -- el ingreso de dinero de Caja: de ahí sale el importe
  asiento_id       uuid NOT NULL,   -- la seña en la cuenta del cliente
  huella           text NOT NULL,
  cobrado_por      uuid NOT NULL,
  cobrado_en       timestamptz NOT NULL,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cobro_de_reserva_pkey PRIMARY KEY (id),
  CONSTRAINT cobro_de_reserva_ingreso_uk UNIQUE (empresa_id, ingreso_id),
  CONSTRAINT cobro_de_reserva_asiento_uk UNIQUE (empresa_id, asiento_id),
  CONSTRAINT cobro_de_reserva_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT cobro_de_reserva_estadia_fkey FOREIGN KEY (estadia_id, empresa_id, sucursal_id) REFERENCES estadia (id, empresa_id, sucursal_id),
  CONSTRAINT cobro_de_reserva_cliente_fkey FOREIGN KEY (cliente_parte_id, empresa_id) REFERENCES parte (id, empresa_id),
  CONSTRAINT cobro_de_reserva_ingreso_fkey FOREIGN KEY (empresa_id, ingreso_id) REFERENCES movimiento_de_dinero (empresa_id, id),
  CONSTRAINT cobro_de_reserva_asiento_fkey FOREIGN KEY (empresa_id, asiento_id) REFERENCES asiento_de_saldo (empresa_id, id),
  CONSTRAINT cobro_de_reserva_cobrado_por_fkey FOREIGN KEY (cobrado_por) REFERENCES persona (id),
  CONSTRAINT cobro_de_reserva_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$')
);
CREATE INDEX cobro_de_reserva_estadia_ix ON cobro_de_reserva (empresa_id, estadia_id, cobrado_en, id);

CREATE FUNCTION cobro_de_reserva_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estadia public.estadia%ROWTYPE;
BEGIN
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'cobrar una estadía exige una transacción serializable' USING ERRCODE = '25000', CONSTRAINT = 'cobro_de_reserva_aislamiento';
  END IF;
  IF NEW.cobrado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el cobro lo hace la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'cobro_de_reserva_persona_del_contexto';
  END IF;
  -- La estadía se toma: dos cobros a la vez, o cancelarla mientras se cobra, esperan.
  SELECT * INTO v_estadia FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR UPDATE;
  IF NOT FOUND OR v_estadia.estado NOT IN ('CONFIRMADA', 'EN_CASA', 'FINALIZADA') THEN
    RAISE EXCEPTION 'no se cobra una estadía cancelada o que no se presentó' USING ERRCODE = '23514', CONSTRAINT = 'cobro_de_reserva_estadia_viva';
  END IF;
  IF v_estadia.parte_id IS DISTINCT FROM NEW.cliente_parte_id THEN
    RAISE EXCEPTION 'la seña es del cliente de la estadía' USING ERRCODE = '23514', CONSTRAINT = 'cobro_de_reserva_cliente_de_la_estadia';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.movimiento_de_dinero m
     WHERE m.empresa_id = NEW.empresa_id AND m.id = NEW.ingreso_id AND m.sentido = 'ENTRADA' AND m.sucursal_id = NEW.sucursal_id
  ) THEN
    RAISE EXCEPTION 'el cobro es un ingreso de dinero de la sucursal de la estadía' USING ERRCODE = '23514', CONSTRAINT = 'cobro_de_reserva_ingreso_de_la_sucursal';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.asiento_de_saldo a
     WHERE a.empresa_id = NEW.empresa_id AND a.id = NEW.asiento_id AND a.clase = 'SENA' AND a.anula_a IS NULL
       AND a.origen_tipo = 'caja.movimiento_de_dinero' AND a.origen_id = NEW.ingreso_id AND a.parte_id = NEW.cliente_parte_id
  ) THEN
    RAISE EXCEPTION 'el asiento es la seña de ese ingreso y de ese cliente' USING ERRCODE = '23514', CONSTRAINT = 'cobro_de_reserva_sena_de_su_ingreso';
  END IF;
  RETURN NEW;
END
$$;

-- Al confirmar: lo cobrado de la estadía no pasa lo que debe.
CREATE FUNCTION cobro_de_reserva_verificar_tope() RETURNS trigger LANGUAGE plpgsql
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

CREATE TRIGGER cobro_de_reserva_alta BEFORE INSERT ON cobro_de_reserva FOR EACH ROW EXECUTE FUNCTION cobro_de_reserva_validar_alta();
CREATE TRIGGER cobro_de_reserva_solo_insercion BEFORE UPDATE ON cobro_de_reserva FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER cobro_de_reserva_sin_borrado BEFORE DELETE ON cobro_de_reserva FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER cobro_de_reserva_sin_truncate BEFORE TRUNCATE ON cobro_de_reserva FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE CONSTRAINT TRIGGER cobro_de_reserva_con_tope AFTER INSERT ON cobro_de_reserva
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cobro_de_reserva_verificar_tope();

REVOKE ALL ON cobro_de_reserva FROM PUBLIC;
REVOKE ALL ON FUNCTION cobro_de_reserva_validar_alta(), cobro_de_reserva_verificar_tope() FROM PUBLIC;
GRANT SELECT ON cobro_de_reserva TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, estadia_id, cliente_parte_id, ingreso_id, asiento_id, huella, cobrado_por, cobrado_en) ON cobro_de_reserva TO pedernal_app;

ALTER TABLE cobro_de_reserva ENABLE ROW LEVEL SECURITY;
ALTER TABLE cobro_de_reserva FORCE ROW LEVEL SECURITY;
CREATE POLICY cobro_de_reserva_app_leer ON cobro_de_reserva FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY cobro_de_reserva_app_alta ON cobro_de_reserva FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
