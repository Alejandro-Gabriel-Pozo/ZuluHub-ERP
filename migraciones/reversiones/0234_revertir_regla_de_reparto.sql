-- 0234_revertir_regla_de_reparto: quita la marca de la regla de reparto. FRENA si alguna fila ya está en 2: sin la marca, ese gasto se volvería a repartir con la regla anterior y cambiarían sus centavos.
-- Se corre en UNA sola transacción, con el dueño de la base. Repetirla ya revertida avisa (55000) y no cambia nada. No usa CASCADE. Borra solo la fila de 0234 del registro `migracion` para poder volver a aplicarla.
--
--     BEGIN;
--     \i migraciones/reversiones/0234_revertir_regla_de_reparto.sql
--     COMMIT;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): sin eso no ve las filas de todas las empresas' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attname = 'regla_de_reparto' AND NOT attisdropped
                  AND attrelid = 'public.comprobante_de_proveedor'::regclass) THEN
    RAISE EXCEPTION '0234 no está aplicada (falta su columna)' USING ERRCODE = '55000';
  END IF;
END
$$;

-- El candado primero: así nadie guarda un gasto en 2 entre la comprobación y el borrado.
LOCK TABLE public.comprobante_de_proveedor, public.ajuste_de_imputacion IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.comprobante_de_proveedor WHERE regla_de_reparto <> 1)
     OR EXISTS (SELECT 1 FROM public.ajuste_de_imputacion WHERE regla_de_reparto <> 1) THEN
    RAISE EXCEPTION 'hay gastos o ajustes guardados con la regla nueva: revertir cambiaría sus centavos' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE public.comprobante_de_proveedor DROP COLUMN regla_de_reparto;
ALTER TABLE public.ajuste_de_imputacion DROP COLUMN regla_de_reparto;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0234_regla_de_reparto.sql';
  END IF;
END
$$;
