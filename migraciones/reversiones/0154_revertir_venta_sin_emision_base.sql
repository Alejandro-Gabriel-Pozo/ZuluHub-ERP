-- 0154_revertir_venta_sin_emision_base: deshace 0154_venta_sin_emision_base (CVC-1).
--
-- FRENA SIEMPRE si alguna de las siete tablas tiene filas: son documentos (comprobantes, puntos de venta, conceptos, importaciones) y «no se borra, se anula»; la base anterior no tiene dónde guardarlos.
-- No hay confirmación que lo salte: con filas, se anula lo que corresponda por los casos de uso (o se resuelve con el dueño) antes de pensar en revertir. AVISAR AL DUEÑO.
-- Sin filas, borra los disparadores, las funciones y las tablas de esta migración. No usa CASCADE: ningún objeto ajeno depende de estos.
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0154_revertir_venta_sin_emision_base.sql
--     COMMIT;
--
-- Se puede repetir sin que cambie nada. Solo borra su propia fila del registro `migracion`.

DO $$
DECLARE
  v_tabla text;
  v_filas bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada' USING ERRCODE = '55000';
  END IF;
  FOREACH v_tabla IN ARRAY ARRAY['punto_de_venta_externo', 'numero_inicial_de_punto_externo', 'concepto_de_venta_cargada', 'importacion_de_comprobantes',
      'comprobante_de_venta_cargado', 'linea_de_venta_cargada', 'importe_por_alicuota_de_venta_cargada'] LOOP
    IF to_regclass('public.' || v_tabla) IS NOT NULL THEN
      EXECUTE format('SELECT count(*) FROM public.%I', v_tabla) INTO v_filas;
      IF v_filas > 0 THEN
        RAISE EXCEPTION 'la tabla % tiene % filas: no se borran (son documentos); avisar al dueño', v_tabla, v_filas USING ERRCODE = '55000';
      END IF;
    END IF;
  END LOOP;
END
$$;

-- Las hijas primero, después la cabecera y las tablas de las que dependen (el orden de las claves foráneas).
DROP TABLE IF EXISTS importe_por_alicuota_de_venta_cargada;
DROP TABLE IF EXISTS linea_de_venta_cargada;
DROP TABLE IF EXISTS comprobante_de_venta_cargado;
DROP TABLE IF EXISTS importacion_de_comprobantes;
DROP TABLE IF EXISTS concepto_de_venta_cargada;
DROP TABLE IF EXISTS numero_inicial_de_punto_externo;
DROP TABLE IF EXISTS punto_de_venta_externo;
DROP FUNCTION IF EXISTS ventas_cargadas_preparar();
DROP FUNCTION IF EXISTS ventas_cargadas_solo_cambia_estado();
DROP FUNCTION IF EXISTS ventas_cargadas_punto_transicion();
DROP FUNCTION IF EXISTS ventas_cargadas_numero_inicial_corregible();
DROP FUNCTION IF EXISTS ventas_cargadas_importacion_transicion();
DROP FUNCTION IF EXISTS ventas_cargadas_hija_en_la_transaccion_de_su_cabecera();
DROP FUNCTION IF EXISTS ventas_cargadas_validar_medio();
DROP FUNCTION IF EXISTS ventas_cargadas_validar_nota();
DROP FUNCTION IF EXISTS ventas_cargadas_cuadrar();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0154_venta_sin_emision_base.sql';
  END IF;
END
$$;
