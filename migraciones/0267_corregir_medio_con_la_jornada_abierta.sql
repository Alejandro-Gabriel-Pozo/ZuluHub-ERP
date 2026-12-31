-- 0267_corregir_medio_con_la_jornada_abierta: el medio de un cobro se corrige también con la jornada abierta, sin entrar al cierre del día (dueño, 29/12/2026, A-113 punto 43: «Con motivo
-- y registro nuevo»). Con la caja abierta lo esperado sigue al medio corregido (si no, el arqueo daría un faltante que no existe). Mientras la caja se está contando no se corrige.
-- El arqueo de una caja ya cerrada no cambia. No toca filas. Reversión: `migraciones/reversiones/0267_revertir_corregir_medio_con_la_jornada_abierta.sql`.
-- DEPENDE de 0027, 0115 y 0230.

DO $$
BEGIN
  IF to_regclass('public.correccion_de_medio') IS NULL OR to_regprocedure('public.correccion_de_medio_exigir_cobro_vigente()') IS NULL THEN
    RAISE EXCEPTION '0267 necesita 0027 y 0230 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

-- Lo que cada sesión espera por (medio, cuenta): sus movimientos, más el traslado de las correcciones de medio de sus cobros. Una corrección de un cobro después ANULADO no cuenta: la
-- anulación es el espejo del medio original y ya lo deja en cero. Una sola definición para el arqueo de la base y para la aplicación. `security_invoker`: rige el aislamiento de quien lee.
CREATE VIEW importe_de_sesion_por_medio WITH (security_invoker = true) AS
  SELECT m.empresa_id, m.sesion_id, m.medio_de_pago_id, m.cuenta_de_cobro_id, m.importe
    FROM movimiento_caja m
  UNION ALL
  SELECT k.empresa_id, m.sesion_id, t.medio, t.cuenta, t.signo * m.importe
    FROM correccion_de_medio k
    JOIN movimiento_caja m ON m.id = k.cobro_id AND m.empresa_id = k.empresa_id
   CROSS JOIN LATERAL (VALUES (k.medio_antes_id, k.cuenta_antes_id, -1), (k.medio_despues_id, k.cuenta_despues_id, 1)) AS t(medio, cuenta, signo)
   WHERE NOT EXISTS (SELECT 1 FROM movimiento_caja a WHERE a.empresa_id = k.empresa_id AND a.anula_a = k.cobro_id AND a.clase = 'ANULACION');
REVOKE ALL ON importe_de_sesion_por_medio FROM PUBLIC;
GRANT SELECT ON importe_de_sesion_por_medio TO pedernal_app;

CREATE OR REPLACE FUNCTION correccion_de_medio_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cobro record;
  v_sesion record;
  v_estado_de_jornada text;
  v_estado_de_sesion text;
  v_previa record;
  v_secuencia_vigente integer;
  v_medio_vigente uuid;
  v_cuenta_vigente uuid;
BEGIN
  IF NEW.corregido_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la corrección la registra la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'correccion_de_medio_actor_invalido';
  END IF;
  -- La sucursal y la fecha son las de la sesión del cobro (copia sellada).
  SELECT m.sesion_id, m.medio_de_pago_id, m.cuenta_de_cobro_id INTO v_cobro
    FROM public.movimiento_caja m WHERE m.id = NEW.cobro_id AND m.empresa_id = NEW.empresa_id AND m.clase = 'COBRO';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'la corrección es de un cobro'
      USING ERRCODE = '23514', CONSTRAINT = 'correccion_de_medio_cobro_invalido';
  END IF;
  SELECT s.fecha_negocio, c.sucursal_id INTO v_sesion
    FROM public.sesion_caja s JOIN public.caja c ON c.id = s.caja_id AND c.empresa_id = s.empresa_id
   WHERE s.id = v_cobro.sesion_id AND s.empresa_id = NEW.empresa_id;
  IF NEW.sucursal_id IS DISTINCT FROM v_sesion.sucursal_id OR NEW.fecha_negocio IS DISTINCT FROM v_sesion.fecha_negocio THEN
    RAISE EXCEPTION 'la sucursal y la fecha de la corrección son las de la sesión del cobro'
      USING ERRCODE = '23514', CONSTRAINT = 'correccion_de_medio_jornada_invalida';
  END IF;
  -- La sesión del cobro. Mientras se cuenta (EN_CIERRE) no se corrige: cambiaría lo esperado debajo de quien cuenta. Con la sesión tomada, el cierre a la vez choca: como en
  -- `movimiento_caja_validar_alta`, en SERIALIZABLE alcanza `FOR SHARE`; en otro aislamiento se escribe la fila para que el cierre serializable falle con 40001 y no cierre sin contarla.
  IF current_setting('transaction_isolation') = 'serializable' THEN
    SELECT s.estado INTO v_estado_de_sesion
      FROM public.sesion_caja s WHERE s.id = v_cobro.sesion_id AND s.empresa_id = NEW.empresa_id FOR SHARE;
  ELSE
    UPDATE public.sesion_caja s SET estado = s.estado
     WHERE s.id = v_cobro.sesion_id AND s.empresa_id = NEW.empresa_id AND s.estado = 'ABIERTA'
    RETURNING s.estado INTO v_estado_de_sesion;
  END IF;
  -- Una CERRADA no pasa la política de UPDATE que usan los dos bloqueos («no encontrada»): se la lee sin bloquear, su arqueo ya es inmutable.
  IF v_estado_de_sesion IS NULL THEN
    SELECT s.estado INTO v_estado_de_sesion
      FROM public.sesion_caja s WHERE s.id = v_cobro.sesion_id AND s.empresa_id = NEW.empresa_id;
  END IF;
  IF v_estado_de_sesion IS NULL OR v_estado_de_sesion NOT IN ('ABIERTA', 'CERRADA') THEN
    RAISE EXCEPTION 'la caja del cobro se está contando'
      USING ERRCODE = '23514', CONSTRAINT = 'correccion_de_medio_sesion_en_cierre';
  END IF;
  -- Con la jornada abierta o en auditoría; cerrada no. `FOR SHARE`: el cierre del día (que la toma FOR UPDATE) espera a las correcciones en vuelo, y las que llegan después lo
  -- encuentran CERRADO. El nombre de la restricción se conserva (lo conoce la aplicación).
  SELECT j.estado INTO v_estado_de_jornada
    FROM public.jornada_de_sucursal j
   WHERE j.empresa_id = NEW.empresa_id AND j.sucursal_id = NEW.sucursal_id AND j.fecha_negocio = NEW.fecha_negocio
     FOR SHARE;
  IF v_estado_de_jornada IS NULL OR v_estado_de_jornada NOT IN ('ABIERTA', 'EN_AUDITORIA') THEN
    RAISE EXCEPTION 'la jornada está cerrada'
      USING ERRCODE = '23514', CONSTRAINT = 'correccion_de_medio_jornada_no_en_auditoria';
  END IF;
  -- «Antes» es el medio VIGENTE (el original, o el destino de la corrección anterior) y la secuencia sigue sin huecos.
  SELECT k.secuencia, k.medio_despues_id, k.cuenta_despues_id INTO v_previa
    FROM public.correccion_de_medio k WHERE k.empresa_id = NEW.empresa_id AND k.cobro_id = NEW.cobro_id
   ORDER BY k.secuencia DESC LIMIT 1;
  IF FOUND THEN
    v_secuencia_vigente := v_previa.secuencia;
    v_medio_vigente := v_previa.medio_despues_id;
    v_cuenta_vigente := v_previa.cuenta_despues_id;
  ELSE
    v_secuencia_vigente := 0;
    v_medio_vigente := v_cobro.medio_de_pago_id;
    v_cuenta_vigente := v_cobro.cuenta_de_cobro_id;
  END IF;
  IF NEW.secuencia <> v_secuencia_vigente + 1 THEN
    RAISE EXCEPTION 'la secuencia de correcciones del cobro sigue sin huecos'
      USING ERRCODE = '23514', CONSTRAINT = 'correccion_de_medio_secuencia_invalida';
  END IF;
  IF NEW.medio_antes_id <> v_medio_vigente OR NEW.cuenta_antes_id IS DISTINCT FROM v_cuenta_vigente THEN
    RAISE EXCEPTION 'el medio «antes» no es el vigente del cobro'
      USING ERRCODE = '23514', CONSTRAINT = 'correccion_de_medio_antes_no_vigente';
  END IF;
  -- C4. El destino: medio y cuenta activos y compatibles, de la sucursal.
  PERFORM public.par_de_cobro_validar('correccion_de_medio', NEW.empresa_id, NEW.sucursal_id, NEW.medio_despues_id,
                                      NEW.cuenta_despues_id, true);
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION sesion_caja_verificar_cierre() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_efectivo uuid;
  v_falta_o_sobra bigint;
  v_no_cuadra bigint;
  v_linea record;
  v_billetes numeric;
BEGIN
  SELECT m.id INTO v_efectivo FROM public.medio_de_pago m WHERE m.empresa_id = NEW.empresa_id AND m.tipo = 'EFECTIVO';

  WITH reales AS (
    SELECT mc.medio_de_pago_id AS medio, mc.cuenta_de_cobro_id AS cuenta, sum(mc.importe) AS esperado
      FROM public.importe_de_sesion_por_medio mc WHERE mc.empresa_id = NEW.empresa_id AND mc.sesion_id = NEW.id
     GROUP BY 1, 2
  ), esperadas AS (
    SELECT medio, cuenta, esperado FROM reales
    UNION ALL
    SELECT v_efectivo, NULL::uuid, 0::numeric
     WHERE v_efectivo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM reales r WHERE r.medio = v_efectivo AND r.cuenta IS NULL)
  )
  SELECT count(*) FILTER (WHERE e.medio IS NULL OR a.medio_de_pago_id IS NULL),
         count(*) FILTER (WHERE e.medio IS NOT NULL AND a.medio_de_pago_id IS NOT NULL AND a.esperado <> e.esperado)
    INTO v_falta_o_sobra, v_no_cuadra
    FROM esperadas e
    FULL JOIN (SELECT * FROM public.arqueo_caja ac WHERE ac.empresa_id = NEW.empresa_id AND ac.sesion_id = NEW.id) a
      ON a.medio_de_pago_id = e.medio AND a.cuenta_de_cobro_id IS NOT DISTINCT FROM e.cuenta;
  IF v_falta_o_sobra > 0 THEN
    RAISE EXCEPTION 'el arqueo no tiene exactamente una línea por cada medio y cuenta con movimientos, más la del efectivo'
      USING ERRCODE = '23514', CONSTRAINT = 'sesion_caja_arqueo_incompleto';
  END IF;
  IF v_no_cuadra > 0 THEN
    RAISE EXCEPTION 'el esperado de una línea del arqueo no es la suma real de los movimientos'
      USING ERRCODE = '23514', CONSTRAINT = 'sesion_caja_arqueo_no_cuadra';
  END IF;

  -- El efectivo: contado = Σ(denominación × cantidad) + monedas.
  SELECT a.contado, a.contado_monedas INTO v_linea
    FROM public.arqueo_caja a
   WHERE a.empresa_id = NEW.empresa_id AND a.sesion_id = NEW.id AND a.medio_de_pago_id = v_efectivo AND a.cuenta_de_cobro_id IS NULL;
  SELECT coalesce(sum(b.denominacion::numeric * b.cantidad), 0) INTO v_billetes
    FROM public.arqueo_billete b WHERE b.empresa_id = NEW.empresa_id AND b.sesion_id = NEW.id;
  IF v_linea.contado IS DISTINCT FROM v_billetes + coalesce(v_linea.contado_monedas, 0) THEN
    RAISE EXCEPTION 'el efectivo contado no es la suma de los billetes y las monedas'
      USING ERRCODE = '23514', CONSTRAINT = 'sesion_caja_conteo_no_cuadra';
  END IF;

  -- El conforme es de quien cerró la sesión y del instante del cierre.
  IF EXISTS (
    SELECT 1 FROM public.arqueo_caja a
     WHERE a.empresa_id = NEW.empresa_id AND a.sesion_id = NEW.id AND a.conforme
       AND (a.conforme_por IS DISTINCT FROM NEW.cerrada_por OR a.conforme_en IS DISTINCT FROM NEW.cerrada_en)
  ) THEN
    RAISE EXCEPTION 'el conforme es de quien cerró la sesión y del instante del cierre'
      USING ERRCODE = '23514', CONSTRAINT = 'sesion_caja_conforme_invalido';
  END IF;
  RETURN NULL;
END
$$;

CREATE OR REPLACE FUNCTION cierre_de_caja_verificar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_faltan bigint;
  v_difieren bigint;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.jornada_de_sucursal j
     WHERE j.empresa_id = NEW.empresa_id AND j.sucursal_id = NEW.sucursal_id AND j.fecha_negocio = NEW.fecha_negocio
       AND j.estado = 'CERRADA' AND j.xmin = pg_current_xact_id()::xid
  ) THEN
    RAISE EXCEPTION 'la foto de caja se guarda con la jornada pasando a CERRADA en la misma transacción'
      USING ERRCODE = '23514', CONSTRAINT = 'cierre_de_caja_solo_al_cerrar';
  END IF;

  WITH sesiones AS (
    SELECT s.id FROM public.sesion_caja s JOIN public.caja c ON c.id = s.caja_id AND c.empresa_id = s.empresa_id
     WHERE s.empresa_id = NEW.empresa_id AND c.sucursal_id = NEW.sucursal_id AND s.fecha_negocio = NEW.fecha_negocio
  ), registrado AS (
    SELECT m.medio_de_pago_id AS medio, m.cuenta_de_cobro_id AS cuenta, sum(m.importe) AS importe
      FROM public.movimiento_caja m JOIN sesiones s ON s.id = m.sesion_id
     WHERE m.empresa_id = NEW.empresa_id GROUP BY 1, 2
  ), efectos AS (
    SELECT k.medio_antes_id AS medio, k.cuenta_antes_id AS cuenta, -m.importe AS importe
      FROM public.correccion_de_medio k JOIN public.movimiento_caja m ON m.id = k.cobro_id AND m.empresa_id = k.empresa_id
     WHERE k.empresa_id = NEW.empresa_id AND k.sucursal_id = NEW.sucursal_id AND k.fecha_negocio = NEW.fecha_negocio
       AND NOT EXISTS (SELECT 1 FROM public.movimiento_caja a WHERE a.empresa_id = k.empresa_id AND a.anula_a = k.cobro_id AND a.clase = 'ANULACION')
    UNION ALL
    SELECT k.medio_despues_id, k.cuenta_despues_id, m.importe
      FROM public.correccion_de_medio k JOIN public.movimiento_caja m ON m.id = k.cobro_id AND m.empresa_id = k.empresa_id
     WHERE k.empresa_id = NEW.empresa_id AND k.sucursal_id = NEW.sucursal_id AND k.fecha_negocio = NEW.fecha_negocio
       AND NOT EXISTS (SELECT 1 FROM public.movimiento_caja a WHERE a.empresa_id = k.empresa_id AND a.anula_a = k.cobro_id AND a.clase = 'ANULACION')
  ), correcciones AS (
    SELECT medio, cuenta, sum(importe) AS importe FROM efectos GROUP BY 1, 2
  ), declaraciones AS (
    SELECT DISTINCT ON (d.medio_de_pago_id, d.cuenta_de_cobro_id)
           d.medio_de_pago_id AS medio, d.cuenta_de_cobro_id AS cuenta, d.importe
      FROM public.declaracion_de_total d
     WHERE d.empresa_id = NEW.empresa_id AND d.sucursal_id = NEW.sucursal_id AND d.fecha_negocio = NEW.fecha_negocio
     ORDER BY d.medio_de_pago_id, d.cuenta_de_cobro_id, d.secuencia DESC
  ), conforme_general AS (
    SELECT g.conforme_por, g.conforme_en FROM public.conforme_de_jornada g
     WHERE g.empresa_id = NEW.empresa_id AND g.sucursal_id = NEW.sucursal_id AND g.fecha_negocio = NEW.fecha_negocio
  ), cierres AS (
    SELECT a.medio_de_pago_id AS medio, a.cuenta_de_cobro_id AS cuenta,
           count(*) AS lineas, count(*) FILTER (WHERE a.conforme) AS conformes, sum(a.contado) AS contado,
           (array_agg(a.conforme_por ORDER BY a.conforme_en DESC) FILTER (WHERE a.conforme))[1] AS conforme_por,
           max(a.conforme_en) AS conforme_en
      FROM public.arqueo_caja a JOIN sesiones s ON s.id = a.sesion_id
     WHERE a.empresa_id = NEW.empresa_id GROUP BY 1, 2
  ), pares AS (
    SELECT medio, cuenta FROM registrado UNION SELECT medio, cuenta FROM correcciones UNION SELECT medio, cuenta FROM declaraciones
  ), esperadas AS (
    SELECT p.medio, p.cuenta,
           coalesce(r.importe, 0) AS registrado, coalesce(c.importe, 0) AS correcciones,
           CASE
             WHEN me.tipo = 'EFECTIVO' THEN 'CONTADO'
             WHEN d.medio IS NOT NULL THEN 'DECLARADO'
             WHEN (SELECT count(*) FROM conforme_general) > 0 THEN 'CONFORME'
             WHEN ci.lineas > 0 AND ci.conformes = 0 THEN 'DECLARADO'
             WHEN ci.lineas > 0 AND ci.conformes = ci.lineas THEN 'CONFORME'
             ELSE 'SIN_DATO'
           END AS estado,
           CASE
             WHEN me.tipo = 'EFECTIVO' THEN ci.contado
             WHEN d.medio IS NOT NULL THEN d.importe
             WHEN (SELECT count(*) FROM conforme_general) > 0 THEN NULL
             WHEN ci.lineas > 0 AND ci.conformes = 0 THEN ci.contado
             ELSE NULL
           END AS declarado,
           CASE
             WHEN me.tipo = 'EFECTIVO' OR d.medio IS NOT NULL THEN NULL
             WHEN (SELECT count(*) FROM conforme_general) > 0 THEN (SELECT g.conforme_por FROM conforme_general g)
             WHEN ci.lineas > 0 AND ci.conformes = ci.lineas THEN ci.conforme_por
           END AS conforme_por,
           CASE
             WHEN me.tipo = 'EFECTIVO' OR d.medio IS NOT NULL THEN NULL
             WHEN (SELECT count(*) FROM conforme_general) > 0 THEN (SELECT g.conforme_en FROM conforme_general g)
             WHEN ci.lineas > 0 AND ci.conformes = ci.lineas THEN ci.conforme_en
           END AS conforme_en
      FROM pares p
      JOIN public.medio_de_pago me ON me.id = p.medio AND me.empresa_id = NEW.empresa_id
      LEFT JOIN registrado r ON r.medio = p.medio AND r.cuenta IS NOT DISTINCT FROM p.cuenta
      LEFT JOIN correcciones c ON c.medio = p.medio AND c.cuenta IS NOT DISTINCT FROM p.cuenta
      LEFT JOIN declaraciones d ON d.medio = p.medio AND d.cuenta IS NOT DISTINCT FROM p.cuenta
      LEFT JOIN cierres ci ON ci.medio = p.medio AND ci.cuenta IS NOT DISTINCT FROM p.cuenta
  ), guardadas AS (
    SELECT * FROM public.conciliacion_de_jornada g
     WHERE g.empresa_id = NEW.empresa_id AND g.sucursal_id = NEW.sucursal_id AND g.fecha_negocio = NEW.fecha_negocio
  )
  SELECT count(*) FILTER (WHERE e.medio IS NULL OR g.medio_de_pago_id IS NULL),
         count(*) FILTER (WHERE e.medio IS NOT NULL AND g.medio_de_pago_id IS NOT NULL AND (
                 g.registrado <> e.registrado OR g.correcciones <> e.correcciones
                 OR g.declarado IS DISTINCT FROM e.declarado OR g.estado_de_conteo <> e.estado
                 OR g.conforme_por IS DISTINCT FROM e.conforme_por OR g.conforme_en IS DISTINCT FROM e.conforme_en))
    INTO v_faltan, v_difieren
    FROM esperadas e
    FULL JOIN guardadas g ON g.medio_de_pago_id = e.medio AND g.cuenta_de_cobro_id IS NOT DISTINCT FROM e.cuenta;
  IF v_faltan > 0 THEN
    RAISE EXCEPTION 'la conciliación no tiene exactamente una línea por cada medio y cuenta con movimientos, correcciones o declaración'
      USING ERRCODE = '23514', CONSTRAINT = 'caja_conciliacion_incompleta';
  END IF;
  IF v_difieren > 0 THEN
    RAISE EXCEPTION 'una línea de la conciliación no es lo que resulta de los movimientos, las correcciones y las declaraciones'
      USING ERRCODE = '23514', CONSTRAINT = 'caja_conciliacion_no_cuadra';
  END IF;

  -- Cobrado contra el ticket (0115): `cobrado` de cada origen guardado es la Σ real de sus cobros en las sesiones de la jornada MENOS lo devuelto de ese origen EN ESA
  -- MISMA JORNADA (las devoluciones vigentes que lo citan cuyo egreso cayó en una sesión de la misma sucursal y fecha de negocio: su egreso no tiene una anulación). Sin devoluciones es la suma bruta de siempre. El total del ticket es de ventas
  -- y no se puede verificar acá.
  IF EXISTS (
    SELECT 1 FROM public.conciliacion_de_cobro_por_origen o
     WHERE o.empresa_id = NEW.empresa_id AND o.sucursal_id = NEW.sucursal_id AND o.fecha_negocio = NEW.fecha_negocio
       AND o.cobrado IS DISTINCT FROM (
         (SELECT coalesce(sum(m.importe), 0)
            FROM public.cobro co
            JOIN public.movimiento_caja m ON m.id = co.movimiento_id AND m.empresa_id = co.empresa_id
            JOIN public.sesion_caja s ON s.id = m.sesion_id AND s.empresa_id = m.empresa_id
            JOIN public.caja c ON c.id = s.caja_id AND c.empresa_id = s.empresa_id
           WHERE co.empresa_id = o.empresa_id AND co.origen_tipo = o.origen_tipo AND co.origen_id = o.origen_id
             AND c.sucursal_id = o.sucursal_id AND s.fecha_negocio = o.fecha_negocio)
         - (SELECT coalesce(sum(d.importe), 0)
              FROM public.movimiento_de_dinero d
              JOIN public.movimiento_caja m2 ON m2.id = d.movimiento_id AND m2.empresa_id = d.empresa_id
              JOIN public.sesion_caja s2 ON s2.id = m2.sesion_id AND s2.empresa_id = m2.empresa_id
              JOIN public.caja c2 ON c2.id = s2.caja_id AND c2.empresa_id = s2.empresa_id
             WHERE d.empresa_id = o.empresa_id AND d.devuelve_origen_tipo = o.origen_tipo AND d.devuelve_origen_id = o.origen_id
               AND c2.sucursal_id = o.sucursal_id AND s2.fecha_negocio = o.fecha_negocio
               AND NOT EXISTS (SELECT 1 FROM public.movimiento_caja a
                                WHERE a.empresa_id = d.empresa_id AND a.anula_a = d.movimiento_id AND a.clase = 'ANULACION'))
       )
  ) THEN
    RAISE EXCEPTION 'el cobrado de un origen no es la suma real de sus cobros en la jornada menos lo devuelto'
      USING ERRCODE = '23514', CONSTRAINT = 'caja_conciliacion_no_cuadra';
  END IF;
  RETURN NULL;
END
$$;
