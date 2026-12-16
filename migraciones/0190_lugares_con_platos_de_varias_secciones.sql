-- 0190_lugares_con_platos_de_varias_secciones: un lugar «a elegir» de un combo (promoción) puede ofrecer una LISTA de platos de cualquier sección de la carta, no solo de una
-- (dueño, 15/12/2026: «Sí, avanzá con mezclar secciones»). Ejemplo: «una bebida a elegir: gaseosa (Bebidas) o agua saborizada (Sin alcohol)».
-- Depende de 0189 (las medidas a elegir valen igual en un lugar de lista mixta).
--
-- Es ADITIVA y compatible hacia atrás:
--  * Un TIPO nuevo de lugar, `ELECCION_EN_LISTA`: sin sección, con 2 a 50 platos listados y nunca «toda la sección». `ELECCION_EN_SECCION` y `FIJO` no cambian.
--  * `componente_tipo_ck` y `componente_forma_ck` se reemplazan por las mismas con el tipo nuevo (más permisivas: todo lo guardado las cumple; no reescribe filas).
--  * `CREATE OR REPLACE` de dos funciones de 0189, con su cuerpo de 0189 más lo del tipo nuevo (la reversión vuelve el cuerpo de 0189):
--    `conjunto_candidato_validar_alta` y `linea_componente_validar_alta`. `conjunto_version_cuadra` NO cambia: ya exige que los platos insertados sean EXACTAMENTE
--    `candidatos` y con órdenes 1..n, y `candidatos >= 2` lo fija el CHECK de la forma.
-- Sin tablas, columnas, privilegios ni políticas nuevas (el INSERT por columna de 0181 ya cubre `tipo` y `seccion_de_carta_id`), sin relleno de datos.
-- Su reversión es `migraciones/reversiones/0190_revertir_lugares_con_platos_de_varias_secciones.sql` (frena si algún lugar usa el tipo nuevo).
--
-- Decisiones de diseño (probadas por `test/integracion/combos-lista-mixta-migracion.test.ts`):
--  L1. `ELECCION_EN_LISTA` no lleva producto, medida fija ni sección y declara de 2 a 50 platos (`componente_forma_ck`): con menos de dos no hay nada que elegir.
--  L2. Sin repetir plato: la clave primaria del candidato (versión, lugar, producto) ya lo impide, con o sin medidas (las medidas de un plato van en `medida_de_candidato`).
--  L3. El plato de la lista se vende (como en 0181); en un lugar de una sección sigue siendo de ESA sección. De otra empresa no puede ser: la clave foránea compuesta
--      `candidato_producto_fkey` lo ata a la empresa del lugar.
--  L4. Sello de la línea (C5): con lista mixta, la unidad vendida es un plato de la lista con su medida fija o con UNA de las que ofrece, igual que en 0189.

DO $$
BEGIN
  IF to_regclass('public.medida_de_candidato') IS NULL
     OR to_regprocedure('public.conjunto_candidato_validar_alta()') IS NULL OR to_regprocedure('public.linea_componente_validar_alta()') IS NULL THEN
    RAISE EXCEPTION 'los lugares con platos de varias secciones requieren 0189 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint
              WHERE conrelid = 'public.componente_de_conjunto'::regclass AND conname = 'componente_tipo_ck'
                AND pg_get_constraintdef(oid) LIKE '%ELECCION_EN_LISTA%') THEN
    RAISE EXCEPTION 'los lugares con platos de varias secciones nacen en 0190: el tipo ya existe (alguien lo creó a mano); hay que revisarlo antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- L1. El tipo nuevo y su forma
-- ---------------------------------------------------------------------------------------------
ALTER TABLE componente_de_conjunto DROP CONSTRAINT componente_tipo_ck;
ALTER TABLE componente_de_conjunto DROP CONSTRAINT componente_forma_ck;
ALTER TABLE componente_de_conjunto ADD CONSTRAINT componente_tipo_ck CHECK (tipo IN ('FIJO', 'ELECCION_EN_SECCION', 'ELECCION_EN_LISTA'));
ALTER TABLE componente_de_conjunto ADD CONSTRAINT componente_forma_ck CHECK (
  (tipo = 'FIJO' AND producto_id IS NOT NULL AND seccion_de_carta_id IS NULL AND candidatos = 0)
  OR (tipo = 'ELECCION_EN_SECCION' AND producto_id IS NULL AND variante_opcion_id IS NULL AND seccion_de_carta_id IS NOT NULL)
  OR (tipo = 'ELECCION_EN_LISTA' AND producto_id IS NULL AND variante_opcion_id IS NULL AND seccion_de_carta_id IS NULL AND candidatos BETWEEN 2 AND 50));

-- ---------------------------------------------------------------------------------------------
-- L3. El plato de la lista; L4. el sello de la línea
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION conjunto_candidato_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_componente public.componente_de_conjunto%ROWTYPE;
  v_producto public.producto%ROWTYPE;
BEGIN
  SELECT * INTO v_componente FROM public.componente_de_conjunto c
   WHERE c.version_id = NEW.version_id AND c.posicion = NEW.posicion AND c.empresa_id = NEW.empresa_id;
  SELECT * INTO v_producto FROM public.producto p WHERE p.id = NEW.producto_id AND p.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_componente.tipo NOT IN ('ELECCION_EN_SECCION', 'ELECCION_EN_LISTA') THEN
    RETURN NEW;  -- las claves foráneas rechazan lo que no existe; el tipo FIJO lo rechaza la cuenta de C2 (candidatos = 0)
  END IF;
  IF v_producto.clase_de_uso = 'CONJUNTO' THEN
    RAISE EXCEPTION 'un combo no lleva otro combo'
      USING ERRCODE = '23514', CONSTRAINT = 'conjunto_dentro_de_conjunto';
  END IF;
  -- 0190 (L3): en un lugar de una sección el plato es de ESA sección; en un lugar de lista mixta, de cualquier sección de la empresa (la clave foránea lo ata a la empresa).
  IF v_producto.clase_de_uso NOT IN ('VENDIBLE', 'REVENTA')
     OR (v_componente.tipo = 'ELECCION_EN_SECCION' AND v_producto.seccion_de_carta_id IS DISTINCT FROM v_componente.seccion_de_carta_id) THEN
    RAISE EXCEPTION 'el plato de la lista se vende y, en un lugar de una sección, es de esa sección'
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

CREATE OR REPLACE FUNCTION linea_componente_validar_alta() RETURNS trigger LANGUAGE plpgsql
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
     OR (v_componente.tipo IN ('ELECCION_EN_SECCION', 'ELECCION_EN_LISTA') AND v_componente.candidatos > 0 AND NOT EXISTS (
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
