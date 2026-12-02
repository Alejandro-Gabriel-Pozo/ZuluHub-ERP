-- 0125_redes_de_la_carta: cada carta en línea puede tener los enlaces de sus redes: Instagram, WhatsApp, ubicación (Google Maps) y Facebook. Portal de la vidriera, 3(a).
-- Diseño (DEC-CAT-019): cuatro columnas que admiten vacío. Instagram, ubicación y Facebook son un enlace `https://` de una LISTA CERRADA de sitios (nunca cualquier dirección); WhatsApp es sólo el NÚMERO (8 a 15
-- dígitos, con código de país y sin «+») y la web arma el enlace `https://wa.me/<número>`. La regla vive una vez en `src/primitivas/texto/redes-de-carta.ts`; la base la copia acá y una prueba espejo las compara.
-- El ícono de cada red aparece sólo si hay enlace.
--
-- QUÉ CAMBIA (aditivo): cuatro columnas que admiten vacío en `carta_publica`, una función de validación, una restricción por columna y los permisos por columna (la aplicación escribe, el rol público lee). Ninguna
-- fila existente cambia (todas quedan sin redes).
-- QUÉ NO CAMBIA: ninguna política, ninguna otra columna ni permiso. Con el código anterior y esta base todo anda igual.
-- Reversión: `migraciones/reversiones/0125_revertir_redes_de_la_carta.sql` (FRENA si alguna carta tiene una red cargada; sin redes, quita todo). DEPENDE de 0043; se comprueba al empezar.

DO $$
BEGIN
  IF to_regclass('public.carta_publica') IS NULL THEN
    RAISE EXCEPTION '0125 necesita 0043 (carta_publica no existe)' USING ERRCODE = '55000';
  END IF;
END
$$;

-- Copia de `src/primitivas/texto/redes-de-carta.ts`. Los sitios permitidos son los que están escritos acá y nada más; el enlace no lleva usuario, puerto ni fragmento.
CREATE OR REPLACE FUNCTION red_de_carta_valida(p_red text, p_valor text) RETURNS boolean LANGUAGE sql IMMUTABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT p_valor IS NOT NULL AND CASE p_red
    WHEN 'INSTAGRAM' THEN
      char_length(p_valor) <= 200
      AND p_valor ~ '^https://(www\.)?instagram\.com/[A-Za-z0-9._-]{1,50}/?(\?[A-Za-z0-9._~%=&-]{1,100})?$'
    WHEN 'FACEBOOK' THEN
      char_length(p_valor) <= 200
      AND p_valor ~ '^https://(www\.|m\.)?(facebook|fb)\.com/[A-Za-z0-9._/-]{1,100}(\?[A-Za-z0-9._~%=&-]{1,100})?$'
    WHEN 'UBICACION' THEN
      char_length(p_valor) <= 500
      AND p_valor ~ '^https://(maps\.app\.goo\.gl/[A-Za-z0-9_-]{4,45}|goo\.gl/maps/[A-Za-z0-9_-]{4,45}|(www\.)?google\.com/maps([/?][A-Za-z0-9._~%/@,+=&?:!;-]{0,255})?|maps\.google\.com/[A-Za-z0-9._~%/@,+=&?:!;-]{0,255})$'
    WHEN 'WHATSAPP' THEN
      p_valor ~ '^[0-9]{8,15}$'
    ELSE false
  END
$$;

GRANT EXECUTE ON FUNCTION red_de_carta_valida(text, text) TO pedernal_app;

ALTER TABLE carta_publica
  ADD COLUMN IF NOT EXISTS red_instagram text,
  ADD COLUMN IF NOT EXISTS red_whatsapp text,
  ADD COLUMN IF NOT EXISTS red_ubicacion text,
  ADD COLUMN IF NOT EXISTS red_facebook text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'carta_publica_red_instagram_ck' AND conrelid = 'public.carta_publica'::regclass) THEN
    ALTER TABLE carta_publica ADD CONSTRAINT carta_publica_red_instagram_ck CHECK (red_instagram IS NULL OR red_de_carta_valida('INSTAGRAM', red_instagram));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'carta_publica_red_whatsapp_ck' AND conrelid = 'public.carta_publica'::regclass) THEN
    ALTER TABLE carta_publica ADD CONSTRAINT carta_publica_red_whatsapp_ck CHECK (red_whatsapp IS NULL OR red_de_carta_valida('WHATSAPP', red_whatsapp));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'carta_publica_red_ubicacion_ck' AND conrelid = 'public.carta_publica'::regclass) THEN
    ALTER TABLE carta_publica ADD CONSTRAINT carta_publica_red_ubicacion_ck CHECK (red_ubicacion IS NULL OR red_de_carta_valida('UBICACION', red_ubicacion));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'carta_publica_red_facebook_ck' AND conrelid = 'public.carta_publica'::regclass) THEN
    ALTER TABLE carta_publica ADD CONSTRAINT carta_publica_red_facebook_ck CHECK (red_facebook IS NULL OR red_de_carta_valida('FACEBOOK', red_facebook));
  END IF;
END
$$;

GRANT INSERT (red_instagram, red_whatsapp, red_ubicacion, red_facebook) ON carta_publica TO pedernal_app;
GRANT UPDATE (red_instagram, red_whatsapp, red_ubicacion, red_facebook) ON carta_publica TO pedernal_app;
GRANT SELECT (red_instagram, red_whatsapp, red_ubicacion, red_facebook) ON carta_publica TO pedernal_publico;
