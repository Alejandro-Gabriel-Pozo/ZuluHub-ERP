-- 0361_motivos_de_cortesia: la lista «CORTESIA» en los motivos de cada empresa (0290) y el motivo que queda en el ticket al cerrar una cortesía (dueño, 29/12/2026: motivo OPCIONAL, de la lista; DEC-VEN-182).
-- REQUIERE la 0290. La reversión de la 0290 frena hasta revertir antes la 0361 (los cuatro motivos sembrados no son el «Otro» fijo).
-- Solo agrega: un tipo de motivo, sus filas por empresa («Otro» y cuatro de partida que cada empresa adapta, SUPUESTO a confirmar), el reemplazo de la función y la política que siembran a las
-- empresas nuevas, y la tabla `cortesia_de_ticket`. No toca filas existentes. Reversión: `migraciones/reversiones/0361_revertir_motivos_de_cortesia.sql`.
DO $$
BEGIN
  IF to_regclass('public.motivo') IS NULL OR to_regclass('public.motivo_tipo') IS NULL OR to_regprocedure('public.motivo_validar_uso()') IS NULL
     OR to_regclass('public.ticket') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL THEN
    RAISE EXCEPTION '0361 necesita 0028 y 0290 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

LOCK TABLE motivo IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE empresa IN SHARE MODE;

-- RLS FORZADA y sin política para el dueño sin BYPASSRLS (el de Neon): no vería las empresas. Se suelta la fuerza solo acá y se restituye en la misma transacción.
ALTER TABLE empresa NO FORCE ROW LEVEL SECURITY;
ALTER TABLE motivo NO FORCE ROW LEVEL SECURITY;
ALTER TABLE motivo_tipo NO FORCE ROW LEVEL SECURITY;

INSERT INTO motivo_tipo (lista, tipo, necesario, de_otro) VALUES ('CORTESIA', 'CORTESIA', true, true);

INSERT INTO motivo (empresa_id, lista, tipo, texto, fijo)
SELECT e.id, 'CORTESIA', 'CORTESIA', v.texto, v.fijo
  FROM empresa e
 CROSS JOIN (VALUES ('Otro', true), ('Invitación de la casa', false), ('Comida de personal', false), ('Promoción', false), ('Compensación', false)) AS v (texto, fijo)
ON CONFLICT DO NOTHING;

ALTER TABLE motivo_tipo FORCE ROW LEVEL SECURITY;
ALTER TABLE motivo FORCE ROW LEVEL SECURITY;
ALTER TABLE empresa FORCE ROW LEVEL SECURITY;

-- Las empresas nuevas reciben lo mismo. La plataforma solo puede sembrar «Otro» y estos cuatro nombres.
CREATE OR REPLACE FUNCTION motivo_sembrar_otro() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  INSERT INTO public.motivo (empresa_id, lista, tipo, texto, fijo)
  SELECT NEW.id, t.lista, t.tipo, 'Otro', true FROM public.motivo_tipo t WHERE t.de_otro
  ON CONFLICT DO NOTHING;
  INSERT INTO public.motivo (empresa_id, lista, tipo, texto, fijo)
  SELECT NEW.id, 'CORTESIA', 'CORTESIA', v.texto, false
    FROM (VALUES ('Invitación de la casa'), ('Comida de personal'), ('Promoción'), ('Compensación')) AS v (texto)
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END
$$;
ALTER POLICY motivo_plataforma_sembrar ON motivo WITH CHECK (
  (fijo AND texto = 'Otro') OR (NOT fijo AND lista = 'CORTESIA' AND texto IN ('Invitación de la casa', 'Comida de personal', 'Promoción', 'Compensación'))
);

-- El motivo de la cortesía de un ticket: a lo sumo uno, se escribe al cerrar la cuenta y no se cambia. El texto es el del momento (lo controla `motivo_validar_uso`; «Otro» pide detalle).
CREATE TABLE cortesia_de_ticket (
  empresa_id uuid NOT NULL,
  ticket_id  uuid NOT NULL,
  motivo_id  uuid NOT NULL,
  motivo     text NOT NULL,
  detalle    text,
  CONSTRAINT cortesia_de_ticket_pkey PRIMARY KEY (empresa_id, ticket_id),
  CONSTRAINT cortesia_de_ticket_ticket_fkey FOREIGN KEY (ticket_id, empresa_id) REFERENCES ticket (id, empresa_id),
  CONSTRAINT cortesia_de_ticket_motivo_fkey FOREIGN KEY (empresa_id, motivo_id) REFERENCES motivo (empresa_id, id),
  CONSTRAINT cortesia_de_ticket_detalle_ck CHECK (detalle IS NULL OR texto_de_catalogo_valido(detalle, 200))
);
CREATE TRIGGER cortesia_de_ticket_motivo BEFORE INSERT ON cortesia_de_ticket FOR EACH ROW EXECUTE FUNCTION motivo_validar_uso('CORTESIA', 'motivo', 'detalle');
CREATE TRIGGER cortesia_de_ticket_solo_insercion BEFORE UPDATE OR DELETE ON cortesia_de_ticket FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER cortesia_de_ticket_sin_truncate BEFORE TRUNCATE ON cortesia_de_ticket FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

REVOKE ALL ON cortesia_de_ticket FROM PUBLIC;
GRANT SELECT, INSERT ON cortesia_de_ticket TO pedernal_app;
ALTER TABLE cortesia_de_ticket ENABLE ROW LEVEL SECURITY;
ALTER TABLE cortesia_de_ticket FORCE ROW LEVEL SECURITY;
CREATE POLICY cortesia_de_ticket_app_leer ON cortesia_de_ticket FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY cortesia_de_ticket_app_alta ON cortesia_de_ticket FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
