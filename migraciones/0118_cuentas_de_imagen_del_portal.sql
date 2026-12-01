-- 0118_cuentas_de_imagen_del_portal: la puerta pública del PORTAL puede leer las cuentas de imagen ACTIVAS de la empresa de ESE portal. Portal de la vidriera, tramo E-3.
-- Diseño: la imagen del portal y las fotos de sus tarjetas se sirven desde nuestra dirección (la CSP no deja imágenes de otro sitio) y SOLO si su cuenta está declarada y activa en la empresa
-- (spec §5.7.2, 0102). La carta ya lo hacía con la política `cuenta_de_imagen_publico_de_carta`, que mira `app.codigo_de_carta`; el portal fija `app.codigo_de_portal` (0078), así que necesita la suya.
--
-- QUÉ CAMBIA (aditivo): UNA política SELECT para `pedernal_publico` sobre `cuenta_de_imagen_declarada`: devuelve SOLO las cuentas ACTIVAS de la empresa del portal que pide `app.codigo_de_portal`.
-- Sin ese valor (o con uno que no es de ningún portal) no devuelve ninguna fila. Una política por comando (la de la carta es otra, y las políticas de una misma tabla se suman con OR).
-- QUÉ NO CAMBIA: la tabla, sus columnas, sus restricciones ni sus disparadores; las políticas de la app y de la carta; los permisos (el `GRANT SELECT (empresa_id, proveedor, cuenta, estado)` a `pedernal_publico`
-- ya es por columna y de 0102: no se amplía). RLS sigue ACTIVA y FORZADA (0102). Con el código anterior y esta base todo anda igual (nadie lee por portal todavía).
-- La subconsulta pasa por la política de `portal_de_empresa` de `pedernal_publico` (0078): quien no ve el portal no ve sus cuentas.
-- Reversión: `migraciones/reversiones/0118_revertir_cuentas_de_imagen_del_portal.sql` (quita la política; no toca filas). DEPENDE de 0078 y 0102; se comprueba al empezar.

DO $$
BEGIN
  IF to_regclass('public.cuenta_de_imagen_declarada') IS NULL THEN
    RAISE EXCEPTION '0118 necesita 0102 (cuenta_de_imagen_declarada no existe)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.portal_de_empresa') IS NULL THEN
    RAISE EXCEPTION '0118 necesita 0078 (portal_de_empresa no existe)' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP POLICY IF EXISTS cuenta_de_imagen_publico_de_portal ON cuenta_de_imagen_declarada;
CREATE POLICY cuenta_de_imagen_publico_de_portal ON cuenta_de_imagen_declarada FOR SELECT TO pedernal_publico
  USING (estado = 'ACTIVA' AND EXISTS (
    SELECT 1 FROM public.portal_de_empresa p
     WHERE p.codigo = current_setting('app.codigo_de_portal', true) AND p.empresa_id = cuenta_de_imagen_declarada.empresa_id
  ));
