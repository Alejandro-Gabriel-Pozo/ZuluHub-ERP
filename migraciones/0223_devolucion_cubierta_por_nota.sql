-- 0223_devolucion_cubierta_por_nota: «Nota de crédito pendiente» (dueño, 22/12/2026, hoja 5, pregunta 10): la devolución sin recepción separada queda marcada hasta que se registre la nota que la cubre.
-- ADITIVA: una columna con valor constante (sin reescribir la tabla, bloqueo corto) y una tabla nueva de solo inserción. No rellena ni marca las devoluciones ya cargadas (podrían tener su nota cargada
-- sin vínculo y mostrarían un pendiente falso): quedan en `false`.
--
-- Reglas:
--  * «Pendiente» = `nota_pendiente` AND devolución CONFIRMADA AND sin ninguna nota REGISTRADA que la cubra. Si la nota se anula, vuelve a pendiente sin escribir nada.
--  * Una devolución tiene a lo sumo UNA nota vigente. No puede ser un UNIQUE (la anulación vive en el comprobante): la impone el disparador bajo un candado por devolución. La MISMA nota repetida no
--    pasa por ese control: la resuelve el UNIQUE (empresa, devolución, nota).
--  * Reversión: `migraciones/reversiones/0223_revertir_devolucion_cubierta_por_nota.sql`, que FRENA si hay vínculos o devoluciones marcadas.

DO $$
BEGIN
  IF to_regclass('public.devolucion_a_proveedor') IS NULL OR to_regclass('public.comprobante_de_proveedor') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL
     OR to_regprocedure('public.solo_insercion()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL THEN
    RAISE EXCEPTION 'la nota de crédito pendiente requiere las devoluciones y los comprobantes del proveedor aplicados antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.devolucion_cubierta_por_nota') IS NOT NULL THEN
    RAISE EXCEPTION 'devolucion_cubierta_por_nota nace en 0223 y ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE devolucion_a_proveedor ADD COLUMN nota_pendiente boolean NOT NULL DEFAULT false;
-- Sin UPDATE; además `compras_devolucion_cambia` ya la hace inmutable (no está entre las columnas libres).
GRANT INSERT (nota_pendiente) ON devolucion_a_proveedor TO pedernal_app;

CREATE TABLE devolucion_cubierta_por_nota (
  id             uuid NOT NULL DEFAULT uuidv7(),
  empresa_id     uuid NOT NULL REFERENCES empresa (id),
  devolucion_id  uuid NOT NULL,
  nota_id        uuid NOT NULL,
  registrado_en  timestamptz NOT NULL DEFAULT now(),
  registrado_por uuid NOT NULL REFERENCES persona (id),
  CONSTRAINT devolucion_cubierta_por_nota_pkey PRIMARY KEY (empresa_id, id),
  CONSTRAINT devolucion_cubierta_una_vez_uk UNIQUE (empresa_id, devolucion_id, nota_id),
  CONSTRAINT devolucion_cubierta_devolucion_fkey FOREIGN KEY (devolucion_id, empresa_id) REFERENCES devolucion_a_proveedor (id, empresa_id),
  CONSTRAINT devolucion_cubierta_nota_fkey FOREIGN KEY (nota_id, empresa_id) REFERENCES comprobante_de_proveedor (id, empresa_id)
);
CREATE INDEX devolucion_cubierta_nota_ix ON devolucion_cubierta_por_nota (empresa_id, nota_id);

CREATE FUNCTION devolucion_cubierta_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_proveedor uuid;
  v_estado text;
BEGIN
  IF NEW.registrado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el vínculo lo registra la persona del contexto' USING ERRCODE = '42501';
  END IF;
  -- Dos notas a la vez sobre la misma devolución se serializan: la segunda ve el vínculo de la primera.
  PERFORM pg_advisory_xact_lock(hashtextextended('nc-devolucion:' || NEW.empresa_id::text || ':' || NEW.devolucion_id::text, 0));
  SELECT d.proveedor_id, d.estado INTO v_proveedor, v_estado FROM public.devolucion_a_proveedor d WHERE d.id = NEW.devolucion_id AND d.empresa_id = NEW.empresa_id;
  IF v_proveedor IS NULL OR v_estado IS DISTINCT FROM 'CONFIRMADA' THEN
    RAISE EXCEPTION 'la devolución no existe o está anulada' USING ERRCODE = '23514', CONSTRAINT = 'devolucion_cubierta_devolucion_vigente';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.comprobante_de_proveedor n
                  WHERE n.id = NEW.nota_id AND n.empresa_id = NEW.empresa_id AND n.clase = 'NOTA_DE_CREDITO' AND n.estado = 'REGISTRADO' AND n.proveedor_id = v_proveedor) THEN
    RAISE EXCEPTION 'solo cubre una nota de crédito vigente del mismo proveedor' USING ERRCODE = '23514', CONSTRAINT = 'devolucion_cubierta_nota_del_proveedor';
  END IF;
  IF EXISTS (SELECT 1 FROM public.devolucion_cubierta_por_nota c
               JOIN public.comprobante_de_proveedor n ON n.id = c.nota_id AND n.empresa_id = c.empresa_id
              WHERE c.empresa_id = NEW.empresa_id AND c.devolucion_id = NEW.devolucion_id AND c.nota_id <> NEW.nota_id AND n.estado = 'REGISTRADO') THEN
    RAISE EXCEPTION 'la devolución ya está cubierta por otra nota' USING ERRCODE = '23505', CONSTRAINT = 'devolucion_cubierta_una_nota_vigente';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER devolucion_cubierta_alta BEFORE INSERT ON devolucion_cubierta_por_nota FOR EACH ROW EXECUTE FUNCTION devolucion_cubierta_validar_alta();
CREATE TRIGGER devolucion_cubierta_solo_insercion BEFORE UPDATE OR DELETE ON devolucion_cubierta_por_nota FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER devolucion_cubierta_sin_truncate BEFORE TRUNCATE ON devolucion_cubierta_por_nota FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

GRANT SELECT ON devolucion_cubierta_por_nota TO pedernal_app;
GRANT INSERT (empresa_id, devolucion_id, nota_id, registrado_por) ON devolucion_cubierta_por_nota TO pedernal_app;

ALTER TABLE devolucion_cubierta_por_nota ENABLE ROW LEVEL SECURITY;
ALTER TABLE devolucion_cubierta_por_nota FORCE ROW LEVEL SECURITY;
CREATE POLICY devolucion_cubierta_leer ON devolucion_cubierta_por_nota FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY devolucion_cubierta_alta ON devolucion_cubierta_por_nota FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND registrado_por IS NOT DISTINCT FROM (SELECT app_persona_id()));
