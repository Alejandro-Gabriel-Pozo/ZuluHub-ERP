-- 0470_limpieza_de_habitaciones: el estado de limpieza de cada habitación (dueño, 01/01/2027: «Sí, construí la limpieza de habitaciones»; D-1, D-2, D-4, D-31 y P-2 de noviembre).
-- ADITIVA: una tabla nueva, sus funciones y disparadores, y una clave más en la lista cerrada de `interruptor_de_empresa`. No toca filas existentes.
--
--  * La tabla es SOLO DE ALTA: el estado de una habitación es el de su último evento; no existe un estado fuera de la historia.
--  * Con la función apagada no se escribe nada. Encenderla deja LISTA cada habitación, en la MISMA transacción del encendido; con ella encendida, una habitación nueva o reactivada nace SUCIA.
--    Sin ningún evento, la habitación se toma por SUCIA (cerrado).
--  * Un bloqueo que termina (levantado o vencido) DESPUÉS del último evento deja la habitación SUCIA: se deriva al leer (`estado_de_preparacion`), sin procesos ni escrituras.
--  * Solo las habitaciones (`recurso.modelo = 'NOCHE'`).
--  * Ninguna función SECURITY DEFINER; `search_path` fijo. RLS activa y FORZADA; nadie recibe UPDATE, DELETE ni TRUNCATE.
--  * Se revierte en orden inverso: 0471 ANTES que 0470.
--  * Reversión: `migraciones/reversiones/0470_revertir_limpieza_de_habitaciones.sql`. FRENA (55000) si hay algún evento o alguna empresa ya tocó la función.

DO $$
BEGIN
  IF to_regclass('public.recurso') IS NULL OR to_regclass('public.interruptor_de_empresa') IS NULL OR to_regclass('public.bloqueo') IS NULL
     OR to_regclass('public.armado') IS NULL OR to_regclass('public.estadia') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.bloqueo') AND attname = 'sin_fin' AND NOT attisdropped) THEN
    RAISE EXCEPTION '0470 requiere 0168, 0173, 0175, 0322 y 0367 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.evento_de_preparacion') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla de 0470 ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE evento_de_preparacion (
  id                 uuid        NOT NULL DEFAULT uuidv7(),
  empresa_id         uuid        NOT NULL,
  sucursal_id        uuid        NOT NULL,
  recurso_id         uuid        NOT NULL,
  numero             integer     NOT NULL,
  estado_anterior    text,                                -- NULL solo en el primero de la habitación
  estado             text        NOT NULL,
  origen             text        NOT NULL,
  armado_id          uuid,                                -- D-4: con qué armado quedó lista
  estadia_id         uuid,                                -- la estadía cuya salida o mudanza la ensució
  clave_idempotencia uuid,                                -- solo lo que marca una persona
  huella             text,
  hecho_por          uuid        NOT NULL,
  hecho_en           timestamptz NOT NULL,                -- el `ahora` de la aplicación
  creado_en          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT evento_de_preparacion_pkey PRIMARY KEY (id),
  CONSTRAINT evento_de_preparacion_numero_uk UNIQUE (empresa_id, recurso_id, numero),
  CONSTRAINT evento_de_preparacion_clave_uk UNIQUE (empresa_id, clave_idempotencia),
  CONSTRAINT evento_de_preparacion_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT evento_de_preparacion_recurso_fkey FOREIGN KEY (recurso_id, empresa_id, sucursal_id) REFERENCES recurso (id, empresa_id, sucursal_id),
  CONSTRAINT evento_de_preparacion_armado_fkey FOREIGN KEY (armado_id, empresa_id) REFERENCES armado (id, empresa_id),
  CONSTRAINT evento_de_preparacion_estadia_fkey FOREIGN KEY (estadia_id, empresa_id, sucursal_id) REFERENCES estadia (id, empresa_id, sucursal_id),
  CONSTRAINT evento_de_preparacion_hecho_por_fkey FOREIGN KEY (hecho_por) REFERENCES persona (id),
  CONSTRAINT evento_de_preparacion_numero_ck CHECK (numero > 0 AND (numero = 1) = (estado_anterior IS NULL)),
  CONSTRAINT evento_de_preparacion_estado_ck CHECK (
    estado IN ('SUCIA', 'EN_LIMPIEZA', 'LISTA') AND (estado_anterior IS NULL OR estado_anterior IN ('SUCIA', 'EN_LIMPIEZA', 'LISTA'))
  ),
  -- La matriz de transiciones, por origen. Lo que no está acá no existe.
  CONSTRAINT evento_de_preparacion_transicion_ck CHECK (
    CASE origen
      WHEN 'ENCENDIDO'       THEN estado = 'LISTA'
      WHEN 'ALTA'            THEN estado = 'SUCIA' AND estado_anterior IS NULL
      WHEN 'REACTIVACION'    THEN estado = 'SUCIA'
      WHEN 'MANUAL'          THEN CASE coalesce(estado_anterior, 'SUCIA')
                                    WHEN 'SUCIA' THEN estado IN ('EN_LIMPIEZA', 'LISTA')
                                    WHEN 'EN_LIMPIEZA' THEN estado IN ('LISTA', 'SUCIA')
                                    ELSE estado IN ('SUCIA', 'LISTA') END   -- LISTA → LISTA: la misma habitación con otro armado (D-4)
      WHEN 'SALIDA'          THEN estado = 'SUCIA' AND coalesce(estado_anterior, 'LISTA') <> 'SUCIA'
      WHEN 'MUDANZA'         THEN estado = 'SUCIA' AND coalesce(estado_anterior, 'LISTA') <> 'SUCIA'
      WHEN 'BLOQUEO'         THEN estado = 'SUCIA' AND coalesce(estado_anterior, 'LISTA') <> 'SUCIA'
      WHEN 'SALIDA_DESHECHA' THEN coalesce(estado_anterior, '') = 'SUCIA' AND estado <> 'SUCIA'
      ELSE false
    END
  ),
  CONSTRAINT evento_de_preparacion_manual_ck CHECK (
    (origen = 'MANUAL') = (clave_idempotencia IS NOT NULL) AND (origen = 'MANUAL') = (huella IS NOT NULL)
    AND (huella IS NULL OR char_length(huella) BETWEEN 1 AND 200)
  ),
  CONSTRAINT evento_de_preparacion_armado_ck CHECK (armado_id IS NULL OR (origen = 'MANUAL' AND estado = 'LISTA')),
  CONSTRAINT evento_de_preparacion_estadia_ck CHECK ((origen IN ('SALIDA', 'MUDANZA', 'SALIDA_DESHECHA')) = (estadia_id IS NOT NULL))
);

-- ¿La empresa tiene la función encendida? El plan es el tope solo para ENCENDERLA (como las demás funciones: bajar de plan no apaga solo lo que ya se usa).
CREATE FUNCTION limpieza_encendida(p_empresa uuid) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT coalesce((SELECT i.encendido FROM public.interruptor_de_empresa i
                    WHERE i.empresa_id = p_empresa AND i.clave = 'limpieza_de_habitaciones'
                    ORDER BY i.numero DESC LIMIT 1), false)
$$;

-- LA regla del estado de una habitación (la usan la aplicación y el candado): el del último evento; sin eventos, SUCIA; si un bloqueo terminó después de ese evento, SUCIA.
CREATE FUNCTION estado_de_preparacion(p_empresa uuid, p_recurso uuid, p_ahora timestamptz) RETURNS text LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT coalesce((
    SELECT CASE WHEN e.estado <> 'SUCIA' AND EXISTS (
             SELECT 1 FROM public.bloqueo b
             CROSS JOIN LATERAL (
               SELECT timezone('America/Argentina/Buenos_Aires', b.desde + coalesce(b.hora_desde, time '00:00')) AS inicio,
                      least(
                        CASE WHEN b.sin_fin THEN timestamptz 'infinity'
                             ELSE timezone('America/Argentina/Buenos_Aires', b.hasta + coalesce(b.hora_hasta, time '00:00')) END,
                        coalesce(b.levantado_en, timestamptz 'infinity')
                      ) AS fin
             ) t
             WHERE b.empresa_id = p_empresa AND b.recurso_id = p_recurso
               AND t.inicio < t.fin AND t.fin > e.hecho_en AND t.fin <= p_ahora
           ) THEN 'SUCIA' ELSE e.estado END
      FROM public.evento_de_preparacion e
     WHERE e.empresa_id = p_empresa AND e.recurso_id = p_recurso
     ORDER BY e.numero DESC LIMIT 1
  ), 'SUCIA')
$$;

-- El alta de un evento toma la habitación (dos a la vez esperan) y exige que siga la cadena.
CREATE FUNCTION evento_de_preparacion_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_modelo text;
  v_numero integer;
  v_estado text;
BEGIN
  IF NEW.hecho_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el cambio lo firma la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'evento_de_preparacion_persona_del_contexto';
  END IF;
  SELECT r.modelo INTO v_modelo FROM public.recurso r WHERE r.id = NEW.recurso_id AND r.empresa_id = NEW.empresa_id FOR NO KEY UPDATE;
  IF v_modelo IS DISTINCT FROM 'NOCHE' THEN
    RAISE EXCEPTION 'solo una habitación tiene limpieza' USING ERRCODE = '23514', CONSTRAINT = 'evento_de_preparacion_solo_habitacion';
  END IF;
  SELECT e.numero, e.estado INTO v_numero, v_estado FROM public.evento_de_preparacion e
   WHERE e.empresa_id = NEW.empresa_id AND e.recurso_id = NEW.recurso_id ORDER BY e.numero DESC LIMIT 1;
  IF NEW.numero IS DISTINCT FROM coalesce(v_numero, 0) + 1 OR NEW.estado_anterior IS DISTINCT FROM v_estado THEN
    RAISE EXCEPTION 'el cambio no sigue al último de la habitación' USING ERRCODE = '23505', CONSTRAINT = 'evento_de_preparacion_numero_uk';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER evento_de_preparacion_alta BEFORE INSERT ON evento_de_preparacion FOR EACH ROW EXECUTE FUNCTION evento_de_preparacion_validar_alta();
CREATE TRIGGER evento_de_preparacion_solo_insercion BEFORE UPDATE ON evento_de_preparacion FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER evento_de_preparacion_sin_borrado BEFORE DELETE ON evento_de_preparacion FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER evento_de_preparacion_sin_truncate BEFORE TRUNCATE ON evento_de_preparacion FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

-- Un evento automático del estado guardado: toma la habitación y escribe el siguiente.
CREATE FUNCTION anotar_preparacion(p_empresa uuid, p_sucursal uuid, p_recurso uuid, p_estado text, p_origen text, p_en timestamptz) RETURNS void LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_numero integer;
  v_estado text;
BEGIN
  PERFORM 1 FROM public.recurso r WHERE r.id = p_recurso AND r.empresa_id = p_empresa FOR NO KEY UPDATE;
  SELECT e.numero, e.estado INTO v_numero, v_estado FROM public.evento_de_preparacion e
   WHERE e.empresa_id = p_empresa AND e.recurso_id = p_recurso ORDER BY e.numero DESC LIMIT 1;
  -- Ensuciar lo que ya está sucio no es un cambio: no se escribe (nunca frena a quien lo pidió).
  IF p_estado = 'SUCIA' AND v_estado = 'SUCIA' THEN
    RETURN;
  END IF;
  INSERT INTO public.evento_de_preparacion (empresa_id, sucursal_id, recurso_id, numero, estado_anterior, estado, origen, hecho_por, hecho_en)
  VALUES (p_empresa, p_sucursal, p_recurso, coalesce(v_numero, 0) + 1, v_estado, p_estado, p_origen, public.app_persona_id(), p_en);
END
$$;

-- Encender: todas las habitaciones quedan LISTA, dentro de la transacción del encendido. En orden de id (dos procesos toman los bloqueos en el mismo orden).
CREATE FUNCTION limpieza_al_encender() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  h record;
BEGIN
  -- Solo al pasar de apagada a encendida: repetir «encender» no vuelve a dejar listas las sucias.
  IF coalesce((SELECT i.encendido FROM public.interruptor_de_empresa i
                WHERE i.empresa_id = NEW.empresa_id AND i.clave = NEW.clave AND i.numero = NEW.numero - 1), false) THEN
    RETURN NULL;
  END IF;
  FOR h IN SELECT r.id, r.sucursal_id FROM public.recurso r WHERE r.empresa_id = NEW.empresa_id AND r.modelo = 'NOCHE' ORDER BY r.id LOOP
    PERFORM public.anotar_preparacion(NEW.empresa_id, h.sucursal_id, h.id, 'LISTA', 'ENCENDIDO', NEW.cambiado_en);
  END LOOP;
  RETURN NULL;
END
$$;

CREATE TRIGGER interruptor_de_empresa_limpieza AFTER INSERT ON interruptor_de_empresa FOR EACH ROW
  WHEN (NEW.clave = 'limpieza_de_habitaciones' AND NEW.encendido) EXECUTE FUNCTION limpieza_al_encender();

-- Habitación nueva (P-2) o reactivada, con la función encendida: SUCIA, en la misma transacción.
CREATE FUNCTION limpieza_de_habitacion_nueva() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.modelo = 'NOCHE' AND public.limpieza_encendida(NEW.empresa_id) THEN
    IF TG_OP = 'INSERT' THEN
      PERFORM public.anotar_preparacion(NEW.empresa_id, NEW.sucursal_id, NEW.id, 'SUCIA', 'ALTA', NEW.dado_de_alta_en);
    ELSE
      PERFORM public.anotar_preparacion(NEW.empresa_id, NEW.sucursal_id, NEW.id, 'SUCIA', 'REACTIVACION', now());
    END IF;
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER recurso_limpieza_alta AFTER INSERT ON recurso FOR EACH ROW EXECUTE FUNCTION limpieza_de_habitacion_nueva();
CREATE TRIGGER recurso_limpieza_reactivacion AFTER UPDATE OF inactivo_desde ON recurso FOR EACH ROW
  WHEN (OLD.inactivo_desde IS NOT NULL AND NEW.inactivo_desde IS NULL) EXECUTE FUNCTION limpieza_de_habitacion_nueva();

REVOKE ALL ON evento_de_preparacion FROM PUBLIC;
REVOKE ALL ON FUNCTION evento_de_preparacion_validar_alta(), limpieza_al_encender(), limpieza_de_habitacion_nueva() FROM PUBLIC;
REVOKE ALL ON FUNCTION limpieza_encendida(uuid), estado_de_preparacion(uuid, uuid, timestamptz), anotar_preparacion(uuid, uuid, uuid, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION limpieza_encendida(uuid), estado_de_preparacion(uuid, uuid, timestamptz), anotar_preparacion(uuid, uuid, uuid, text, text, timestamptz) TO pedernal_app;
GRANT SELECT ON evento_de_preparacion TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, recurso_id, numero, estado_anterior, estado, origen, armado_id, estadia_id, clave_idempotencia, huella, hecho_por, hecho_en)
  ON evento_de_preparacion TO pedernal_app;

ALTER TABLE evento_de_preparacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE evento_de_preparacion FORCE ROW LEVEL SECURITY;
CREATE POLICY evento_de_preparacion_app_leer ON evento_de_preparacion FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY evento_de_preparacion_app_alta ON evento_de_preparacion FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

DROP POLICY interruptor_de_empresa_app_alta ON interruptor_de_empresa;
CREATE POLICY interruptor_de_empresa_app_alta ON interruptor_de_empresa FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)
    AND clave IN ('cobro_de_senas', 'conteo_ciego', 'facturar_antes_de_cobrar', 'limpieza_de_habitaciones'));
