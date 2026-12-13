-- 0179_foto_de_producto: la foto de un producto en la carta en línea (DEC-CAT-044; maqueta aprobada por el dueño el 11/12/2026, artifact 2BAMQKgAeMMJvrpFQg2uZy; Cloudinary por dirección
-- externa, decisión del dueño del 12/12/2026). Mismo mecanismo que el logo y la portada de la carta (0077, 0102, 0121, 0124): se guardan las PARTES de la dirección (nunca la dirección
-- pegada), las cinco juntas o ninguna, y la cuenta tiene que estar declarada y activa por la empresa ANTES de aceptar la foto (defensa en profundidad con disparador, igual que
-- `carta_publica_logo_declarado`). Agrega además `foto_visible`: el estado visible/oculta PROPIO de la foto (checkbox «Mostrar en la carta»), aparte del «Ocultar» del producto entero
-- (no toca stock ni ventas).
--
-- Es ADITIVA y compatible hacia atrás: seis columnas nuevas que admiten el valor de hoy sin cambiar ninguna fila (las cinco de la foto nacen `NULL`, `foto_visible` nace `true`, que es
-- inocuo porque sin foto no hay nada que mostrar u ocultar), un disparador nuevo sobre columnas nuevas y privilegios por columna. Ningún código que no mande estas columnas cambia de
-- comportamiento.
-- Reglas de esta migración (las mismas de 0001 a 0174):
--  * Su reversión es un script aparte, revisado: `migraciones/reversiones/0179_revertir_foto_de_producto.sql`. FRENA (55000) si algún producto ya tiene una foto cargada.
--  * Reusa `imagen_externa_valida` (0077, redefinida en 0121): ninguna función nueva de validación, ninguna función SECURITY DEFINER nueva.
--  * RLS de `producto` ya activa y forzada (0025 y 0044): no se toca su activación; se agregan privilegios por columna y una política de SELECT más amplia para el rol público.
--  * DEPENDE de 0025 (tabla `producto`), 0077 (`imagen_externa_valida`) y 0102 (`cuenta_de_imagen_declarada`); se comprueba al empezar.

DO $$
BEGIN
  IF to_regclass('public.producto') IS NULL THEN
    RAISE EXCEPTION 'la foto de producto requiere 0025 aplicada antes (falta la tabla producto)' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.imagen_externa_valida(text, text, text, text, text)') IS NULL THEN
    RAISE EXCEPTION 'la foto de producto requiere 0077 aplicada antes (falta imagen_externa_valida)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.cuenta_de_imagen_declarada') IS NULL THEN
    RAISE EXCEPTION 'la foto de producto requiere 0102 aplicada antes (falta cuenta_de_imagen_declarada)' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'producto' AND column_name = 'foto_proveedor') THEN
    RAISE EXCEPTION 'la foto de producto nace en 0179: la columna ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE producto
  ADD COLUMN IF NOT EXISTS foto_proveedor text,
  ADD COLUMN IF NOT EXISTS foto_cuenta text,
  ADD COLUMN IF NOT EXISTS foto_id_publico text,
  ADD COLUMN IF NOT EXISTS foto_version text,
  ADD COLUMN IF NOT EXISTS foto_extension text,
  ADD COLUMN IF NOT EXISTS foto_visible boolean NOT NULL DEFAULT true;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'producto_foto_ck' AND conrelid = 'public.producto'::regclass) THEN
    ALTER TABLE producto ADD CONSTRAINT producto_foto_ck
      CHECK (imagen_externa_valida(foto_proveedor, foto_cuenta, foto_id_publico, foto_version, foto_extension));
  END IF;
END
$$;

-- Defensa en profundidad: una foto nueva o cambiada solo se guarda si su cuenta está declarada y activa en SU empresa (mismo recorrido que `carta_publica_logo_declarado`, 0102). La
-- foto que no cambia no se revalida: un producto con foto de una cuenta que la empresa retiró después sigue editándose (sus otros datos) y esa foto deja de mostrarse en la carta (lo
-- decide el lector público), sin bloquear nada acá.
CREATE FUNCTION producto_foto_declarada() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.foto_cuenta IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND (NEW.foto_proveedor, NEW.foto_cuenta, NEW.foto_id_publico, NEW.foto_version, NEW.foto_extension)
         IS NOT DISTINCT FROM (OLD.foto_proveedor, OLD.foto_cuenta, OLD.foto_id_publico, OLD.foto_version, OLD.foto_extension) THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
       SELECT 1 FROM public.cuenta_de_imagen_declarada c
        WHERE c.empresa_id = NEW.empresa_id AND c.proveedor = NEW.foto_proveedor AND c.cuenta = NEW.foto_cuenta AND c.estado = 'ACTIVA') THEN
    RAISE EXCEPTION 'la cuenta de la foto no está declarada por la empresa' USING ERRCODE = '23514', CONSTRAINT = 'producto_foto_cuenta_declarada';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER producto_foto_declarada BEFORE INSERT OR UPDATE OF foto_proveedor, foto_cuenta, foto_id_publico, foto_version, foto_extension ON producto
  FOR EACH ROW EXECUTE FUNCTION producto_foto_declarada();

GRANT EXECUTE ON FUNCTION producto_foto_declarada() TO pedernal_app;

-- La aplicación escribe las columnas nuevas (los GRANT por columna se SUMAN a los de 0025 y 0044).
GRANT INSERT (foto_proveedor, foto_cuenta, foto_id_publico, foto_version, foto_extension, foto_visible) ON producto TO pedernal_app;
GRANT UPDATE (foto_proveedor, foto_cuenta, foto_id_publico, foto_version, foto_extension, foto_visible) ON producto TO pedernal_app;
-- El rol público lee lo que la carta muestra del producto (la política `producto_publico_de_carta`, 0044/0149/0174, ya filtra qué filas; acá solo se suman las columnas nuevas).
GRANT SELECT (foto_proveedor, foto_cuenta, foto_id_publico, foto_version, foto_extension, foto_visible) ON producto TO pedernal_publico;
