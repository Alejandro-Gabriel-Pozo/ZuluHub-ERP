-- 0130_gastos_permisos_de_escritura: abre la ESCRITURA de lo que 0129 dejó cerrado, para registrar un gasto «a pagar» (Compras, tramo GS-2): la naturaleza y el período del comprobante del proveedor, el rubro (`concepto_id`) del
-- renglón y las filas de imputación por sucursal.
-- ADITIVA: no crea ni cambia ninguna tabla, columna, restricción ni dato; solo suma permisos de INSERT por columna al rol de la aplicación. Los disparadores y las restricciones de 0129 son los que impiden el estado inválido
-- (un GASTO sin rubros o sin imputación, una imputación que no suma 100,00, un rubro inactivo, un renglón de gasto con producto o recepción), así que abrir el permiso no abre la puerta a escribir basura.
-- Diseño: `11-especificaciones/compras-gastos-y-servicios-diseno-2026-12-03.md` (Pedernal-docs, §3: «`0130` (GS-2) los otorga junto con el caso de uso que los escribe»).
--
-- Reglas (las de 0129 y 0065):
--  * PRIVILEGIOS MÍNIMOS por columna: el rol de la aplicación puede ESCRIBIR `naturaleza` y `periodo` del comprobante, `concepto_id` del renglón y las cinco columnas de la imputación (la fecha de registro la pone la base).
--    Nada más: no recibe UPDATE ni DELETE de lo nuevo (la imputación sigue siendo de solo inserción; un gasto se anula, no se edita) y nadie recibe TRUNCATE.
--  * Compatible hacia atrás: el código de antes de GS-2 no escribe estas columnas (usa el valor por defecto: MERCADERIA, sin período, sin rubro); el de GS-2 sí, y solo desde un caso de uso que autoriza, valida y audita.
--  * Reversión aparte y revisada: `migraciones/reversiones/0130_revertir_gastos_permisos_de_escritura.sql`. FRENA si ya hay gastos (el registro de gastos no se deja sin permiso de escritura en silencio).
--  * DEPENDE de 0129 (las columnas y la tabla de imputación); se comprueba al empezar.

DO $$
BEGIN
  IF to_regclass('public.imputacion_de_comprobante') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name = 'naturaleza')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'linea_de_comprobante' AND column_name = 'concepto_id') THEN
    RAISE EXCEPTION '0130 necesita 0129 (rubros de gasto e imputación por sucursal) aplicada antes' USING ERRCODE = '55000';
  END IF;
END
$$;

GRANT INSERT (naturaleza, periodo) ON comprobante_de_proveedor TO pedernal_app;
GRANT INSERT (concepto_id) ON linea_de_comprobante TO pedernal_app;
GRANT INSERT (empresa_id, comprobante_id, numero, sucursal_id, porcentaje) ON imputacion_de_comprobante TO pedernal_app;
