-- 0161_revertir_efectivo_desde_el_alta: deshace 0161_efectivo_desde_el_alta (quita el permiso y la política con que el alta de plataforma siembra el Efectivo).
--
-- NO pierde datos y NO borra los medios Efectivo que agregó 0161 a las empresas existentes: son datos válidos (el sistema ya los crea al crear la primera caja) y pueden tener
-- movimientos o arqueos. Las constancias de auditoría tampoco se tocan (solo inserción). Tras revertir, el alta de una empresa vuelve a no sembrar el Efectivo (revertir junto con el código del alta).
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0161_revertir_efectivo_desde_el_alta.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base' USING ERRCODE = '42501';
  END IF;
END
$$;

DROP POLICY IF EXISTS medio_de_pago_plataforma_admin_alta ON public.medio_de_pago;
DROP POLICY IF EXISTS medio_de_pago_plataforma_sembrar ON public.medio_de_pago;
REVOKE INSERT (id, empresa_id, tipo, nombre) ON public.medio_de_pago FROM pedernal_plataforma;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0161_efectivo_desde_el_alta.sql';
  END IF;
END
$$;
