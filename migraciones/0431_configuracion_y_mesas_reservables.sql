-- 0431_configuracion_y_mesas_reservables: la configuración de reservas por sucursal (duración y tope de comensales) y el alta de una mesa como recurso por franja.
--
--  * `configuracion_de_reserva_de_mesa`: una fila por sucursal. Sin fila rigen 90 minutos (el mismo valor que el DEFAULT) y sin tope. El tope solo AVISA.
--  * El GRANT de `recurso.modelo` no abre otro recurso que los que ya frena la base: el CHECK admite NOCHE y FRANJA; una habitación (NOCHE) exige su tipo al COMMIT, igual que antes
--    (`recurso_con_tipo`); un FRANJA exige su fila de agenda (`recurso_con_clase`) y la única política de alta de la aplicación sobre la agenda es la de clase MESA.
--  * Ninguna función SECURITY DEFINER. Reversión: `migraciones/reversiones/0431_revertir_configuracion_y_mesas_reservables.sql`. FRENA (55000) con configuración o mesas dadas de alta.

DO $$
BEGIN
  IF to_regclass('public.reserva_de_mesa') IS NULL THEN RAISE EXCEPTION '0431 requiere 0430 aplicada antes' USING ERRCODE = '55000'; END IF;
END
$$;

CREATE TABLE public.configuracion_de_reserva_de_mesa (
  empresa_id         uuid NOT NULL,
  sucursal_id        uuid NOT NULL,
  duracion_minutos   smallint NOT NULL DEFAULT 90,
  tope_de_comensales smallint,                          -- nulo: sin tope
  actualizada_por    uuid NOT NULL,
  actualizada_en     timestamptz NOT NULL,
  creado_en          timestamptz NOT NULL DEFAULT now(),
  actualizado_en     timestamptz NOT NULL DEFAULT now(),
  version            integer NOT NULL DEFAULT 1,
  CONSTRAINT configuracion_de_reserva_de_mesa_pkey PRIMARY KEY (empresa_id, sucursal_id),
  CONSTRAINT configuracion_de_reserva_de_mesa_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa (id),
  CONSTRAINT configuracion_de_reserva_de_mesa_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES public.sucursal (id, empresa_id),
  CONSTRAINT configuracion_de_reserva_de_mesa_persona_fkey FOREIGN KEY (actualizada_por) REFERENCES public.persona (id),
  CONSTRAINT configuracion_de_reserva_de_mesa_duracion_ck CHECK (duracion_minutos BETWEEN 15 AND 600),
  CONSTRAINT configuracion_de_reserva_de_mesa_tope_ck CHECK (tope_de_comensales IS NULL OR tope_de_comensales BETWEEN 1 AND 999)
);
CREATE TRIGGER configuracion_de_reserva_de_mesa_version BEFORE UPDATE ON public.configuracion_de_reserva_de_mesa FOR EACH ROW EXECUTE FUNCTION public.fijar_version_y_fecha();
CREATE TRIGGER configuracion_de_reserva_de_mesa_sin_borrado BEFORE DELETE ON public.configuracion_de_reserva_de_mesa FOR EACH ROW EXECUTE FUNCTION public.sin_borrado();
CREATE TRIGGER configuracion_de_reserva_de_mesa_sin_truncate BEFORE TRUNCATE ON public.configuracion_de_reserva_de_mesa FOR EACH STATEMENT EXECUTE FUNCTION public.sin_borrado();
REVOKE ALL ON public.configuracion_de_reserva_de_mesa FROM PUBLIC;
GRANT SELECT ON public.configuracion_de_reserva_de_mesa TO pedernal_app;
GRANT INSERT (empresa_id, sucursal_id, duracion_minutos, tope_de_comensales, actualizada_por, actualizada_en) ON public.configuracion_de_reserva_de_mesa TO pedernal_app;
GRANT UPDATE (duracion_minutos, tope_de_comensales, actualizada_por, actualizada_en) ON public.configuracion_de_reserva_de_mesa TO pedernal_app;
ALTER TABLE public.configuracion_de_reserva_de_mesa ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.configuracion_de_reserva_de_mesa FORCE ROW LEVEL SECURITY;
CREATE POLICY configuracion_de_reserva_de_mesa_app_leer ON public.configuracion_de_reserva_de_mesa FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY configuracion_de_reserva_de_mesa_app_alta ON public.configuracion_de_reserva_de_mesa FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND actualizada_por = (SELECT app_persona_id()));
CREATE POLICY configuracion_de_reserva_de_mesa_app_cambiar ON public.configuracion_de_reserva_de_mesa FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND actualizada_por = (SELECT app_persona_id()));

-- Alta de la mesa como recurso reservable (0420 la dejó solo lectura). Los GRANT son repetibles; B+E habilita PROFESIONAL con su propia política.
GRANT INSERT (modelo) ON public.recurso TO pedernal_app;
GRANT INSERT (recurso_id, empresa_id, sucursal_id, clase, mesa_id, creado_por, dado_de_alta_en) ON public.recurso_de_agenda TO pedernal_app;
CREATE POLICY recurso_de_agenda_app_alta_mesa ON public.recurso_de_agenda FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND clase = 'MESA');
