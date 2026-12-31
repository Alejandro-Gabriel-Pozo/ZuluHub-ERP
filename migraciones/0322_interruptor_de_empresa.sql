-- 0322_interruptor_de_empresa: lo que el negocio enciende o apaga desde su configuración (DEC-RES-137; acta A-112 punto 1: el «Cobro de señas» lo enciende el gerente).
-- ADITIVA: una tabla nueva y sus disparadores. Sin fila vale lo que declare el código para esa clave.
--
--  * El plan es el tope: la función rige solo si el plan la incluye Y el negocio la encendió. Esta tabla no toca `plan` ni `ajuste_de_perilla` (la plataforma).
--  * Solo alta: cada cambio es una fila, con quién y cuándo. Rige la de mayor `numero`. El número correlativo y su índice único impiden dos cambios pisados.
--  * Las claves que una empresa puede tocar son una lista cerrada en la política de alta: una clave nueva la amplía con su propia migración.
--  * RLS activa y FORZADA; nadie recibe UPDATE, DELETE ni TRUNCATE.
--  * Reversión: `migraciones/reversiones/0322_revertir_interruptor_de_empresa.sql`. FRENA (55000) si alguna empresa ya cambió alguno.

DO $$
BEGIN
  IF to_regclass('public.interruptor_de_empresa') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla de 0322 ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE interruptor_de_empresa (
  id           uuid        NOT NULL DEFAULT uuidv7(),
  empresa_id   uuid        NOT NULL,
  clave        text        NOT NULL,
  numero       integer     NOT NULL,
  encendido    boolean     NOT NULL,
  cambiado_por uuid        NOT NULL,
  cambiado_en  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT interruptor_de_empresa_pkey PRIMARY KEY (id),
  CONSTRAINT interruptor_de_empresa_numero_uk UNIQUE (empresa_id, clave, numero),
  CONSTRAINT interruptor_de_empresa_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT interruptor_de_empresa_cambiado_por_fkey FOREIGN KEY (cambiado_por) REFERENCES persona (id),
  CONSTRAINT interruptor_de_empresa_clave_ck CHECK (clave ~ '^[a-z][a-z0-9_.]{1,63}$'),
  CONSTRAINT interruptor_de_empresa_numero_ck CHECK (numero > 0)
);

CREATE FUNCTION interruptor_de_empresa_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.cambiado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el cambio lo firma la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'interruptor_de_empresa_persona_del_contexto';
  END IF;
  IF NEW.cambiado_en IS DISTINCT FROM now() THEN
    RAISE EXCEPTION 'un cambio no se antedata' USING ERRCODE = '23514', CONSTRAINT = 'interruptor_de_empresa_momento';
  END IF;
  IF NEW.numero IS DISTINCT FROM (
    SELECT coalesce(max(i.numero), 0) + 1 FROM public.interruptor_de_empresa i WHERE i.empresa_id = NEW.empresa_id AND i.clave = NEW.clave
  ) THEN
    RAISE EXCEPTION 'el número del cambio no es el siguiente' USING ERRCODE = '23514', CONSTRAINT = 'interruptor_de_empresa_numero_invalido';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER interruptor_de_empresa_alta BEFORE INSERT ON interruptor_de_empresa FOR EACH ROW EXECUTE FUNCTION interruptor_de_empresa_validar_alta();
CREATE TRIGGER interruptor_de_empresa_solo_insercion BEFORE UPDATE ON interruptor_de_empresa FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER interruptor_de_empresa_sin_borrado BEFORE DELETE ON interruptor_de_empresa FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER interruptor_de_empresa_sin_truncate BEFORE TRUNCATE ON interruptor_de_empresa FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

REVOKE ALL ON interruptor_de_empresa FROM PUBLIC;
REVOKE ALL ON FUNCTION interruptor_de_empresa_validar_alta() FROM PUBLIC;
GRANT SELECT ON interruptor_de_empresa TO pedernal_app;
GRANT INSERT (id, empresa_id, clave, numero, encendido, cambiado_por) ON interruptor_de_empresa TO pedernal_app;

ALTER TABLE interruptor_de_empresa ENABLE ROW LEVEL SECURITY;
ALTER TABLE interruptor_de_empresa FORCE ROW LEVEL SECURITY;
CREATE POLICY interruptor_de_empresa_app_leer ON interruptor_de_empresa FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY interruptor_de_empresa_app_alta ON interruptor_de_empresa FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND clave IN ('cobro_de_senas'));
