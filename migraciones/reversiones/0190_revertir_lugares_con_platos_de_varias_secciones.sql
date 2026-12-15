-- 0190_revertir_lugares_con_platos_de_varias_secciones: deja la base como estaba con 0189 (lugares fijos o a elegir de UNA sección). FRENA (55000) si algún lugar usa el
-- tipo `ELECCION_EN_LISTA`: es contenido de promociones ya guardado, y lo vendido con esos lugares quedó sellado. No se descarta sin decisión del dueño (avisarle antes de
-- correrla). Con datos, revertir es DESTRUCTIVO y no se hace.
-- Se corre a mano, revisado, en UNA sola transacción y con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). El ejecutor de
-- migraciones no la aplica. Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0190_revertir_lugares_con_platos_de_varias_secciones.sql
--     COMMIT;
--
-- No usa CASCADE. Deshace exactamente lo que 0190 cambió: las dos CHECK de `componente_de_conjunto` vuelven a ser las de 0181 y los cuerpos de
-- `conjunto_candidato_validar_alta` y `linea_componente_validar_alta` vuelven a ser los de 0189 (copiados tal cual). Borra solo la fila de 0190 del registro `migracion`
-- para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.componente_de_conjunto'::regclass AND conname = 'componente_tipo_ck'
                    AND pg_get_constraintdef(oid) LIKE '%ELECCION_EN_LISTA%') THEN
    RAISE EXCEPTION '0190 no está aplicada (el tipo ELECCION_EN_LISTA no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_filas FROM public.componente_de_conjunto WHERE tipo = 'ELECCION_EN_LISTA';
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay lugares de promociones con platos de varias secciones (% filas): no se revierte sin decisión del dueño', v_filas
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- Primero los cuerpos de 0189 (dejan de nombrar el tipo), después las CHECK.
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
    -- 0189: con dos o más medidas para elegir, la medida no se fija (vive en `medida_de_candidato`).
    IF NEW.medidas = 0 AND EXISTS (SELECT 1 FROM public.grupo_de_elecciones g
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
              AND k.producto_id = NEW.producto_id
              AND ((k.medidas = 0 AND k.variante_opcion_id IS NOT DISTINCT FROM NEW.variante_opcion_id)
                   -- 0189 (M4): o UNA de las medidas que el plato ofrece para elegir (sin medida no: la medida es obligatoria).
                   OR (k.medidas > 0 AND EXISTS (
                         SELECT 1 FROM public.medida_de_candidato m
                          WHERE m.version_id = k.version_id AND m.posicion = k.posicion AND m.producto_id = k.producto_id
                            AND m.empresa_id = k.empresa_id AND m.variante_opcion_id = NEW.variante_opcion_id)))))
     OR (NEW.variante_version_de_opcion_id IS NOT NULL AND NOT EXISTS (
           SELECT 1 FROM public.version_de_opcion v
            WHERE v.id = NEW.variante_version_de_opcion_id AND v.empresa_id = NEW.empresa_id AND v.opcion_id = NEW.variante_opcion_id)) THEN
    RAISE EXCEPTION 'la unidad sellada no corresponde al contenido del combo vendido'
      USING ERRCODE = '23514', CONSTRAINT = 'linea_de_conjunto_incoherente';
  END IF;
  RETURN NEW;
END
$$;

ALTER TABLE public.componente_de_conjunto DROP CONSTRAINT componente_forma_ck;
ALTER TABLE public.componente_de_conjunto DROP CONSTRAINT componente_tipo_ck;
ALTER TABLE public.componente_de_conjunto ADD CONSTRAINT componente_tipo_ck CHECK (tipo IN ('FIJO', 'ELECCION_EN_SECCION'));
ALTER TABLE public.componente_de_conjunto ADD CONSTRAINT componente_forma_ck CHECK (
  (tipo = 'FIJO' AND producto_id IS NOT NULL AND seccion_de_carta_id IS NULL AND candidatos = 0)
  OR (tipo = 'ELECCION_EN_SECCION' AND producto_id IS NULL AND variante_opcion_id IS NULL AND seccion_de_carta_id IS NOT NULL));

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0190_lugares_con_platos_de_varias_secciones.sql';
  END IF;
END
$$;
