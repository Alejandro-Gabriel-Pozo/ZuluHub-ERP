-- 0124_portada_de_la_carta: cada carta en línea puede tener su IMAGEN DE PORTADA (la que ve el comensal al abrir el Libro), por dirección externa. Portal de la vidriera, 3(a).
-- Diseño (DEC-CAT-018): igual que el logo de la carta (0077) y el del portal (0120): el gerente pega el link de la imagen (Cloudinary, cuenta declarada y activa); se guardan las cinco PARTES, juntas o ninguna
-- (`imagen_externa_valida`, 0077, redefinida en 0121); la web la sirve desde su propio dominio con el traedor seguro (nunca la dirección de afuera).
--
-- QUÉ CAMBIA (aditivo): cinco columnas que admiten vacío en `carta_publica`, su restricción (las cinco partes juntas o ninguna) y los permisos por columna: la aplicación las escribe (INSERT y UPDATE) y el rol
-- público las lee (SELECT). Ninguna fila existente cambia (todas quedan sin portada).
-- Defensa en profundidad (igual que el logo de la carta, 0102): una portada NUEVA o CAMBIADA sólo entra si su cuenta está declarada y activa en la empresa de la carta (disparador `carta_publica_portada_declarada`); una portada que no cambia
-- no se revalida. Un disparador y su función, sin SECURITY DEFINER (corre con quien escribe, que lee las cuentas de su empresa).
-- QUÉ NO CAMBIA: ninguna política, ninguna otra columna ni permiso. Con el código anterior y esta base todo anda igual (no escribe esas columnas ni las pide).
-- Reversión: `migraciones/reversiones/0124_revertir_portada_de_la_carta.sql` (FRENA si alguna carta tiene portada cargada; sin portadas, quita las columnas). DEPENDE de 0077 y 0102; se comprueba al empezar.

DO $$
BEGIN
  IF to_regclass('public.carta_publica') IS NULL THEN
    RAISE EXCEPTION '0124 necesita 0043 (carta_publica no existe)' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.imagen_externa_valida(text, text, text, text, text)') IS NULL THEN
    RAISE EXCEPTION '0124 necesita 0077 (imagen_externa_valida no existe)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.cuenta_de_imagen_declarada') IS NULL THEN
    RAISE EXCEPTION '0124 necesita 0102 (cuenta_de_imagen_declarada no existe)' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE carta_publica
  ADD COLUMN IF NOT EXISTS portada_proveedor text,
  ADD COLUMN IF NOT EXISTS portada_cuenta text,
  ADD COLUMN IF NOT EXISTS portada_id_publico text,
  ADD COLUMN IF NOT EXISTS portada_version text,
  ADD COLUMN IF NOT EXISTS portada_extension text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'carta_publica_portada_ck' AND conrelid = 'public.carta_publica'::regclass) THEN
    ALTER TABLE carta_publica ADD CONSTRAINT carta_publica_portada_ck
      CHECK (imagen_externa_valida(portada_proveedor, portada_cuenta, portada_id_publico, portada_version, portada_extension));
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION carta_publica_portada_declarada() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.portada_cuenta IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND (NEW.portada_proveedor, NEW.portada_cuenta, NEW.portada_id_publico, NEW.portada_version, NEW.portada_extension)
         IS NOT DISTINCT FROM (OLD.portada_proveedor, OLD.portada_cuenta, OLD.portada_id_publico, OLD.portada_version, OLD.portada_extension) THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
       SELECT 1 FROM public.cuenta_de_imagen_declarada c
        WHERE c.empresa_id = NEW.empresa_id AND c.proveedor = NEW.portada_proveedor AND c.cuenta = NEW.portada_cuenta AND c.estado = 'ACTIVA') THEN
    RAISE EXCEPTION 'la cuenta de la portada no está declarada por la empresa' USING ERRCODE = '23514', CONSTRAINT = 'carta_publica_portada_cuenta_declarada';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS carta_publica_portada_declarada ON carta_publica;
CREATE TRIGGER carta_publica_portada_declarada BEFORE INSERT OR UPDATE OF portada_proveedor, portada_cuenta, portada_id_publico, portada_version, portada_extension ON carta_publica
  FOR EACH ROW EXECUTE FUNCTION carta_publica_portada_declarada();

GRANT INSERT (portada_proveedor, portada_cuenta, portada_id_publico, portada_version, portada_extension) ON carta_publica TO pedernal_app;
GRANT UPDATE (portada_proveedor, portada_cuenta, portada_id_publico, portada_version, portada_extension) ON carta_publica TO pedernal_app;
GRANT SELECT (portada_proveedor, portada_cuenta, portada_id_publico, portada_version, portada_extension) ON carta_publica TO pedernal_publico;
