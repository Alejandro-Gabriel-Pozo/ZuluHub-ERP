-- 0500_grupo_de_sucursales: nombre para un conjunto de sucursales de UNA empresa (dueño, vía orquestador, 02/01/2027). Solo premarca en «Vincular sucursales»: no hereda ni propaga. ADITIVA.
--
--  * Baja lógica (sin reactivar) y sucursales que salen quedan inactivas: nadie recibe DELETE ni TRUNCATE. RLS activa y FORZADA.
--  * Las sucursales de un grupo dado de baja no cambian (`grupo_de_sucursales_miembro_de_baja`).
--  * Quien cambia las sucursales toma antes la fila del grupo y sube su versión (lo hace la aplicación; el tope de 2 a 100 se valida ahí).
--  * `sucursal_nombre_ci` es la intercalación de 0005. Ninguna función SECURITY DEFINER; `search_path` fijo.
--  * Reversión: `migraciones/reversiones/0500_revertir_grupo_de_sucursales.sql`. FRENA (55000) si hay grupos o sucursales cargadas.
DO $$ BEGIN
  IF to_regclass('public.sucursal') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.texto_de_catalogo_valido(text,integer)') IS NULL THEN
    RAISE EXCEPTION '0500 requiere 0005 y 0025 aplicadas antes' USING ERRCODE='55000'; END IF;
  IF to_regclass('public.grupo_de_sucursales') IS NOT NULL THEN
    RAISE EXCEPTION 'grupo_de_sucursales ya existe: revisarla antes de migrar' USING ERRCODE='55000'; END IF;
END $$;

CREATE TABLE public.grupo_de_sucursales (
  id uuid NOT NULL DEFAULT uuidv7(),            -- lo manda la app (idempotencia del alta)
  empresa_id uuid NOT NULL,
  nombre text NOT NULL,
  activo boolean NOT NULL DEFAULT true,
  creado_por uuid NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1,
  CONSTRAINT grupo_de_sucursales_pkey PRIMARY KEY (id),
  CONSTRAINT grupo_de_sucursales_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT grupo_de_sucursales_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa (id),
  CONSTRAINT grupo_de_sucursales_creado_por_fkey FOREIGN KEY (creado_por) REFERENCES public.persona (id),
  CONSTRAINT grupo_de_sucursales_nombre_ck CHECK (public.texto_de_catalogo_valido(nombre, 60))
);
CREATE UNIQUE INDEX grupo_de_sucursales_nombre_uk ON public.grupo_de_sucursales (empresa_id, nombre COLLATE sucursal_nombre_ci) WHERE activo;

CREATE TABLE public.grupo_de_sucursales_miembro (
  grupo_id uuid NOT NULL,
  empresa_id uuid NOT NULL,
  sucursal_id uuid NOT NULL,
  activo boolean NOT NULL DEFAULT true,          -- sacar una sucursal no borra la fila
  CONSTRAINT grupo_de_sucursales_miembro_pkey PRIMARY KEY (empresa_id, grupo_id, sucursal_id),
  CONSTRAINT grupo_de_sucursales_miembro_grupo_fkey FOREIGN KEY (grupo_id, empresa_id) REFERENCES public.grupo_de_sucursales (id, empresa_id),
  CONSTRAINT grupo_de_sucursales_miembro_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES public.sucursal (id, empresa_id)
);

CREATE FUNCTION public.grupo_de_sucursales_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.creado_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'el grupo lo crea la persona del contexto' USING ERRCODE='23514', CONSTRAINT='grupo_de_sucursales_persona_del_contexto'; END IF;
    IF NOT NEW.activo OR NEW.version <> 1 THEN
      RAISE EXCEPTION 'un grupo nace activo' USING ERRCODE='23514', CONSTRAINT='grupo_de_sucursales_nace_activo'; END IF;
  ELSIF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.creado_por IS DISTINCT FROM OLD.creado_por OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'de un grupo cambian el nombre y la baja' USING ERRCODE='23514', CONSTRAINT='grupo_de_sucursales_inmutable';
  ELSIF NOT OLD.activo THEN
    RAISE EXCEPTION 'un grupo dado de baja no cambia' USING ERRCODE='23514', CONSTRAINT='grupo_de_sucursales_dado_de_baja';
  END IF;
  RETURN NEW;
END $$;
CREATE FUNCTION public.grupo_de_sucursales_miembro_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.grupo_id IS DISTINCT FROM OLD.grupo_id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id) THEN
    RAISE EXCEPTION 'de una fila del grupo solo cambia si está' USING ERRCODE='23514', CONSTRAINT='grupo_de_sucursales_miembro_inmutable'; END IF;
  -- FOR SHARE: una baja a la vez con este cambio espera o hace esperar.
  PERFORM 1 FROM public.grupo_de_sucursales g WHERE g.id = NEW.grupo_id AND g.empresa_id = NEW.empresa_id AND NOT g.activo FOR SHARE;
  IF FOUND THEN
    RAISE EXCEPTION 'las sucursales de un grupo dado de baja no cambian' USING ERRCODE='23514', CONSTRAINT='grupo_de_sucursales_miembro_de_baja'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER grupo_de_sucursales_miembro_reglas BEFORE INSERT OR UPDATE ON public.grupo_de_sucursales_miembro FOR EACH ROW EXECUTE FUNCTION public.grupo_de_sucursales_miembro_validar();
CREATE TRIGGER grupo_de_sucursales_reglas BEFORE INSERT OR UPDATE ON public.grupo_de_sucursales FOR EACH ROW EXECUTE FUNCTION public.grupo_de_sucursales_validar();
CREATE TRIGGER grupo_de_sucursales_version BEFORE UPDATE ON public.grupo_de_sucursales FOR EACH ROW EXECUTE FUNCTION public.fijar_version_y_fecha();
CREATE TRIGGER grupo_de_sucursales_sin_borrado BEFORE DELETE ON public.grupo_de_sucursales FOR EACH ROW EXECUTE FUNCTION public.sin_borrado();
CREATE TRIGGER grupo_de_sucursales_sin_truncate BEFORE TRUNCATE ON public.grupo_de_sucursales FOR EACH STATEMENT EXECUTE FUNCTION public.sin_borrado();
CREATE TRIGGER grupo_de_sucursales_miembro_sin_borrado BEFORE DELETE ON public.grupo_de_sucursales_miembro FOR EACH ROW EXECUTE FUNCTION public.sin_borrado();
CREATE TRIGGER grupo_de_sucursales_miembro_sin_truncate BEFORE TRUNCATE ON public.grupo_de_sucursales_miembro FOR EACH STATEMENT EXECUTE FUNCTION public.sin_borrado();

REVOKE ALL ON public.grupo_de_sucursales, public.grupo_de_sucursales_miembro FROM PUBLIC;
GRANT SELECT ON public.grupo_de_sucursales, public.grupo_de_sucursales_miembro TO pedernal_app;
GRANT INSERT (id, empresa_id, nombre, creado_por) ON public.grupo_de_sucursales TO pedernal_app;
GRANT UPDATE (nombre, activo) ON public.grupo_de_sucursales TO pedernal_app;
GRANT INSERT (grupo_id, empresa_id, sucursal_id) ON public.grupo_de_sucursales_miembro TO pedernal_app;
GRANT UPDATE (activo) ON public.grupo_de_sucursales_miembro TO pedernal_app;

ALTER TABLE public.grupo_de_sucursales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grupo_de_sucursales FORCE ROW LEVEL SECURITY;
ALTER TABLE public.grupo_de_sucursales_miembro ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grupo_de_sucursales_miembro FORCE ROW LEVEL SECURITY;
CREATE POLICY grupo_de_sucursales_app_leer ON public.grupo_de_sucursales FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY grupo_de_sucursales_app_alta ON public.grupo_de_sucursales FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY grupo_de_sucursales_app_cambiar ON public.grupo_de_sucursales FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)) WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY grupo_de_sucursales_miembro_app_leer ON public.grupo_de_sucursales_miembro FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY grupo_de_sucursales_miembro_app_alta ON public.grupo_de_sucursales_miembro FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY grupo_de_sucursales_miembro_app_cambiar ON public.grupo_de_sucursales_miembro FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)) WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
