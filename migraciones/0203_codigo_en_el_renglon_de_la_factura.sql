-- 0203_codigo_en_el_renglon_de_la_factura: el código del producto, congelado en el renglón del comprobante (dueño, 17/12/2026: «código manual opcional, sin correlativo
-- automático»; HDN tiene productos con y sin código y el renglón de la factura hoy no lo guarda). Parte FISCAL: `comprobante_linea.codigo`.
--
-- Reglas de esta migración (las mismas de 0029):
--  * ADITIVA y compatible hacia atrás: la columna admite NULL y toda fila que ya existe queda en NULL (válido). No se rellena nada, no se borra nada: los comprobantes
--    emitidos antes de 0203 quedan sin código (lo coherente con «congelar»: no se reescribe un registro fiscal).
--  * `comprobante_linea` es de solo inserción (disparadores de 0009): la columna se escribe al insertar el renglón y no se modifica después, así que el código queda
--    congelado aunque después editen el del producto. El privilegio es por columna, como el resto de la tabla.
--  * La forma permitida es la MISMA lista de permitidos que `producto.codigo` (0025, `producto_codigo_ck`): `^[A-Za-z0-9._-]{1,40}$`; una prueba de integración las compara.
--  * Sin tabla nueva, así que no hay `id uuid` que decidir (UUID v7 no aplica).
--  * Su reversión es un script aparte, revisado, que falla cerrado SIN borrar si ya hay renglones con código:
--    `migraciones/reversiones/0203_revertir_codigo_en_el_renglon_de_la_factura.sql`. El ejecutor no la aplica.
--  * ARCA no recibe renglones: el código solo se guarda (no se imprime en el PDF fiscal; eso es otra decisión).

DO $$
BEGIN
  IF to_regclass('public.comprobante_linea') IS NULL THEN
    RAISE EXCEPTION 'el código del renglón requiere 0009 (comprobante_linea) aplicada antes'
      USING ERRCODE = '55000';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'comprobante_linea' AND column_name = 'codigo'
  ) THEN
    RAISE EXCEPTION 'el código del renglón nace en 0203: la columna comprobante_linea.codigo ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE comprobante_linea ADD COLUMN codigo text
  CONSTRAINT comprobante_linea_codigo_ck CHECK (codigo IS NULL OR codigo ~ '^[A-Za-z0-9._-]{1,40}$');

GRANT INSERT (codigo) ON comprobante_linea TO pedernal_app;
