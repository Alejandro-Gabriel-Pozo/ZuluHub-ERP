-- 0121_punto_en_el_id_de_imagen: el identificador público de una imagen de Cloudinary admite «.» DENTRO de un tramo (caso real: `WhatsApp_Image_2026-08-13_at_12.05.40_wrq6c9.jpg`, que daba ID_INVALIDO).
-- Decisión del dueño (01/12/2026). Reemplaza el cuerpo de `imagen_externa_valida` (0077), la ÚNICA copia en la base del alfabeto del id (la usan los CHECK de `carta_publica` -logo-, `portal_de_empresa` -imagen y logo- y
-- `portal_tarjeta` -foto-). Espejo de `esIdPublico` en `src/capacidades/activos/direccion-externa.ts`; una prueba compara los dos.
--
-- QUÉ CAMBIA (aditivo): un tramo del id ya no es solo `[A-Za-z0-9_-]+`, sino uno o más de esos grupos separados por UN solo punto (nunca al principio ni al final del tramo, nunca «..»). Todo lo que valía antes
-- sigue valiendo (el nuevo alfabeto es un superconjunto), así que ninguna fila existente cambia ni se vuelve a validar. QUÉ NO CAMBIA: la cuenta, la versión, las extensiones, el largo (1 a 200), el separador «/», los
-- permisos (CREATE OR REPLACE conserva el GRANT EXECUTE) ni ningún CHECK (siguen llamando a la misma función). Con el código anterior y esta base todo anda igual.
-- Reversión: `migraciones/reversiones/0121_revertir_punto_en_el_id_de_imagen.sql` (FRENA si alguna fila ya tiene un id con punto: volver a la regla vieja la dejaría inválida).

DO $$
BEGIN
  IF to_regprocedure('public.imagen_externa_valida(text, text, text, text, text)') IS NULL THEN
    RAISE EXCEPTION '0121 necesita 0077 (imagen_externa_valida no existe)' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION imagen_externa_valida(p_proveedor text, p_cuenta text, p_id_publico text, p_version text, p_extension text)
  RETURNS boolean LANGUAGE sql IMMUTABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT CASE
    WHEN p_proveedor IS NULL AND p_cuenta IS NULL AND p_id_publico IS NULL AND p_version IS NULL AND p_extension IS NULL THEN true
    WHEN p_proveedor IS NULL OR p_cuenta IS NULL OR p_id_publico IS NULL OR p_version IS NULL OR p_extension IS NULL THEN false
    ELSE p_proveedor IN ('CLOUDINARY')
      AND p_cuenta ~ '^[a-z0-9_-]{1,64}$'
      AND char_length(p_id_publico) BETWEEN 1 AND 200
      AND p_id_publico ~ '^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*(/[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*)*$'
      AND p_version ~ '^[1-9][0-9]{0,11}$'
      AND p_extension IN ('jpg', 'jpeg', 'png', 'webp')
  END
$$;
