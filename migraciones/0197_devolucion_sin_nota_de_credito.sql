-- 0197_devolucion_sin_nota_de_credito: C2 (dueño, 17/12/2026): devolver dinero de un ticket FACTURADO exige la nota de crédito correspondiente, salvo con un permiso explícito
-- (`devoluciones.registrar_sin_nota_de_credito`, solo gerente). La excepción exige un motivo y deja quién la autorizó, cuándo y el importe.
--
-- Es ADITIVA: crea UNA tabla nueva, `devolucion_sin_nota_de_credito`, y nada más. No cambia ninguna fila ni restricción existente, no rellena nada.
--   Una fila por pedido de devolución (`devolucion_id`) hecho SIN nota de crédito. Las devoluciones de tickets sin factura, o respaldadas por una nota autorizada, NO dejan fila.
--   Si la devolución se anula, la fila queda (no se borra, se lee como anulada porque sus actos lo están: la misma regla de siempre, DM-1).
-- Reglas: solo inserción (nadie recibe UPDATE ni DELETE y los disparadores los frenan aun al dueño de la base), INSERT por columna, RLS activa y FORZADA con una política
--   por comando, toda única con `empresa_id`, clave foránea a la empresa y a la persona, `id` con `uuidv7()` (CLAUDE.md, desde 0180), ninguna función SECURITY DEFINER,
--   `search_path` fijo y tablas con `public.`.
-- Cerradura de la base (`devolucion_sin_nota_validar_alta`): el pedido existe (sus actos de `movimiento_de_dinero`), es de la cobranza que dice, su importe es la SUMA de sus líneas
--   y quien lo autoriza es quien lo registró. Así no se puede justificar una devolución ajena ni por otro importe.
-- Reversión: `migraciones/reversiones/0197_revertir_devolucion_sin_nota_de_credito.sql` — FRENA si hay filas (son registros de autorización: no se descartan sin decisión del dueño).
-- DEPENDE de 0091 y 0114 (`movimiento_de_dinero` con `devolucion_id`). Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).

DO $$
BEGIN
  IF to_regclass('public.movimiento_de_dinero') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'movimiento_de_dinero' AND column_name = 'devolucion_id')
     OR to_regprocedure('pg_catalog.uuidv7()') IS NULL THEN
    RAISE EXCEPTION '0197 necesita 0091 y 0114 aplicadas antes y Postgres 18 (uuidv7)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.devolucion_sin_nota_de_credito') IS NOT NULL THEN
    RAISE EXCEPTION 'la devolución sin nota de crédito nace en 0197: la tabla ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE devolucion_sin_nota_de_credito (
  id               uuid NOT NULL DEFAULT uuidv7(),
  empresa_id       uuid NOT NULL,
  devolucion_id    uuid NOT NULL,                       -- el pedido de devolución (`movimiento_de_dinero.devolucion_id`)
  cobranza_id      uuid NOT NULL,                       -- la cobranza del ticket que se devolvió
  importe          numeric(18,2) NOT NULL,              -- el total del pedido (Σ de sus líneas), en positivo
  moneda           char(3) NOT NULL DEFAULT 'ARS',
  motivo           text NOT NULL,                       -- por qué se devolvió sin la nota de crédito (obligatorio)
  autorizada_por   uuid NOT NULL,                       -- la persona que usó el permiso
  autorizada_en    timestamptz NOT NULL,                -- el `ahora` de la aplicación, no now()
  creado_en        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT devolucion_sin_nota_pkey PRIMARY KEY (empresa_id, id),
  CONSTRAINT devolucion_sin_nota_devolucion_uk UNIQUE (empresa_id, devolucion_id),
  CONSTRAINT devolucion_sin_nota_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT devolucion_sin_nota_persona_fkey FOREIGN KEY (autorizada_por) REFERENCES persona (id),
  CONSTRAINT devolucion_sin_nota_importe_ck CHECK (importe > 0 AND importe <= 999999999.99),
  CONSTRAINT devolucion_sin_nota_moneda_ck CHECK (moneda = 'ARS'),
  -- La misma lista de permitidos y el mismo largo que el motivo de caja (`movimiento_caja_motivo_ck`, 0027).
  CONSTRAINT devolucion_sin_nota_motivo_ck CHECK (
    motivo = btrim(motivo) AND char_length(motivo) BETWEEN 1 AND 500
    AND motivo ~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9 .,;:!?¿¡()/%$#&''"°ºª+*_-]+$'
  )
);

-- Alta: el pedido existe, es de esa cobranza, su importe es la suma de sus líneas y lo autoriza quien lo registró.
CREATE FUNCTION devolucion_sin_nota_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_lineas integer;
  v_suma numeric;
  v_ajenas integer;
BEGIN
  SELECT count(*), coalesce(sum(m.importe), 0),
         count(*) FILTER (WHERE m.devuelve_origen_id IS DISTINCT FROM NEW.cobranza_id OR m.registrado_por IS DISTINCT FROM NEW.autorizada_por)
    INTO v_lineas, v_suma, v_ajenas
    FROM public.movimiento_de_dinero m
   WHERE m.empresa_id = NEW.empresa_id AND m.devolucion_id = NEW.devolucion_id AND m.sentido = 'SALIDA';
  IF v_lineas = 0 OR v_ajenas > 0 OR v_suma IS DISTINCT FROM NEW.importe THEN
    RAISE EXCEPTION 'devolucion_sin_nota_incoherente: el pedido % no existe, no es de la cobranza %, no lo registró quien lo autoriza o su importe no es la suma de sus líneas', NEW.devolucion_id, NEW.cobranza_id
      USING ERRCODE = '23514', CONSTRAINT = 'devolucion_sin_nota_incoherente';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER devolucion_sin_nota_alta BEFORE INSERT ON devolucion_sin_nota_de_credito FOR EACH ROW EXECUTE FUNCTION devolucion_sin_nota_validar_alta();
-- Solo inserción, aun para el dueño de la base.
CREATE TRIGGER devolucion_sin_nota_solo_insercion BEFORE UPDATE OR DELETE ON devolucion_sin_nota_de_credito FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER devolucion_sin_nota_sin_truncate BEFORE TRUNCATE ON devolucion_sin_nota_de_credito FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- Privilegios: lectura e INSERT por columna; nadie recibe UPDATE ni DELETE. Solo la aplicación.
REVOKE ALL ON devolucion_sin_nota_de_credito FROM PUBLIC;
GRANT SELECT ON devolucion_sin_nota_de_credito TO pedernal_app;
GRANT INSERT (empresa_id, devolucion_id, cobranza_id, importe, moneda, motivo, autorizada_por, autorizada_en)
  ON devolucion_sin_nota_de_credito TO pedernal_app;

ALTER TABLE devolucion_sin_nota_de_credito ENABLE ROW LEVEL SECURITY;
ALTER TABLE devolucion_sin_nota_de_credito FORCE ROW LEVEL SECURITY;
CREATE POLICY devolucion_sin_nota_app_leer ON devolucion_sin_nota_de_credito FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY devolucion_sin_nota_app_alta ON devolucion_sin_nota_de_credito FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
