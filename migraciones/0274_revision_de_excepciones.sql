-- 0274_revision_de_excepciones: marcar como revisada una excepción de «Para revisar» (dueño 30/12/2026: «marcar revisado» entra antes de migrar).
-- ADITIVA: una tabla, sus disparadores y un índice parcial sobre `auditoria_empresa`. No toca ninguna fila existente.
--
--  * Una excepción es un registro de `auditoria_empresa`. Cada marca o desmarca es una fila nueva (dueño, 26/12/2026, 8d: «Marcar y desmarcar queda registrado»); rige la última.
--  * `numero` es correlativo por registro y alterna marcar / desmarcar, empezando por marcar. Clave primaria (empresa, registro, número): de dos personas a la vez entra una sola.
--    La clave de idempotencia es única: el doble clic no suma filas.
--  * Quién y cuándo los fija la base. No se edita ni se borra.
--  * Quien la hizo no la marca ni la desmarca (dueño, 26/12/2026, 8b). Lo del sistema o de una carga (sin persona) lo revisa cualquiera con permiso.
--  * RLS activa y FORZADA; nadie recibe UPDATE, DELETE ni TRUNCATE.
--  * Índice parcial: la lista entra por las pocas acciones que son excepciones; la auditoría crece sin tope. Se crea sin CONCURRENTLY (corre dentro de la
--    transacción de la migración): frena las altas de auditoría mientras se arma.
--  * Reversión: `migraciones/reversiones/0274_revertir_revision_de_excepciones.sql`. FRENA (55000) si hay revisiones cargadas.

DO $$
BEGIN
  IF to_regclass('public.auditoria_empresa') IS NULL OR to_regclass('public.persona') IS NULL THEN
    RAISE EXCEPTION '0274 requiere la base inicial' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.revision_de_excepcion') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla de 0274 ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE revision_de_excepcion (
  empresa_id         uuid NOT NULL,
  auditoria_id       bigint NOT NULL,
  numero             integer NOT NULL,
  revisada           boolean NOT NULL,          -- true: marcó como revisada; false: desmarcó
  hecha_por          uuid NOT NULL,
  hecha_en           timestamptz NOT NULL DEFAULT now(),
  clave_idempotencia text NOT NULL,
  huella             text NOT NULL,
  CONSTRAINT revision_de_excepcion_pkey PRIMARY KEY (empresa_id, auditoria_id, numero),
  CONSTRAINT revision_de_excepcion_clave_uk UNIQUE (empresa_id, clave_idempotencia),
  CONSTRAINT revision_de_excepcion_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT revision_de_excepcion_auditoria_fkey FOREIGN KEY (auditoria_id) REFERENCES auditoria_empresa (id),
  CONSTRAINT revision_de_excepcion_persona_fkey FOREIGN KEY (hecha_por) REFERENCES persona (id),
  CONSTRAINT revision_de_excepcion_numero_ck CHECK (numero BETWEEN 1 AND 1000),
  CONSTRAINT revision_de_excepcion_alterna_ck CHECK (revisada = (numero % 2 = 1)),
  CONSTRAINT revision_de_excepcion_clave_ck CHECK (clave_idempotencia ~ '^[A-Za-z0-9_-]{16,128}$'),
  CONSTRAINT revision_de_excepcion_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$')
);

CREATE FUNCTION revision_de_excepcion_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  hecha record;
BEGIN
  IF NEW.hecha_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la revisión la marca la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'revision_de_excepcion_persona_del_contexto';
  END IF;
  IF NEW.hecha_en IS DISTINCT FROM now() THEN
    RAISE EXCEPTION 'una revisión no se antedata' USING ERRCODE = '23514', CONSTRAINT = 'revision_de_excepcion_momento';
  END IF;
  -- La clave foránea no mira la empresa: que el registro sea de la misma se comprueba acá.
  SELECT a.actor_persona_id AS actor INTO hecha
    FROM public.auditoria_empresa a
   WHERE a.id = NEW.auditoria_id AND a.empresa_id = NEW.empresa_id
     AND a.accion IN ('CONTROL_EXCEPCION', 'cuenta_corriente.aprobar_exceso', 'TICKET_ANULADO', 'LINEA_ANULADA', 'CUENTA_ANULADA', 'CORRECCION_DE_MEDIO_REGISTRADA');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no hay una excepción de esta empresa con ese número' USING ERRCODE = '23514', CONSTRAINT = 'revision_de_excepcion_de_la_empresa';
  END IF;
  IF hecha.actor = NEW.hecha_por THEN
    RAISE EXCEPTION 'quien la hizo no la puede revisar' USING ERRCODE = '23514', CONSTRAINT = 'revision_de_excepcion_propia';
  END IF;
  -- Sin saltear números: la fila anterior tiene que estar. Dos a la vez con el mismo número los frena la clave primaria.
  IF NEW.numero > 1 AND NOT EXISTS (
    SELECT 1 FROM public.revision_de_excepcion r
     WHERE r.empresa_id = NEW.empresa_id AND r.auditoria_id = NEW.auditoria_id AND r.numero = NEW.numero - 1
  ) THEN
    RAISE EXCEPTION 'el número de revisión no sigue al anterior' USING ERRCODE = '23514', CONSTRAINT = 'revision_de_excepcion_correlativa';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER revision_de_excepcion_alta BEFORE INSERT ON revision_de_excepcion FOR EACH ROW EXECUTE FUNCTION revision_de_excepcion_validar_alta();
CREATE TRIGGER revision_de_excepcion_solo_insercion BEFORE UPDATE ON revision_de_excepcion FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER revision_de_excepcion_sin_borrado BEFORE DELETE ON revision_de_excepcion FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER revision_de_excepcion_sin_truncate BEFORE TRUNCATE ON revision_de_excepcion FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

REVOKE ALL ON revision_de_excepcion FROM PUBLIC;
REVOKE ALL ON FUNCTION revision_de_excepcion_validar_alta() FROM PUBLIC;
GRANT SELECT ON revision_de_excepcion TO pedernal_app;
GRANT INSERT (empresa_id, auditoria_id, numero, revisada, hecha_por, clave_idempotencia, huella) ON revision_de_excepcion TO pedernal_app;

ALTER TABLE revision_de_excepcion ENABLE ROW LEVEL SECURITY;
ALTER TABLE revision_de_excepcion FORCE ROW LEVEL SECURITY;
CREATE POLICY revision_de_excepcion_app_leer ON revision_de_excepcion FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY revision_de_excepcion_app_alta ON revision_de_excepcion FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

CREATE INDEX auditoria_empresa_para_revisar_ix ON auditoria_empresa (empresa_id, id)
  WHERE accion IN ('CONTROL_EXCEPCION', 'cuenta_corriente.aprobar_exceso', 'TICKET_ANULADO', 'LINEA_ANULADA', 'CUENTA_ANULADA', 'CORRECCION_DE_MEDIO_REGISTRADA');
