-- 0210_cierre_de_pedido: CERRAR un pedido de pago para que deje de recibir respuestas por correo (Compras; tramo 4). Decisión del dueño (18/12/2026, vía Padre): gerente y administrador cierran un pedido con el permiso de anular que ya existe y lo que llega a un
-- pedido cerrado se DESCARTA y se cuenta, sin guardarse (el caso de uso de la ingesta lo decide al mirar esta tabla). Sin reapertura en esta versión: cerrar es una decisión consciente y la tabla es de solo inserción (reabrir, si el dueño lo pide, es otra migración aditiva).
-- ADITIVA: una tabla nueva; ninguna columna, función ni fila existente se toca. Reversión aparte (`migraciones/reversiones/0210_revertir_cierre_de_pedido.sql`; FRENA con filas: son cierres decididos por una persona).
--  * Un pedido se cierra UNA sola vez: única `(empresa_id, pedido_id)`; el mismo cierre repetido (clic doble, reintento) es la misma fila: el caso de uso usa ON CONFLICT DO NOTHING y no audita de nuevo.
--  * Solo un pedido ORIGINAL de la misma empresa (un espejo de anulación no se cierra), y la persona es la del contexto firmado (nadie cierra a nombre de otra).
--  * Solo inserción, INSERT por columna, RLS activa y forzada, sin UPDATE, DELETE ni TRUNCATE (ni para el dueño). UUID v7 (regla desde 0180).
-- DEPENDE de 0001, 0025 y 0196 (`pedido_de_pago`); se comprueba al empezar. Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).
DO $$
BEGIN
  IF to_regclass('public.pedido_de_pago') IS NULL OR to_regclass('public.empresa') IS NULL OR to_regclass('public.persona') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pedernal_app')
     OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL
     OR to_regprocedure('public.solo_insercion()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('pg_catalog.uuidv7()') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.pedido_de_pago'::regclass AND attname = 'anula_a' AND NOT attisdropped) THEN
    RAISE EXCEPTION 'el cierre de pedidos requiere 0001, 0025 y 0196 aplicadas antes y Postgres 18 (uuidv7)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.cierre_de_pedido') IS NOT NULL THEN
    RAISE EXCEPTION 'el cierre de pedidos nace en 0210: la tabla ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE cierre_de_pedido (
  id            uuid NOT NULL DEFAULT uuidv7(),
  empresa_id    uuid NOT NULL REFERENCES empresa (id),
  pedido_id     uuid NOT NULL,
  cerrado_por   uuid NOT NULL REFERENCES persona (id),
  cerrado_en    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cierre_de_pedido_pkey PRIMARY KEY (id),
  CONSTRAINT cierre_pedido_uk UNIQUE (empresa_id, pedido_id),
  CONSTRAINT cierre_pedido_fkey FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedido_de_pago (id, empresa_id)
);

-- Solo un pedido ORIGINAL de la misma empresa se cierra (un espejo de anulación no es un pedido al que se responda).
CREATE FUNCTION cierre_de_pedido_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_pedido public.pedido_de_pago%ROWTYPE;
BEGIN
  SELECT * INTO v_pedido FROM public.pedido_de_pago WHERE id = NEW.pedido_id AND empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_pedido.anula_a IS NOT NULL THEN
    RAISE EXCEPTION 'solo se cierra un pedido original de la empresa' USING ERRCODE = '23514', CONSTRAINT = 'cierre_pedido_original';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER cierre_alta BEFORE INSERT ON cierre_de_pedido FOR EACH ROW EXECUTE FUNCTION cierre_de_pedido_validar_alta();
CREATE TRIGGER cierre_solo_insercion BEFORE UPDATE OR DELETE ON cierre_de_pedido FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER cierre_sin_truncate BEFORE TRUNCATE ON cierre_de_pedido FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- ---------------------------------------------------------------------------------------------
-- Privilegios por columna (sin UPDATE ni DELETE) y RLS activa y forzada
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON cierre_de_pedido FROM PUBLIC;
GRANT SELECT ON cierre_de_pedido TO pedernal_app;
GRANT INSERT (id, empresa_id, pedido_id, cerrado_por) ON cierre_de_pedido TO pedernal_app;
ALTER TABLE cierre_de_pedido ENABLE ROW LEVEL SECURITY;
ALTER TABLE cierre_de_pedido FORCE ROW LEVEL SECURITY;
CREATE POLICY cierre_leer ON cierre_de_pedido FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY cierre_alta ON cierre_de_pedido FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND cerrado_por IS NOT DISTINCT FROM (SELECT app_persona_id()));
