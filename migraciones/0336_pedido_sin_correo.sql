-- 0336_pedido_sin_correo: Pagos funciona sin correo ni recepción configurados (DEC-COM-276): el pedido se arma sin destinatario, se descarga y se marca «enviado por otro medio».
-- ADITIVA: `destinatario` pasa a ser opcional (los pedidos ya guardados no cambian) y suma una tabla nueva. No borra ningún dato.
--  * Solo inserción (ni el dueño la modifica ni la borra); una sola marca por pedido.
--  * Solo se marca un pedido original y sin anular; bajo el mismo bloqueo por pedido que toman el envío y la anulación.
--  * Aislamiento: RLS forzada por empresa. Privilegios mínimos: la aplicación lee e inserta por columna.
-- Reversión aparte: `migraciones/reversiones/0336_revertir_pedido_sin_correo.sql` (FRENA si hay pedidos sin destinatario o marcas).

DO $$
BEGIN
  IF to_regclass('public.pedido_de_pago') IS NULL THEN
    RAISE EXCEPTION '0336 necesita los pedidos de pago (0196) aplicados antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.envio_por_otro_medio') IS NOT NULL THEN
    RAISE EXCEPTION '0336: envio_por_otro_medio ya existe' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE pedido_de_pago ALTER COLUMN destinatario DROP NOT NULL;

CREATE TABLE envio_por_otro_medio (
  empresa_id      uuid NOT NULL REFERENCES empresa (id),
  pedido_id       uuid NOT NULL,
  registrado_por  uuid NOT NULL REFERENCES persona (id),
  registrado_en   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT envio_por_otro_medio_pkey PRIMARY KEY (empresa_id, pedido_id),
  CONSTRAINT envio_por_otro_medio_pedido_fkey FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedido_de_pago (id, empresa_id)
);

CREATE FUNCTION envio_por_otro_medio_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.registrado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la marca la registra la persona del contexto' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('pedido-envio:' || NEW.empresa_id::text || ':' || NEW.pedido_id::text, 0));
  IF NOT EXISTS (SELECT 1 FROM public.pedido_de_pago p WHERE p.id = NEW.pedido_id AND p.empresa_id = NEW.empresa_id AND p.anula_a IS NULL)
     OR EXISTS (SELECT 1 FROM public.pedido_de_pago e WHERE e.empresa_id = NEW.empresa_id AND e.anula_a = NEW.pedido_id) THEN
    RAISE EXCEPTION 'solo se marca un pedido original y sin anular' USING ERRCODE = '23514', CONSTRAINT = 'envio_por_otro_medio_vigente_ck';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER envio_por_otro_medio_alta BEFORE INSERT ON envio_por_otro_medio FOR EACH ROW EXECUTE FUNCTION envio_por_otro_medio_validar_alta();
CREATE TRIGGER envio_por_otro_medio_solo_insercion BEFORE UPDATE OR DELETE ON envio_por_otro_medio FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER envio_por_otro_medio_sin_truncate BEFORE TRUNCATE ON envio_por_otro_medio FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

REVOKE ALL ON envio_por_otro_medio FROM PUBLIC;
GRANT SELECT ON envio_por_otro_medio TO pedernal_app;
GRANT INSERT (empresa_id, pedido_id, registrado_por) ON envio_por_otro_medio TO pedernal_app;

ALTER TABLE envio_por_otro_medio ENABLE ROW LEVEL SECURITY;
ALTER TABLE envio_por_otro_medio FORCE ROW LEVEL SECURITY;
CREATE POLICY envio_por_otro_medio_app_leer ON envio_por_otro_medio FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY envio_por_otro_medio_app_alta ON envio_por_otro_medio FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND registrado_por IS NOT DISTINCT FROM (SELECT app_persona_id()));
