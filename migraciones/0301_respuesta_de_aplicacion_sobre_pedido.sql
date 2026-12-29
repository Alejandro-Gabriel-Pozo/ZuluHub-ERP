-- 0301_respuesta_de_aplicacion_sobre_pedido: aplicar un anticipo (o saldo a favor) a una factura que está en un pedido activo también pregunta «¿Este pago es el del pedido…?» (dueño, 26/12/2026; DEC-COM-259).
-- Una fila por APLICACIÓN (la clave del intento): quién contestó, cuándo y qué. Solo inserción, INSERT por columna, RLS activa y forzada; nadie recibe UPDATE, DELETE ni TRUNCATE. La persona es la del contexto firmado.
-- ADITIVA: una tabla nueva, nada de lo que existe cambia. Reversión: `migraciones/reversiones/0301_revertir_respuesta_de_aplicacion_sobre_pedido.sql` (FRENA con filas).
-- DEPENDE de 0001, 0007, 0025 y 0281. Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).
DO $$
BEGIN
  IF to_regclass('public.pedido_de_pago_factura') IS NULL OR to_regclass('public.pago_a_proveedor') IS NULL OR to_regclass('public.respuesta_de_pago_a_cuenta_sobre_pedido') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL
     OR to_regprocedure('public.empresa_operable(uuid)') IS NULL THEN
    RAISE EXCEPTION 'la respuesta de la aplicación requiere 0001, 0007, 0025 y 0281 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.respuesta_de_aplicacion_sobre_pedido') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla de 0301 ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE respuesta_de_aplicacion_sobre_pedido (
  empresa_id     uuid NOT NULL REFERENCES empresa (id),
  clave          uuid NOT NULL,
  pago_id        uuid NOT NULL,
  comprobante_id uuid NOT NULL,
  pedido_id      uuid NOT NULL,
  es_del_pedido  boolean NOT NULL,
  respondido_en  timestamptz NOT NULL DEFAULT now(),
  respondido_por uuid NOT NULL REFERENCES persona (id),
  CONSTRAINT respuesta_de_aplicacion_sobre_pedido_pkey PRIMARY KEY (empresa_id, clave),
  CONSTRAINT respuesta_aplicacion_pago_fkey FOREIGN KEY (pago_id, empresa_id) REFERENCES pago_a_proveedor (id, empresa_id),
  CONSTRAINT respuesta_aplicacion_factura_fkey FOREIGN KEY (pedido_id, comprobante_id, empresa_id) REFERENCES pedido_de_pago_factura (pedido_id, comprobante_id, empresa_id)
);
CREATE INDEX respuesta_de_aplicacion_por_factura ON respuesta_de_aplicacion_sobre_pedido (empresa_id, pedido_id, comprobante_id) WHERE NOT es_del_pedido;
CREATE TRIGGER respuesta_de_aplicacion_solo_insercion BEFORE UPDATE OR DELETE ON respuesta_de_aplicacion_sobre_pedido FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER respuesta_de_aplicacion_sin_truncate BEFORE TRUNCATE ON respuesta_de_aplicacion_sobre_pedido FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
REVOKE ALL ON respuesta_de_aplicacion_sobre_pedido FROM PUBLIC;
GRANT SELECT ON respuesta_de_aplicacion_sobre_pedido TO pedernal_app;
GRANT INSERT (empresa_id, clave, pago_id, comprobante_id, pedido_id, es_del_pedido, respondido_por) ON respuesta_de_aplicacion_sobre_pedido TO pedernal_app;
ALTER TABLE respuesta_de_aplicacion_sobre_pedido ENABLE ROW LEVEL SECURITY;
ALTER TABLE respuesta_de_aplicacion_sobre_pedido FORCE ROW LEVEL SECURITY;
CREATE POLICY respuesta_de_aplicacion_leer ON respuesta_de_aplicacion_sobre_pedido FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY respuesta_de_aplicacion_alta ON respuesta_de_aplicacion_sobre_pedido FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND respondido_por = (SELECT app_persona_id()) AND empresa_operable(empresa_id));
