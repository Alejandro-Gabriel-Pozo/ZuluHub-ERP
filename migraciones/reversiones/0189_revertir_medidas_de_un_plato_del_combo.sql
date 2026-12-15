-- 0189_revertir_medidas_de_un_plato_del_combo: deja la base como estaba con 0188 (los combos de 0181 con UNA medida fija por plato de lista). FRENA (55000) si algún
-- plato de una lista ofrece varias medidas (filas en `medida_de_candidato` o `medidas > 0`): es contenido de promociones ya guardado, y lo vendido con esas medidas
-- quedó sellado. No se descarta sin decisión del dueño (avisarle antes de correrla). Con datos, revertir es DESTRUCTIVO y no se hace.
-- Se corre a mano, revisado, en UNA sola transacción y con el dueño de la base (evade RLS: sin eso los conteos no verían las filas de las empresas). El ejecutor
-- de migraciones no la aplica. Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0189_revertir_medidas_de_un_plato_del_combo.sql
--     COMMIT;
--
-- No usa CASCADE. Deshace exactamente lo que 0189 agregó: la tabla `medida_de_candidato` con su función y sus disparadores, la columna `medidas` con sus dos CHECK
-- y su privilegio, y los cuerpos de `conjunto_candidato_validar_alta`, `conjunto_version_cuadra` y `linea_componente_validar_alta` (vuelven los de 0181, copiados
-- tal cual). Borra solo la fila de 0189 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.medida_de_candidato') IS NULL THEN
    RAISE EXCEPTION '0189 no está aplicada (medida_de_candidato no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT (SELECT count(*) FROM public.medida_de_candidato) + (SELECT count(*) FROM public.candidato_de_componente WHERE medidas > 0) INTO v_filas;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay platos de promociones con varias medidas (% filas): no se revierte sin decisión del dueño', v_filas
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- Primero los cuerpos de 0181 (dejan de nombrar la tabla y la columna), después la tabla, sus disparadores y la columna.
CREATE OR REPLACE FUNCTION public.conjunto_candidato_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_componente public.componente_de_conjunto%ROWTYPE;
  v_producto public.producto%ROWTYPE;
BEGIN
  SELECT * INTO v_componente FROM public.componente_de_conjunto c
   WHERE c.version_id = NEW.version_id AND c.posicion = NEW.posicion AND c.empresa_id = NEW.empresa_id;
  SELECT * INTO v_producto FROM public.producto p WHERE p.id = NEW.producto_id AND p.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_componente.tipo IS DISTINCT FROM 'ELECCION_EN_SECCION' THEN
    RETURN NEW;  -- las claves foráneas rechazan lo que no existe; el tipo FIJO lo rechaza la cuenta de C2 (candidatos = 0)
  END IF;
  IF v_producto.clase_de_uso = 'CONJUNTO' THEN
    RAISE EXCEPTION 'un combo no lleva otro combo'
      USING ERRCODE = '23514', CONSTRAINT = 'conjunto_dentro_de_conjunto';
  END IF;
  IF v_producto.clase_de_uso NOT IN ('VENDIBLE', 'REVENTA') OR v_producto.seccion_de_carta_id IS DISTINCT FROM v_componente.seccion_de_carta_id THEN
    RAISE EXCEPTION 'el plato de la lista es de la sección del lugar y se vende'
      USING ERRCODE = '23514', CONSTRAINT = 'candidato_incoherente';
  END IF;
  IF NEW.variante_opcion_id IS NULL THEN
    IF EXISTS (SELECT 1 FROM public.grupo_de_elecciones g
                WHERE g.empresa_id = NEW.empresa_id AND g.producto_id = NEW.producto_id AND g.clase = 'VARIANTE' AND g.activo) THEN
      RAISE EXCEPTION 'un plato con medidas entra a la lista con la medida fijada'
        USING ERRCODE = '23514', CONSTRAINT = 'candidato_medida_no_fijada';
    END IF;
  ELSIF NOT EXISTS (
    SELECT 1 FROM public.opcion o JOIN public.grupo_de_elecciones g ON g.id = o.grupo_id AND g.empresa_id = o.empresa_id
     WHERE o.id = NEW.variante_opcion_id AND o.empresa_id = NEW.empresa_id AND g.clase = 'VARIANTE'
  ) THEN
    RAISE EXCEPTION 'la medida fijada es una opción de la variante del plato'
      USING ERRCODE = '23514', CONSTRAINT = 'candidato_incoherente';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.conjunto_version_cuadra() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_version uuid;
  v_declarados smallint;
BEGIN
  -- Con IF y no con CASE: PL/pgSQL arma la expresión entera y `NEW.id` no existe en la fila de un lugar (ni `NEW.version_id` en la de una versión).
  IF TG_TABLE_NAME = 'version_de_conjunto' THEN
    v_version := NEW.id;
  ELSE
    v_version := NEW.version_id;
  END IF;
  SELECT v.componentes INTO v_declarados FROM public.version_de_conjunto v WHERE v.id = v_version AND v.empresa_id = NEW.empresa_id;
  IF (SELECT count(*) FROM public.componente_de_conjunto c WHERE c.version_id = v_version AND c.empresa_id = NEW.empresa_id) <> v_declarados
     OR EXISTS (SELECT 1 FROM public.componente_de_conjunto c
                 WHERE c.version_id = v_version AND c.empresa_id = NEW.empresa_id AND c.posicion > v_declarados)
     OR EXISTS (SELECT 1 FROM public.componente_de_conjunto c
                 WHERE c.version_id = v_version AND c.empresa_id = NEW.empresa_id
                   AND c.candidatos <> (SELECT count(*) FROM public.candidato_de_componente k
                                         WHERE k.version_id = c.version_id AND k.posicion = c.posicion AND k.empresa_id = c.empresa_id))
     OR EXISTS (SELECT 1 FROM public.candidato_de_componente k
                  JOIN public.componente_de_conjunto c ON c.version_id = k.version_id AND c.posicion = k.posicion AND c.empresa_id = k.empresa_id
                 WHERE k.version_id = v_version AND k.empresa_id = NEW.empresa_id AND k.orden > c.candidatos)
     OR EXISTS (SELECT 1 FROM public.candidato_de_componente k
                 WHERE k.version_id = v_version AND k.empresa_id = NEW.empresa_id
                   AND k.opciones_predefinidas <> (SELECT count(*) FROM public.opcion_predefinida_de_candidato o
                                                    WHERE o.version_id = k.version_id AND o.posicion = k.posicion
                                                      AND o.producto_id = k.producto_id AND o.empresa_id = k.empresa_id)) THEN
    RAISE EXCEPTION 'el contenido de una versión del combo es exactamente el que declara y no se completa después'
      USING ERRCODE = '23514', CONSTRAINT = 'conjunto_version_incompleta';
  END IF;
  RETURN NULL;
END
$$;

CREATE OR REPLACE FUNCTION public.linea_componente_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_componente public.componente_de_conjunto%ROWTYPE;
  v_clase text;
BEGIN
  SELECT * INTO v_componente FROM public.componente_de_conjunto c
   WHERE c.version_id = NEW.version_id AND c.posicion = NEW.posicion AND c.empresa_id = NEW.empresa_id;
  IF NOT FOUND THEN
    RETURN NEW;  -- la clave foránea lo rechaza
  END IF;
  SELECT p.clase_de_uso INTO v_clase FROM public.producto p WHERE p.id = NEW.producto_id AND p.empresa_id = NEW.empresa_id;
  IF NEW.unidad > v_componente.cantidad
     OR (v_clase IS NOT NULL AND v_clase NOT IN ('VENDIBLE', 'REVENTA'))
     OR (v_componente.tipo = 'FIJO' AND (NEW.producto_id IS DISTINCT FROM v_componente.producto_id
                                         OR NEW.variante_opcion_id IS DISTINCT FROM v_componente.variante_opcion_id))
     OR (v_componente.tipo = 'ELECCION_EN_SECCION' AND v_componente.candidatos > 0 AND NOT EXISTS (
           SELECT 1 FROM public.candidato_de_componente k
            WHERE k.version_id = NEW.version_id AND k.posicion = NEW.posicion AND k.empresa_id = NEW.empresa_id
              AND k.producto_id = NEW.producto_id AND k.variante_opcion_id IS NOT DISTINCT FROM NEW.variante_opcion_id))
     OR (NEW.variante_version_de_opcion_id IS NOT NULL AND NOT EXISTS (
           SELECT 1 FROM public.version_de_opcion v
            WHERE v.id = NEW.variante_version_de_opcion_id AND v.empresa_id = NEW.empresa_id AND v.opcion_id = NEW.variante_opcion_id)) THEN
    RAISE EXCEPTION 'la unidad sellada no corresponde al contenido del combo vendido'
      USING ERRCODE = '23514', CONSTRAINT = 'linea_de_conjunto_incoherente';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS conjunto_version_cuadra_medida ON public.medida_de_candidato;
DROP TRIGGER IF EXISTS medida_de_candidato_alta ON public.medida_de_candidato;
DROP TRIGGER IF EXISTS medida_de_candidato_solo_insercion ON public.medida_de_candidato;
DROP TRIGGER IF EXISTS medida_de_candidato_sin_truncate ON public.medida_de_candidato;
DROP TABLE public.medida_de_candidato;
DROP FUNCTION public.medida_de_candidato_validar_alta();

REVOKE INSERT (medidas) ON public.candidato_de_componente FROM pedernal_app;
ALTER TABLE public.candidato_de_componente DROP CONSTRAINT candidato_medidas_sin_fija_ck;
ALTER TABLE public.candidato_de_componente DROP CONSTRAINT candidato_medidas_ck;
ALTER TABLE public.candidato_de_componente DROP COLUMN medidas;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0189_medidas_de_un_plato_del_combo.sql';
  END IF;
END
$$;
