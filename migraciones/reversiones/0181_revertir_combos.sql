-- 0181_revertir_combos: quita los combos (E8) y deja la base como estaba con la migración anterior a 0181. FRENA (55000) si hay datos de combos: un producto de clase
-- CONJUNTO, una versión, un lugar, un plato de lista, una opción predefinida o un sello de una línea. Son lo vendido y su historial: no se descartan sin decisión del
-- dueño (avisarle antes de correrla). Con datos, revertir es DESTRUCTIVO y no se hace.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso los conteos no verían las filas de las empresas y la reversión pasaría con datos).
-- Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0181_revertir_combos.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0181 del registro `migracion` para poder volver a aplicarla. Sobre tablas existentes deshace exactamente lo que 0181 agregó:
-- el disparador diferido de `linea_cuenta`, el CHECK `producto_conjunto_ck`, el valor CONJUNTO del CHECK de la clase de uso y el cuerpo de `precio_de_venta_validar()`
-- (vuelve el de 0025, idéntico salvo esa lista).
DO $$
DECLARE
  v_productos bigint := 0;
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.version_de_conjunto') IS NULL THEN
    RAISE EXCEPTION '0181 no está aplicada (version_de_conjunto no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_productos FROM public.producto WHERE clase_de_uso = 'CONJUNTO';
  SELECT (SELECT count(*) FROM public.version_de_conjunto) + (SELECT count(*) FROM public.componente_de_conjunto)
       + (SELECT count(*) FROM public.candidato_de_componente) + (SELECT count(*) FROM public.opcion_predefinida_de_candidato)
       + (SELECT count(*) FROM public.linea_cuenta_conjunto) + (SELECT count(*) FROM public.linea_cuenta_componente)
       + (SELECT count(*) FROM public.componente_de_linea_opcion)
    INTO v_filas;
  IF v_productos > 0 OR v_filas > 0 THEN
    RAISE EXCEPTION 'hay datos de combos (% productos CONJUNTO, % filas de contenido o sellos): no se revierte sin decisión del dueño', v_productos, v_filas
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- Lo que 0181 agregó a `linea_cuenta` primero; después las tablas de la hoja a la raíz, con los disparadores que frenan DELETE y TRUNCATE aun al dueño.
DROP TRIGGER IF EXISTS linea_de_conjunto_cuadra_linea ON public.linea_cuenta;

DROP TRIGGER IF EXISTS componente_de_linea_opcion_solo_insercion ON public.componente_de_linea_opcion;
DROP TRIGGER IF EXISTS componente_de_linea_opcion_sin_truncate ON public.componente_de_linea_opcion;
DROP TABLE public.componente_de_linea_opcion;
DROP TRIGGER IF EXISTS linea_cuenta_componente_solo_insercion ON public.linea_cuenta_componente;
DROP TRIGGER IF EXISTS linea_cuenta_componente_sin_truncate ON public.linea_cuenta_componente;
DROP TABLE public.linea_cuenta_componente;
DROP TRIGGER IF EXISTS linea_cuenta_conjunto_solo_insercion ON public.linea_cuenta_conjunto;
DROP TRIGGER IF EXISTS linea_cuenta_conjunto_sin_truncate ON public.linea_cuenta_conjunto;
DROP TABLE public.linea_cuenta_conjunto;
DROP TRIGGER IF EXISTS opcion_predefinida_solo_insercion ON public.opcion_predefinida_de_candidato;
DROP TRIGGER IF EXISTS opcion_predefinida_sin_truncate ON public.opcion_predefinida_de_candidato;
DROP TABLE public.opcion_predefinida_de_candidato;
DROP TRIGGER IF EXISTS candidato_de_componente_solo_insercion ON public.candidato_de_componente;
DROP TRIGGER IF EXISTS candidato_de_componente_sin_truncate ON public.candidato_de_componente;
DROP TABLE public.candidato_de_componente;
DROP TRIGGER IF EXISTS componente_de_conjunto_solo_insercion ON public.componente_de_conjunto;
DROP TRIGGER IF EXISTS componente_de_conjunto_sin_truncate ON public.componente_de_conjunto;
DROP TABLE public.componente_de_conjunto;
DROP TRIGGER IF EXISTS version_de_conjunto_solo_insercion ON public.version_de_conjunto;
DROP TRIGGER IF EXISTS version_de_conjunto_sin_truncate ON public.version_de_conjunto;
DROP TABLE public.version_de_conjunto;

DROP FUNCTION IF EXISTS public.linea_de_conjunto_cuadra();
DROP FUNCTION IF EXISTS public.componente_de_linea_opcion_validar_alta();
DROP FUNCTION IF EXISTS public.linea_componente_validar_alta();
DROP FUNCTION IF EXISTS public.conjunto_version_cuadra();
DROP FUNCTION IF EXISTS public.conjunto_opcion_predefinida_validar_alta();
DROP FUNCTION IF EXISTS public.conjunto_candidato_validar_alta();
DROP FUNCTION IF EXISTS public.conjunto_componente_validar_alta();
DROP FUNCTION IF EXISTS public.conjunto_version_validar_alta();

-- Producto: la lista de 0025 (ninguna fila es CONJUNTO: se comprobó arriba).
ALTER TABLE public.producto DROP CONSTRAINT producto_conjunto_ck;
ALTER TABLE public.producto DROP CONSTRAINT producto_clase_de_uso_ck;
ALTER TABLE public.producto ADD CONSTRAINT producto_clase_de_uso_ck
  CHECK (clase_de_uso IN ('MATERIA_PRIMA', 'INSUMO', 'REVENTA', 'ELABORADO', 'VENDIBLE'));

-- El cuerpo de 0025, sin CONJUNTO en la lista de clases con precio.
CREATE OR REPLACE FUNCTION public.precio_de_venta_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_clase text;
  v_unidad text;
  v_paso numeric;
  v_clase_grupo text;
  v_grupo_activo boolean;
  v_se_muestra boolean;
  v_ultima timestamptz;
BEGIN
  SELECT p.clase_de_uso, p.unidad_de_venta_id, p.paso_minimo INTO v_clase, v_unidad, v_paso
    FROM public.producto p WHERE p.id = NEW.producto_id AND p.empresa_id = NEW.empresa_id
     FOR SHARE;
  IF v_clase IS NULL THEN
    RETURN NEW;  -- la clave foránea rechaza el producto que no existe o es de otra empresa
  END IF;
  IF v_clase NOT IN ('VENDIBLE', 'REVENTA') THEN
    RAISE EXCEPTION 'solo un producto que se vende tiene precio'
      USING ERRCODE = '23514', CONSTRAINT = 'precio_de_venta_producto_no_vendible';
  END IF;
  IF NEW.unidad_id IS DISTINCT FROM v_unidad OR NEW.paso_minimo IS DISTINCT FROM v_paso THEN
    RAISE EXCEPTION 'la unidad y el paso del precio son los de la forma de venta del producto'
      USING ERRCODE = '23514', CONSTRAINT = 'precio_forma_de_venta_distinta';
  END IF;
  IF NEW.opcion_id IS NULL THEN
    -- R-18: con variante activa el precio lo da el tamaño; los precios propios del producto quedan como historial inerte.
    IF EXISTS (SELECT 1 FROM public.grupo_de_elecciones g
                WHERE g.empresa_id = NEW.empresa_id AND g.producto_id = NEW.producto_id AND g.clase = 'VARIANTE' AND g.activo) THEN
      RAISE EXCEPTION 'el producto tiene una variante activa: el precio lo da cada tamaño'
        USING ERRCODE = '23514', CONSTRAINT = 'precio_propio_con_variante';
    END IF;
  ELSE
    SELECT g.clase, g.activo, g.se_muestra_en_carta INTO v_clase_grupo, v_grupo_activo, v_se_muestra
      FROM public.opcion o
      JOIN public.grupo_de_elecciones g ON g.id = o.grupo_id AND g.empresa_id = o.empresa_id
     WHERE o.id = NEW.opcion_id AND o.empresa_id = NEW.empresa_id;
    IF v_clase_grupo IS NOT NULL THEN
      IF NOT v_grupo_activo THEN
        RAISE EXCEPTION 'el grupo de la opción no está activo'
          USING ERRCODE = '23514', CONSTRAINT = 'precio_de_venta_grupo_inactivo';
      END IF;
      IF v_clase_grupo = 'INCLUIDA' THEN
        RAISE EXCEPTION 'una opción incluida no lleva precio ni recargo'
          USING ERRCODE = '23514', CONSTRAINT = 'precio_incluida_con_recargo';
      END IF;
      IF v_clase_grupo = 'ADICIONAL' THEN
        -- No hay recargo de la empresa en esta tabla (vive en la versión de la opción): solo el propio de una sucursal.
        IF NEW.sucursal_id IS NULL THEN
          RAISE EXCEPTION 'el recargo de la empresa de una opción adicional se cambia en las opciones, no acá'
            USING ERRCODE = '23514', CONSTRAINT = 'precio_recargo_de_empresa_en_precio';
        END IF;
        IF NEW.precio IS NOT NULL AND NOT v_se_muestra THEN
          RAISE EXCEPTION 'una elección que no se muestra en la carta no puede cambiar el precio'
            USING ERRCODE = '23514', CONSTRAINT = 'precio_eleccion_oculta_con_precio';
        END IF;
      END IF;
    END IF;
  END IF;
  -- Estrictamente creciente por (producto, opción, sucursal): el último en confirmarse es el vigente (C7).
  SELECT max(p.vigente_desde) INTO v_ultima
    FROM public.precio_de_venta p
   WHERE p.empresa_id = NEW.empresa_id AND p.producto_id = NEW.producto_id
     AND p.opcion_id IS NOT DISTINCT FROM NEW.opcion_id AND p.sucursal_id IS NOT DISTINCT FROM NEW.sucursal_id;
  IF v_ultima IS NOT NULL AND NEW.vigente_desde <= v_ultima THEN
    RAISE EXCEPTION 'el precio nuevo tiene que regir después del último cargado'
      USING ERRCODE = '23514', CONSTRAINT = 'precio_fuera_de_orden';
  END IF;
  RETURN NEW;
END
$$;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0181_combos.sql';
  END IF;
END
$$;
