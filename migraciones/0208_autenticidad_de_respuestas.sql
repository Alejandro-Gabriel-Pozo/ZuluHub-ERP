-- 0208_autenticidad_de_respuestas: la AUTENTICIDAD de una respuesta por correo a un pedido de pago (Compras; tramo 4). Decisión del dueño (18/12/2026, vía Padre, DEC-COM-206: «si a ambas»): lo que no pasa la verificación DMARC del correo se marca como DUDOSA.
-- Solo ETIQUETA: la respuesta se guarda igual (no se oculta ni se descarta por esto). La calcula el código (cálculo puro sobre el encabezado authentication-results del servidor receptor) y la base solo exige que sea uno de tres valores.
-- ADITIVA: una columna nueva en `respuesta_de_pedido` (0206), NOT NULL con valor por defecto constante (no reescribe filas ni dispara los disparadores de solo inserción) y una concesión de INSERT por columna. Nada existente cambia.
--  * CONFIABLE: el servidor receptor dice dmarc=pass. DUDOSA: dice otra cosa conocida (fail, none, …). DESCONOCIDA: el dato falta o no se entendió (y lo que ya estaba guardado antes de esta migración). Falla cerrado: nada es CONFIABLE por omisión.
--  * La tabla sigue siendo de solo inserción: el valor se fija al insertar y no cambia.
-- DEPENDE de 0206 (`respuesta_de_pedido`); se comprueba al empezar. Reversión aparte (`migraciones/reversiones/0208_revertir_autenticidad_de_respuestas.sql`; FRENA si alguna fila ya tiene un valor distinto del de omisión).
-- Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).
DO $$
BEGIN
  IF to_regclass('public.respuesta_de_pedido') IS NULL OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pedernal_app') THEN
    RAISE EXCEPTION 'la autenticidad de las respuestas requiere 0206 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.respuesta_de_pedido'::regclass AND attname = 'autenticidad' AND NOT attisdropped) THEN
    RAISE EXCEPTION 'la autenticidad nace en 0208: la columna ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE respuesta_de_pedido
  ADD COLUMN autenticidad text NOT NULL DEFAULT 'DESCONOCIDA'
  CONSTRAINT respuesta_autenticidad_ck CHECK (autenticidad IN ('CONFIABLE', 'DUDOSA', 'DESCONOCIDA'));

GRANT INSERT (autenticidad) ON respuesta_de_pedido TO pedernal_app;
