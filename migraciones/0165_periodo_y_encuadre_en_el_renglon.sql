-- 0165_periodo_y_encuadre_en_el_renglon: el renglón de venta (`linea_cuenta`) puede llevar el PERÍODO DE SERVICIO (fechas civiles de Argentina, `desde` y `hasta`) y el ENCUADRE
-- (qué se alquila: texto opaco con solo su forma). Brief `PR-FIS-servicios-con-periodo-DISENO.md` v1.1 §3.1, §3.6 y §3.10, PR-1 (Ventas). Fiscal no cambia.
--
--  P1. Tres columnas nuevas y nulas, sin DEFAULT: toda línea que ya existe queda «sin período» (= se factura como productos, igual que hoy). Las escribe solo el caso de uso público de
--      Ventas con el que reservas crea el renglón (`agregarLineaConPeriodoEnTx`); ningún otro camino las manda (la web no las tiene en su esquema de entrada).
--  P2. `linea_periodo_ck`: período y encuadre van JUNTOS o NINGUNO; `desde <= hasta`; fechas dentro de 2000-01-01 a 2200-12-31 (como `ticket_fecha_ck`); el encuadre solo tiene la forma
--      `^[A-Z_]{1,20}$` (la lista cerrada de valores vive en el dominio de quien lo decide, no acá: Ventas no aprende el vocabulario de reservas).
--  P3. `linea_validar_cambio` suma las tres columnas a lo que no se edita (el cuerpo vigente de 0055 más tres comparaciones). Sin esto el período sería editable y una línea «no se edita».
--      `linea_validar_alta` no necesita cambios: no valida columna por columna (solo cuenta abierta, posición reservada, estado vigente y versión de la variante).
--
-- Reglas de esta migración (las mismas de 0036, 0047 y 0055):
--  * Es ADITIVA y compatible hacia atrás: columnas nulas sin valor por defecto (no reescriben la tabla), una restricción que las filas existentes cumplen (todas en NULL) y una función de
--    disparador reemplazada (`CREATE OR REPLACE`, misma firma, mismo `search_path`, mismo disparador). El código viejo no lee ni escribe las columnas nuevas y sigue andando.
--  * No agrega funciones SECURITY DEFINER ni cambia roles. Sin tablas nuevas: `linea_cuenta` ya es de la empresa con su RLS y las columnas nuevas la heredan.
--  * Su reversión es `migraciones/reversiones/0165_revertir_periodo_y_encuadre_en_el_renglon.sql`: FRENA si alguna línea ya tiene período o encuadre (DESTRUCTIVA en ese caso: se
--    perdería el período de lo ya cobrado y la reversión exige confirmación explícita). El ejecutor no la aplica.
-- DEPENDE de 0028 y 0055 (la versión vigente de `linea_validar_cambio` y `linea_cuenta.nombre_de_cocina`); se comprueba al empezar.

DO $$
BEGIN
  IF to_regclass('public.linea_cuenta') IS NULL OR to_regprocedure('public.linea_validar_cambio()') IS NULL OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'linea_cuenta' AND column_name = 'nombre_de_cocina'
  ) THEN
    RAISE EXCEPTION 'esta migración requiere 0028_ventas y 0055_salon_copias_y_nombre_de_cocina aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'linea_cuenta' AND column_name IN ('periodo_desde', 'periodo_hasta', 'encuadre')
  ) THEN
    RAISE EXCEPTION 'el período y el encuadre del renglón nacen en 0165: alguna de las columnas ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- P1 y P2. Las columnas y su restricción.
ALTER TABLE linea_cuenta
  ADD COLUMN periodo_desde date,
  ADD COLUMN periodo_hasta date,
  ADD COLUMN encuadre text;
ALTER TABLE linea_cuenta ADD CONSTRAINT linea_periodo_ck CHECK (
  (periodo_desde IS NULL) = (periodo_hasta IS NULL)
  AND (periodo_desde IS NULL) = (encuadre IS NULL)
  AND (encuadre IS NULL OR encuadre ~ '^[A-Z_]{1,20}$')
  AND (periodo_desde IS NULL OR (
        periodo_desde <= periodo_hasta
    AND periodo_desde BETWEEN date '2000-01-01' AND date '2200-12-31'
    AND periodo_hasta BETWEEN date '2000-01-01' AND date '2200-12-31')));
-- Privilegio: INSERT por columna, como el resto de la línea (ningún UPDATE de estas columnas).
GRANT INSERT (periodo_desde, periodo_hasta, encuadre) ON linea_cuenta TO pedernal_app;

-- P3. Cambio: el cuerpo vigente de 0055 más el período y el encuadre en lo inmutable.
CREATE OR REPLACE FUNCTION linea_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  -- Todo lo que se congeló al agregar la línea queda como está: solo cambia `estado` (y su marca de anulación).
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.cuenta_id IS DISTINCT FROM OLD.cuenta_id
     OR NEW.posicion IS DISTINCT FROM OLD.posicion OR NEW.producto_id IS DISTINCT FROM OLD.producto_id
     OR NEW.descripcion IS DISTINCT FROM OLD.descripcion OR NEW.variante_opcion_id IS DISTINCT FROM OLD.variante_opcion_id
     OR NEW.variante_nombre IS DISTINCT FROM OLD.variante_nombre
     OR NEW.variante_version_de_opcion_id IS DISTINCT FROM OLD.variante_version_de_opcion_id
     OR NEW.precio_id IS DISTINCT FROM OLD.precio_id
     OR NEW.origen_del_precio IS DISTINCT FROM OLD.origen_del_precio OR NEW.moneda IS DISTINCT FROM OLD.moneda
     OR NEW.precio_base IS DISTINCT FROM OLD.precio_base OR NEW.precio_unitario IS DISTINCT FROM OLD.precio_unitario
     OR NEW.importe_fijo IS DISTINCT FROM OLD.importe_fijo
     OR NEW.cantidad IS DISTINCT FROM OLD.cantidad OR NEW.unidad_de_venta IS DISTINCT FROM OLD.unidad_de_venta
     OR NEW.paso_de_cantidad IS DISTINCT FROM OLD.paso_de_cantidad OR NEW.alicuota IS DISTINCT FROM OLD.alicuota
     OR NEW.controla_stock IS DISTINCT FROM OLD.controla_stock OR NEW.creada_por IS DISTINCT FROM OLD.creada_por
     OR NEW.creada_en IS DISTINCT FROM OLD.creada_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en
     OR NEW.departamento_id IS DISTINCT FROM OLD.departamento_id
     OR NEW.camino_de_clasificacion IS DISTINCT FROM OLD.camino_de_clasificacion
     OR NEW.nombre_de_cocina IS DISTINCT FROM OLD.nombre_de_cocina
     OR NEW.periodo_desde IS DISTINCT FROM OLD.periodo_desde
     OR NEW.periodo_hasta IS DISTINCT FROM OLD.periodo_hasta
     OR NEW.encuadre IS DISTINCT FROM OLD.encuadre THEN
    RAISE EXCEPTION 'una línea no se edita: se anula con motivo y se agrega otra'
      USING ERRCODE = '23514', CONSTRAINT = 'linea_inmutable';
  END IF;
  IF OLD.estado = 'ANULADA' THEN
    RAISE EXCEPTION 'una línea anulada no se puede modificar'
      USING ERRCODE = '23514', CONSTRAINT = 'linea_anulada_congelada';
  END IF;
  IF NEW.estado = 'ANULADA' THEN
    IF NEW.anulada_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'la línea la anula la persona del contexto'
        USING ERRCODE = '23514', CONSTRAINT = 'linea_persona_del_contexto';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.cuenta_consumo c WHERE c.id = NEW.cuenta_id AND c.empresa_id = NEW.empresa_id AND c.estado = 'ABIERTA') THEN
      RAISE EXCEPTION 'solo se anulan líneas de una cuenta abierta'
        USING ERRCODE = '23514', CONSTRAINT = 'linea_cuenta_no_abierta';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
