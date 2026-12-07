-- 0149_revertir_cerraduras_de_la_base: deshace 0149_cerraduras_de_la_base: vuelve las siete políticas de alta de Compras a «empresa operable» (sin atar `registrado_por` a la persona del contexto) y la
-- política pública de `producto` a la de 0044 (sin mirar lo oculto). Solo AFLOJA: no toca datos, columnas ni privilegios, así que no hay pérdida de datos y no frena por filas. Avisar al dueño antes
-- de correrlo: sin 0149 la base vuelve a no frenar un alta «a nombre de otra persona» y a servir al rol público un producto oculto si algún lector nuevo no lo filtra.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0149_revertir_cerraduras_de_la_base.sql
--     COMMIT;
--
-- Borra su propia fila del registro `migracion` para poder volver a aplicarla. Se puede repetir sin que cambie nada (`ALTER POLICY` deja la política como está).

DO $$
DECLARE
  v_tabla text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base' USING ERRCODE = '42501';
  END IF;
  FOREACH v_tabla IN ARRAY ARRAY['recepcion', 'comprobante_de_proveedor', 'conciliacion', 'pago_de_comprobante', 'correccion_de_compra', 'devolucion_a_proveedor',
      'correccion_de_lo_recibido'] LOOP
    EXECUTE format(
      'ALTER POLICY %I ON %I WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))',
      v_tabla || '_app_alta', v_tabla);
  END LOOP;
END
$$;

ALTER POLICY producto_publico_de_carta ON producto
  USING (
    activo AND seccion_de_carta_id IS NOT NULL AND clase_de_uso IN ('VENDIBLE', 'REVENTA')
    AND EXISTS (
      SELECT 1 FROM public.carta_publica c
       WHERE c.codigo = current_setting('app.codigo_de_carta', true) AND c.empresa_id = producto.empresa_id
    )
  );

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0149_cerraduras_de_la_base.sql';
  END IF;
END
$$;
