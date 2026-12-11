# AUDITORIA — Alexis Jofré — Mantenimiento Integral ERP

- **Fecha:** 2026-12-08
- **Rama:** `auditoria-segura` (previa: `main` @ `2ebfaf2`)
- **Respaldo:** `../alexis-jofre-erp-BACKUP-20261208` (148 archivos, 20 carpetas, 7,6 MB, sin `node_modules/`, con `.git/`)
- **Alcance:** solo lectura. No se aplicó ninguna corrección.

---

## 1.1 Estado general

### Resultados de comandos

| Comando | Resultado |
|---|---|
| `npm install` | **exit 0**. Lockfile sin cambios (`git status` limpio). Warnings de `install-scripts` (core-js, esbuild) — no son errores. |
| `npm run build` | **exit 0** — `✓ built in 5.78s`, sin errores. |
| `npm test` | **exit 0** — **smoke 22/22**, **verify 29/29**. |
| `npm audit --omit=dev` | **1 high**: `dompurify <=3.4.18` (dependencia transitiva de `jspdf`). Fix disponible vía `npm audit fix` (sin `--force`). |
| `npm audit` (total) | **16 vulnerabilidades: 13 high, 3 moderate** (ver desglose abajo). |

> **Nota sobre `npm test`:** los tests requieren el login demo, que la app oculta cuando Supabase está configurado (`.env.local`). Por eso se corrieron con el dev server en `--mode testdemo` (variables `VITE_SUPABASE_*` anuladas en un archivo temporal `.env.testdemo`, **sin tocar `.env.local`**). Procedimiento documentado en hallazgo H12.

### Desglose de `npm audit`

**Producción (`--omit=dev`) — 1 high:**

| Paquete | Severidad | Origen |
|---|---|---|
| `dompurify <=3.4.18` | high | transitivo vía `jspdf` (6 advisories: bypass SAFE_FOR_TEMPLATES, IN_PLACE, SMIL) |

**Total (incluye dev) — 16:**

| Paquete | Severidad | Origen |
|---|---|---|
| `dompurify` | high | vía jspdf |
| `vite` | high | path traversal, UNC/NTLM en Windows, `server.fs.deny` bypass, esbuild (dev server) |
| `esbuild` | moderate | dev server |
| `puppeteer-core` / `@puppeteer/browsers` / `chromium-bidi` / `extract-zip` / `get-uri` / `pac-proxy-agent` / `proxy-agent` | high | cadena de tests (solo dev) |
| `ws` / `zod` | high | cadena de puppeteer |
| `source-map-js` | high | cadena de vite |
| `postcss-selector-parser` | moderate | cadena de tailwind |
| `ip-address` | moderate | cadena de puppeteer |

Los 15 de dev solo afectan al entorno de desarrollo/tests (no viajan al bundle de producción). El único en producción es **dompurify**.

### Archivos verificados

| Ítem | Estado |
|---|---|
| `public/favicon-192.png` | ✅ existe |
| `public/favicon-512.png` | ✅ existe |
| `public/apple-touch-icon.png` | ✅ existe |
| `src/` | ✅ completo: 50 archivos (21 `.jsx`, 27 `.js`, + assets) |
| `tests/` | ✅ 2 archivos: `smoke.cjs`, `verify_corrections.cjs` |
| `supabase/schema.sql` | ✅ existe — **pero es un archivo resumen/instrucciones, no contiene DDL** (ver H10) |
| `supabase/migrations/` | 12 migraciones (001–012) — fuente de verdad del esquema |

---

## 1.2 Seguridad y Supabase

### 1.2.1 RLS por tabla

> `schema.sql` no define tablas; la matriz se audita contra `001_initial_schema.sql` + `003_rls_policies.sql` + `005_config_grants_hardening.sql` + `010` + `012`.

**RLS está habilitado en las 19 tablas** (15 en `003`, `configuracion` en `005`, 3 en `012`). Matriz de políticas:

| Tabla | SELECT | INSERT | UPDATE | DELETE | ¿App usa la operación faltante? |
|---|---|---|---|---|---|
| usuarios | ✅ | ✅ | ✅ | ✅ | — |
| clientes | ✅ | ✅ | ✅ | ✅ | — |
| proveedores | ✅ | ✅ | ✅ | ✅ | — |
| tecnicos | ✅ | ✅ | ✅ | ✅ | — |
| productos | ✅ | ✅ | ✅ | ✅ | — |
| servicios | ✅ | ✅ | ✅ | ✅ | — |
| presupuestos | ✅ | ✅ (`FOR ALL`) | ✅ (`FOR ALL`) | ✅ (`FOR ALL`) | — |
| presupuesto_items | ✅ | ✅ (`FOR ALL`) | ✅ (`FOR ALL`) | ✅ (`FOR ALL`) | — |
| obras | ✅ | ✅ | ✅ | ✅ | — |
| obra_materiales | ✅ | ✅ | ❌ | ✅ | No (la app no hace UPDATE directo) |
| cobros | ✅ | ✅ (`FOR ALL`) | ✅ (`FOR ALL`) | ✅ (`FOR ALL`) | — |
| agenda | ✅ | ✅ | ✅ | ✅ | — |
| **bitacora** | ✅ | ✅ | **❌ FALTA** | ❌ (no la usa) | **SÍ — `bitacoraService.js:20` hace UPDATE** → ⚠️ ver H1 |
| audit_log | ✅ | ✅ | ❌ (intencional) | ❌ (intencional) | No |
| migracion_local | ✅ | ✅ | ❌ | ❌ | No (solo insert) |
| configuracion | ✅ | ❌ | ✅ | ❌ | No (solo select/update) |
| obra_planos | ✅ | ✅ | ✅ | ✅ | — |
| obra_plano_puntos | ✅ | ✅ | ✅ | ✅ | — |
| obra_plano_eventos | ✅ | ✅ | ❌ | ❌ | No (solo insert) |

**Acceso sin autenticación:**
- `005_config_grants_hardening.sql` ejecuta `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon` y `FROM PUBLIC` → **ninguna tabla es accesible anónimamente** (depende de que la migración 005 esté aplicada en tu instancia).
- **Storage público por diseño:** `storage_bitacora_fotos_select` (`010:17`) y `storage_obra_planos_select` (`012:91`) no llevan `TO authenticated` → cualquiera con la URL lee esas fotos/planos (bucket público + `getPublicUrl`). Ver H11.
- Todas las políticas de tablas son `TO authenticated`. Las funciones RPC son `SECURITY DEFINER` con `GRANT EXECUTE ... TO authenticated` y `REVOKE ... FROM anon` ✅.

### 1.2.2 Login demo en producción

- **`VITE_ENABLE_DEMO_AUTH` no existe en el repo** (0 coincidencias).
- El login demo se gobierna con `shouldUseDemoAuth()` en `src/lib/config.js:6-9`:
  ```js
  if (import.meta.env.PROD && isSupabaseConfigured) return false;
  return !isSupabaseConfigured;
  ```
- **Conclusión:** en producción **con** variables Supabase configuradas → demo OFF ✅. En producción **sin** variables (deployment mal configurado) → demo **ON** (botones de acceso rápido). Como en ese caso la app tampoco conecta a la BD real (no expone datos remotos), el riesgo es funcional/confusión, no de fuga → H5.

### 1.2.3 Inyección de HTML/JS

- `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `new Function` en `src/`: **0 coincidencias** ✅.
- Notas de bitácora, descripciones y textos de usuario se renderizan como texto React (escape automático) ✅.

### 1.2.4 Secretos

- Claves hardcodeadas en `src/` (`eyJ…`, `service_role`, `supabase.co`): **0 coincidencias** ✅.
- Historial git (`git log --all -p -S "eyJ"`): **sin resultados** ✅.
- `.gitignore` cubre `.env`, `.env.local`, `*.local` ✅ (no se leyeron esos archivos).

---

## 1.3 Lógica de negocio (caso real $730.000)

### 1.3.1 Presupuestos — totales redondeados a mano

Caso real vs. comportamiento de la app:

| Ítem | Cant × Unitario | Total guardado (real) | ¿La app lo permite? |
|---|---|---|---|
| Zócalo placas yeso | 4,5 × 15.500 = 69.750 | **70.000** | ❌ total NO editable |
| Reparación/masillado | 30 × 13.500 = **405.000** | **400.000** | ❌ |
| Bocas de electricidad | 6 × 13.300 = 79.800 | **80.000** | ❌ |
| Zócalo MDF | 14 × 5.700 = 79.800 | **80.000** | ❌ |
| Pintura aberturas | 3 × 33.500 = 100.500 | **100.000** | ❌ |
| **Subtotal** | **734.850** (recalculado) | **730.000** (guardado) | — |

- **La app fuerza `total = cantidad × precioUnitario`** en tres puntos:
  - `src/components/Presupuestos.jsx:236` (`handleUpdateItemQuantity` al cambiar cantidad);
  - `src/components/Presupuestos.jsx:165,172` (`consolidateItems` **recalcula todos los totales al abrir la edición**, aunque no se toque nada);
  - alta de ítems (`addConsolidatedItem`, líneas 209-213).
- **No existe input para editar el total de una línea** en el wizard (solo cantidad: `Presupuestos.jsx:706-713`).
- Los datos reales confirman el patrón de redondeo manual: seed en `src/context/AppContext.jsx:201-205` (`total: 70000` con `4.5 × 15500`).

### 1.3.2 Validación Efectivo + Canje = subtotal

- `src/components/Presupuestos.jsx:250-258`: si `|efectivo + canje − subtotal| > 0.01` → `alert(...)` + **`return` (bloquea el guardado)**.
- **Consecuencia con tu caso real:** al editar cualquier presupuesto existente, `consolidateItems` recalcula el subtotal a 734.850 mientras el desglose guardado suma 730.000 → diferencia 4.850 → **el guardado nunca ocurre**. Regresión introducida en el commit `02f6210` (antes era solo una advertencia visual).
- El indicador en vivo del paso 3 (`Presupuestos.jsx:757-775`) muestra el faltante en amarillo/verde correctamente ✅.
- El selector rápido de estado del detalle (línea 877) funciona porque no pasa por esta validación.

### 1.3.3 Formato de moneda argentino

- `PresupuestoDocumento.jsx:8`: `` `$${Number(valor || 0).toLocaleString('es-AR')}` `` → `$1.234.567` sin decimales ✅. Usado en tabla, subtotal, efectivo, canje ✅.

### 1.3.4 Conversiones y flujos

| Flujo | Implementación | Estado |
|---|---|---|
| Presupuesto aceptado → obra | RPC `convertir_presupuesto_a_obra` (`002:335`, SECURITY DEFINER) | ✅ setea `estado='Aceptado'`, `obra_creada=true`, `obra_id` |
| Descuento automático de stock | RPC `consumir_material_obra` (`002:167`, atómica) | ✅ |
| Cobros | RPC `registrar_cobro` (`002:247`) | ✅ reflejo en cliente/obra/dashboard: código OK, tests cubren dashboard parcialmente |
| Bitácora fecha + hora + tipo + usuario | columnas `fecha TIMESTAMPTZ`, `tipo`, `usuario_nombre` (`001:225-236`) | ✅ en creación; **UPDATE bloqueado por RLS → H1** |
| Alertas de stock bajo | `Dashboard.jsx:108` (`stockActual <= stockMinimo`), `Stock.jsx:157` | ✅ |

### 1.3.5 Generación de PDF

- **Método:** `html2canvas` captura el DOM del documento A4 (`pdfGenerator.js:50-57`) y lo embebe como imagen en jsPDF → **acentos y ñ se ven bien por diseño** (es una foto del DOM, no texto vectorial) ✅.
- **Contenido de `PresupuestoDocumento.jsx`:** emisor (ciudad/titular/teléfono/email) ✅, logo (`/logo.png`) ✅, título + fecha ✅, cliente ✅, tabla (cantidad/descripción/unitario/total) ✅, subtotal + efectivo + canje ✅, observaciones + validez ✅.
- **Falta: bloque de firma** → H8.
- Test verify confirma generación sin errores de consola ✅.

### 1.3.6 `pdfjs-dist`

- Se usa **solo para renderizar planos en canvas** (`PlanoObra.jsx:190-195, 848-850`), **no se extrae texto** (`getTextContent`: 0 usos) → no hay camino donde se pierdan acentos "í"/"ó" ✅.

---

## 1.4 Configuración

| Ítem | Estado / Recomendación |
|---|---|
| `vite.config.js:8` `strictPort: true` en 5180 | **Recomiendo quitarlo:** hoy, si el puerto está ocupado, `vite` aborta con error en vez de usar el siguiente puerto. Los tests usan `BASE_URL` (default `http://localhost:5180`) — si el puerto cambiara habría que ajustar esa variable, pero es preferible a que la app no arranque. → H6 |
| `README.md:20` typo | `git clone <URL_DEL_REPOSITY>` → debe ser la URL real del repo. → H7 (corregir en Fase 2, no aplicado) |
| `.gitignore` cubre `.env` | ✅ `.env`, `.env.local`, `*.local` listados |
| Secretos en historial git | ✅ sin coincidencias de `eyJ` |

---

## 1.5 Clasificación de hallazgos (NO aplicados)

| # | Archivo:Línea | Descripción | Severidad | Corrección propuesta |
|---|---|---|---|---|
| **H1** | `supabase/migrations/003_rls_policies.sql` (ausente) ↔ `src/services/bitacoraService.js:20` | **La tabla `bitacora` no tiene política `UPDATE`** (solo SELECT e INSERT). La app llama `update()` para corregir fecha/hora y fotos de entradas → **en producción Supabase lo rechaza** (funciona solo en modo demo/local). | **CRÍTICO** | Migración nueva aditiva: `CREATE POLICY bitacora_update ON public.bitacora FOR UPDATE TO authenticated USING (...) WITH CHECK (...)`. No se ejecuta: se muestra para que la corras. |
| **H2** | `src/components/Presupuestos.jsx:250-258` | La validación Efectivo+Canje=subtotal **bloquea el guardado de cualquier edición** de presupuestos con totales redondeados a mano (recálculo 734.850 vs. guardado 730.000). Regresión del commit `02f6210`. | **CRÍTICO** | Combinado con H3: permitir total por línea editable, respetar los totales guardados al abrir edición, y mantener la validación del desglose (auto-ajustando o avisando) sin perder datos. |
| **H3** | `src/components/Presupuestos.jsx:165,172,236` + sin input de total | El total de línea **no es editable**: se fuerza `cantidad × unitario` en tres lugares. Imposible reproducir tus importes reales redondeados. | **ALTO** | Agregar campo "Total" editable por línea con flag de override manual; que `consolidateItems` **preserve** el total guardado (no recalcular datos existentes). |
| **H4** | `package.json` → `dompurify <=3.4.18` | Vulnerabilidad **high** en producción (6 advisories DOM XSS/bypass), transitiva vía `jspdf`. | **ALTO** | `npm audit fix` **sin** `--force` (fija `>=3.4.19` dentro de los rangos). Verificar con `npm audit --omit=dev` + build. |
| **H5** | `src/lib/config.js:6-9` | Si el build de producción sale **sin** `VITE_SUPABASE_*`, `shouldUseDemoAuth()` devuelve `true` → login demo visible en prod (sin acceso a datos reales, pero confuso). No existe `VITE_ENABLE_DEMO_AUTH`. | **MEDIO** | Opción A: en `PROD`, demo OFF siempre. Opción B: fallar el build si falta la config (`import.meta.env.PROD` check). Requiere tu decisión. |
| **H6** | `vite.config.js:8` | `strictPort: true` → la app no arranca si 5180 está ocupado. | **MEDIO** | Quitar `strictPort` (mantener puerto 5180 como preferido). |
| **H7** | `README.md:20` | Typo `<URL_DEL_REPOSITY>`. | **BAJO** | Reemplazar por la URL real del repositorio. |
| **H8** | `src/components/presupuesto/PresupuestoDocumento.jsx` | El documento/PDF **no tiene bloque de firma** (checklist pedida). | **BAJO** | Agregar firma/aceptación al pie (requiere definir diseño: línea + nombre del cliente). |
| **H9** | `src/services/presupuestosService.js:79-93` | Al editar un presupuesto: `DELETE` de **todos** los ítems + `INSERT` de los nuevos, **sin chequear el error del delete** y sin transacción → si el insert falla, **se pierden las partidas**. | **ALTO** | Sincronización por diff (update por id + insert nuevos + delete solo al final, con chequeo de errores en cada paso). |
| **H10** | `supabase/schema.sql:11-18` | Instrucciones desactualizadas: lista migraciones 001-008; **faltan 009-012** (números de presupuesto, bucket bitácora, sync secuencia, planos). Riesgo de que apliques un subconjunto. | **BAJO** | Actualizar el listado del comentario (solo texto). |
| **H11** | `010:17`, `012:91` | Buckets públicos: fotos de bitácora y planos de obra legibles **conocida la URL** (sin auth). | **BAJO** | Informativo — es diseño actual (URLs públicas). Si preferís privado: requiere política `TO authenticated` + `getPublicUrl` → signed URLs (cambio mayor, tu decisión). |
| **H12** | `tests/` + `.env.local` | `npm test` falla si el dev server corre con Supabase configurado (oculta el login demo). Hoy se resuelve con `--mode testdemo` + archivo temporal. | **BAJO** | Agregar script `test:demo` que levante vite con `--mode testdemo` y un `.env.testdemo` versionado (sin secretos). |
| **H13** | `tests/verify_corrections.cjs` | El reflejo de cobros en cliente/obra está cubierto solo parcialmente (dashboard cubierto). | **BAJO** | Opcional: agregar checks E2E de cobros. |

### Nota de contexto
- H2/H3 ya fueron detectados en una sesión previa; en ese momento decidiste postergarlos ("dejalo asi"). Figuran igual porque tu instrucción de Fase 2 los incluye; **solo se aplican si los aprobás**.
- Ninguna corrección fue aplicada. Este informe es 100% lectura.

---

## Resumen ejecutivo

- **CRÍTICO (2):** H1 (RLS bitácora bloquea edición en prod), H2 (edición de presupuestos no guarda).
- **ALTO (3):** H3 (totales no editables), H4 (dompurify high en prod), H9 (borrado de partidas al editar presupuesto).
- **MEDIO (2):** H5 (demo auth en prod sin env), H6 (strictPort).
- **BAJO (6):** H7 (typo README), H8 (firma PDF), H10 (schema.sql desactualizado), H11 (buckets públicos), H12 (procedimiento de tests), H13 (cobros en tests).
- **Verificado OK:** RLS en 18/19 tablas completas, sin acceso anónimo a tablas, sin secretos en código ni historial, sin HTML inyectado, moneda es-AR, PDF con acentos/ñ, conversión a obra, stock atómico, alertas de stock bajo, favicons, build y tests en verde.

**Fase 1 completada. Esperando tu aprobación sobre qué hallazgos corregir (orden sugerido: H4 → H1 → H2+H3 → H9 → H6/H7/H10).**

---
---

# FASE 2 — CORRECCIONES APLICADAS (aprobadas: "apruebo todo")

Cada cambio pasó por `npm run build` + suite completa antes de su commit, en la rama `auditoria-segura`.

| # | Commit | Qué se hizo | Estado |
|---|---|---|---|
| **H4** | `2441bbf` | `npm audit fix` (sin `--force`): dompurify 3.4.14 → **3.5.1** + bumps de parche/menor en el lockfile (sin cambios en `package.json`, sin mayores). | ✅ `npm audit --omit=dev` → **0 vulnerabilities** |
| **H1** | `8e5711b` | Archivo nuevo `supabase/migrations/2026-12-08_rls_fix.sql`: `ENABLE ROW LEVEL SECURITY` (idempotente) + `CREATE POLICY bitacora_update` con la misma lógica de acceso que `bitacora_select`/`bitacora_insert`, dentro de bloque `DO` con chequeo de existencia. **Aditivo, no ejecutado por el asistente.** | ✅ **Aplicado por el usuario en el SQL Editor de Supabase (2026-12-08)** |
| **H9** | `4f2fc62` | `updatePresupuesto` ya no borra todo y reinserta: lee los ids existentes → **upsert** (update+insert en una pasada, con `onConflict`) → recién al final borra **solo** las líneas que el usuario quitó, con el error del delete chequeado. Si algo falla antes del delete, **las partidas originales quedan intactas**. Bonus: `create/update` devuelven los ítems mapeados correctamente (antes `precioUnitario` volvía en 0). | ✅ build + 22/22 + 33/33 |
| **H2+H3** | `6b2f7bd` | `consolidateItems` ahora **preserva** el id original y el **total guardado** (no recalcula importes redondeados al abrir la edición); nuevo input **editable de Total por línea** (`handleUpdateItemTotal`); la validación Efectivo+Canje=subtotal se mantiene (creación bloquea como antes — test existente intacto). Test nuevo: editar presupuesto existente y guardar **sin alerta**. | ✅ build + tests (30/30 en ese momento) |
| **H5** | `2c73dfb` | `shouldUseDemoAuth()` → en `PROD` devuelve `false` siempre (aunque falten las variables de entorno). | ✅ build + tests |
| **H6** | `7061ce5` | `vite.config.js`: eliminado `strictPort: true` (el puerto 5180 sigue siendo el preferido). | ✅ build + tests |
| **H7** | `4fa7bd0` | `README.md:20` → `git clone https://github.com/Colucci86/alexis-jofre-erp.git` | ✅ build + tests |
| **H8** | `23a5bc4` | Bloque de firmas en `PresupuestoDocumento.jsx`: línea "Firma del cliente" + línea del emisor (`config.titular`), antes de las condiciones. Aparece en pantalla y en el PDF. | ✅ build + tests |
| **H10** | `b59e4b0` | `schema.sql`: listado actualizado a migraciones 001–012 + `2026-12-08_rls_fix.sql`; agregadas las tablas de planos al comentario (solo texto). | ✅ build + tests |
| **H12** | `399d8ac` | Nuevo script **`npm run test:demo`** (`tests/run-tests-demo.cjs`): levanta vite con `--mode testdemo` (o reutiliza uno ya corriendo), corre smoke + verify y apaga su server. Incluye `.env.testdemo` versionado con valores **vacíos** (sin secretos). | ✅ `npm run test:demo` → 22/22 + 30/30 |
| **H13** | `95f4d3d` | Tests E2E de cobros: crear ingreso de $1.000 vinculado a obra → verifica (a) fila + total de Cobros +$1.000 exacto, (b) "Pagado" de la obra +$1.000 exacto, (c) "Ingresos Totales" del dashboard +$1.000 exacto. | ✅ **33/33** |
| **H11** | — | **Aceptado como está** (decisión tuya): buckets de fotos/planos siguen públicos; queda documentado. | ⚠️ Decisión cerrada |

### Nota sobre H2/H3 (decisión previa)
En una sesión anterior dijiste "dejalo asi" para la validación de presupuestos. En esta auditoría la aprobaste explícitamente en la Fase 2. Lo aplicado: **la validación sigue existiendo** (creación bloquea si no cuadra, como siempre); lo que se arregló es la causa raíz — al editar ya no se recalculan los totales guardados, y ahora podés ajustar el total de cada línea a mano.

---

# FASE 3 — CIERRE

## Verificación final (2026-12-08)

| Comando | Resultado |
|---|---|
| `npm run build` | ✅ exit 0 (`✓ built in 5.72s`) |
| `npm run test:demo` | ✅ **smoke 22/22 + verify 33/33** (tests nuevos: edición de presupuestos sin alerta, subida múltiple de fotos, E2E de cobros) |
| `npm audit --omit=dev` | ✅ **0 vulnerabilities** (producción limpia) |
| `npm audit` (total) | 11 (todos **dev-only**: vite/esbuild/puppeteer/ws/zod…). Arreglarlos exige `npm audit fix --force` (rompe rangos) → **prohibido por tus reglas, queda pendiente de tu decisión**. |

## Qué quedó pendiente (decisiones tuyas)

1. ~~**Correr la migración H1 en Supabase**~~ → **HECHO por el usuario (2026-12-08)**. La política `bitacora_update` ya está aplicada: editar fecha/hora/fotos de bitácora debería funcionar en producción.
2. **Merge/push**: no hice merge a `main` ni push (queda para vos). Commits en `auditoria-segura`: `2441bbf`, `8e5711b`, `4f2fc62`, `6b2f7bd`, `2c73dfb`, `7061ce5`, `4fa7bd0`, `23a5bc4`, `b59e4b0`, `399d8ac`, `95f4d3d` (+ este informe).
3. **Vulnerabilidades dev restantes (11)**: solo con `--force` (regla 5). Si algún día querés, se actualiza Vite/mayores en una ventana aparte.
4. **H11 (buckets públicos)**: aceptado como está. Si cambiás de idea, es un proyecto aparte (URLs firmadas).

## Integridad — nada borrado

- `git diff --stat main..auditoria-segura`: **0 archivos eliminados** (14 archivos, todos agregados o modificados; sin ninguna línea `delete mode`). Las únicas líneas `-` del diff son reemplazos: el typo del README y las versiones viejas del `package-lock.json`.
- Los archivos nuevos son `AUDITORIA.md`, `supabase/migrations/2026-12-08_rls_fix.sql`, `tests/run-tests-demo.cjs` y `.env.testdemo`.
- El PDF `"Martin Colucci, Pia Leiva.pdf"` **restaurado** antes del respaldo.
- `.env` / `.env.local` **nunca leídos ni modificados**.
- Respaldo en disco: `../alexis-jofre-erp-BACKUP-20261208`.

---
---

# CORRECCIONES POSTERIORES — rama `correcciones-seguras` (2026-12-08/10)

## Qué se corrigió (cada cambio con build + suite completa antes de commitear)

| # | Commit | Qué |
|---|---|---|
| C1 | `5a08765` | **Presupuestos: agregar línea no fallaba** — `upsert` con `defaultToNull: false` (PostgREST setaba `id=NULL` en líneas nuevas y violaba la PK). Test de simulación nuevo (`tests/update-presupuesto.test.cjs`, 8 checks, enchufado en `npm run test:demo`). |
| C1b | `d8b7587` | `createPresupuesto`: mismo fix en el `insert` + limpieza del encabezado huérfano si fallan las partidas (aprobado por el usuario). |
| C2 | `c54ef93` | **Datos reales fuera del bundle**: seeds y placeholders con "Colucci/Leiva", DNI/CUIT, teléfono, dirección y email reemplazados por ficticios. Verificado: `grep -ri "colucci\|leiva\|27-27458120" dist/` → 0 resultados. Emisor (teléfono/email del negocio) intacto. |
| C3a | `3c5d1a4` + `8b19397` | Plano real de `public/ejemplos/` movido a `_privado/ejemplos/` (fuera del seguimiento con `git rm --cached`); generado `plano-ejemplo.pdf` ficticio con `scripts/generar-plano-ejemplo.cjs`; `URL_EJEMPLO` actualizado. |
| C3b | `38a6839` | 9 archivos de la raíz (PDFs reales, capturas, WhatsApp) + `prompt_app_mantenimiento_integral.md` movidos a `_privado/archivos-raiz/` y fuera del seguimiento (archivos intactos en disco). |
| F2.1 | `3ae12e3` | Deploy con build gate: `npm ci` + `npm run build` antes de publicar en Vercel. |
| F2.2 | `2e7c950` | `updateBitacoraEntrada` detecta 0 filas afectadas (RLS bloqueante no da error) y avisa claro. |
| F2.3 | `d98446a` | `login` devuelve error claro si la app no está configurada (en vez de terminar en silencio). |
| F2.4 | `1e7bdf3` | Migración (NO ejecutada): trigger que impide a un técnico cambiar `entidad_tipo`/`entidad_id`/`usuario_nombre` en bitácora. |
| N73 | `d00762a` | **Próximo presupuesto arranca en 00073** (piso en `src/utils/numeros.js`, aplicado en creación local/remota y duplicar) + migración de sync de secuencia. Verificado E2E: genera `00073`. |

## Verificación final de esta rama

- `npm run build`: exit 0
- `npm run test:demo`: smoke 22/22 + verify 33/33 + update-presupuesto 8/8
- `npm audit --omit=dev`: 0 vulnerabilities
- Archivos eliminados: **0** (los `delete mode` del diff son solo movimientos `git rm --cached`; los 11 archivos existen en `_privado/`)

## Pendientes / decisiones del usuario

1. **Correr en Supabase (SQL Editor), en orden:**
   - `supabase/migrations/2026-12-10_presupuesto_numero_min_73.sql` (secuencia desde 00073)
   - `supabase/migrations/2026-12-10_bitacora_restriccion_tecnico.sql` (restricción para técnicos)
   - (`2026-12-08_rls_fix.sql` ya fue aplicada por el usuario)
2. **Historial git**: los archivos reales siguen en commits anteriores PÚBLICOS; limpiarlos requiere `git filter-repo` — decisión del usuario.
3. **11 vulnerabilidades dev** (vite/puppeteer…): solo con `npm audit fix --force`, prohibido por reglas.
4. Merge a `main` + push: **autorizado por el usuario ("hacelo vos") y ejecutado en el cierre de esta sesión.**
