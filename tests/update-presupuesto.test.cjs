/**
 * Corrección 1 — test de simulación del cliente Supabase.
 *
 * Levanta un vite efímero (puerto 5199) con VITE_SUPABASE_URL dummy vía
 * process.env (tiene prioridad absoluta sobre los archivos .env, verificado
 * en vite/dist/node loadEnv), parchea supabase.from con un builder thenable
 * que graba operaciones y payloads, y llama a updatePresupuesto:
 *
 *   Escenario A: 2 líneas existentes + 1 nueva  → ninguna fila con id: null,
 *                upsert con defaultToNull:false, sin delete.
 *   Escenario B: se quita una línea existente   → delete SOLO al final del
 *                upsert y solo con el id borrado.
 *
 * Uso: node tests/update-presupuesto.test.cjs   (también corre en npm run test:demo)
 */
const { spawn } = require('child_process');
const path = require('path');
const net = require('net');
const puppeteer = require('puppeteer-core');

const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 5199;
const ROOT = path.resolve(__dirname, '..');

const PRES_ID = '11111111-1111-4111-8111-111111111111';
const EX_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const EX_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function log(ok, msg) {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`);
}

function checkPort(port) {
  return new Promise((resolve) => {
    const sock = net.connect({ port, host: 'localhost' });
    sock.once('connect', () => { sock.destroy(); resolve(true); });
    sock.once('error', () => resolve(false));
    sock.setTimeout(1000, () => { sock.destroy(); resolve(false); });
  });
}

function waitPort(port, timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      if (await checkPort(port)) return resolve();
      if (Date.now() - start > timeoutMs) return reject(new Error(`El puerto ${port} no respondió en ${timeoutMs} ms`));
      setTimeout(tick, 500);
    };
    tick();
  });
}

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGKILL');
  }
}

(async () => {
  let server = null;
  let browser = null;
  try {
    // Vite efímero: process.env gana sobre .env.testdemo/.env.local (loadEnv de Vite)
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--mode', 'testdemo', '--port', String(PORT), '--strictPort'], {
      cwd: ROOT,
      stdio: 'ignore',
      env: {
        ...process.env,
        VITE_SUPABASE_URL: 'https://mock.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'mock-anon-key-for-tests',
      },
    });
    await waitPort(PORT);

    browser = await puppeteer.launch({
      executablePath: EDGE,
      headless: 'new',
      args: ['--no-sandbox'],
      defaultViewport: { width: 1280, height: 800 },
    });
    const page = await browser.newPage();
    await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(800);

    const raw = await page.evaluate(async ({ presId, ex1, ex2 }) => {
      const lib = await import('/src/lib/supabase.js');
      if (!lib.supabase) return { error: 'supabase client no está configurado (env dummy no aplicada)' };
      const sim = { calls: [] };
      lib.supabase.from = (table) => {
        const rec = { table, op: null, payload: null, opts: null, inFilter: null };
        const b = {
          update(p) { rec.op = 'update'; rec.payload = p; return b; },
          insert(p) { rec.op = 'insert'; rec.payload = p; return b; },
          upsert(p, o) { rec.op = 'upsert'; rec.payload = p; rec.opts = o || null; return b; },
          delete() { rec.op = 'delete'; return b; },
          select() { if (!rec.op) rec.op = 'select'; return b; },
          eq() { return b; },
          in(col, vals) { rec.inFilter = { col, vals }; return b; },
          single() { return b; },
          then(resolve) {
            sim.calls.push(rec);
            if (table === 'presupuestos' && rec.op === 'update') return resolve({ data: { id: presId }, error: null });
            if (table === 'presupuesto_items' && rec.op === 'select') return resolve({ data: [{ id: ex1 }, { id: ex2 }], error: null });
            return resolve({ data: null, error: null });
          },
        };
        return b;
      };

      const svc = await import('/src/services/presupuestosService.js');
      const header = {
        numero: '00016', clienteId: 'c1', clienteNombre: 'Cliente Ejemplo', tipoTrabajo: 'Electricidad',
        fecha: '2026-04-20', validez: '15 días hábiles', estado: 'Aceptado',
        subtotal: 3000, desgloseEfectivo: 3000, desgloseCanje: 0,
        observaciones: '', obraCreada: false, obraId: '',
      };
      const item = (id, desc, cant, precio) => ({ id, descripcion: desc, cantidad: cant, precioUnitario: precio, total: cant * precio });

      // Escenario A: 2 existentes + 1 nueva (sin quitar nada)
      await svc.updatePresupuesto(presId, {
        ...header,
        items: [item(ex1, 'Existente 1', 1, 1000), item(ex2, 'Existente 2', 1, 1000), item('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Nueva línea', 1, 1000)],
      });
      const callsA = sim.calls.splice(0);

      // Escenario B: se quita EX_2 y se agrega una nueva
      await svc.updatePresupuesto(presId, {
        ...header,
        items: [item(ex1, 'Existente 1', 1, 1000), item('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Nueva línea 2', 1, 1000)],
      });
      const callsB = sim.calls.splice(0);

      return { error: null, callsA, callsB };
    }, { presId: PRES_ID, ex1: EX_1, ex2: EX_2 });

    if (raw.error) {
      log(false, `Simulación inicial: ${raw.error}`);
    } else {
      // ── Escenario A ──
      const seqA = raw.callsA.map(c => `${c.table}:${c.op}`);
      const seqAOk = JSON.stringify(seqA) === JSON.stringify(['presupuestos:update', 'presupuesto_items:select', 'presupuesto_items:upsert']);
      log(seqAOk, `A: orden update → select → upsert (obtenido: ${seqA.join(' | ')})`);

      const upsertA = raw.callsA.find(c => c.op === 'upsert');
      const rowsA = (upsertA && upsertA.payload) || [];
      const nullIds = rowsA.filter(r => r.id === null);
      log(rowsA.length === 3 && nullIds.length === 0,
        `A: 3 filas en upsert y ninguna con id: null (filas=${rowsA.length}, idNull=${nullIds.length})`);

      const optsOk = upsertA && upsertA.opts && upsertA.opts.onConflict === 'id' && upsertA.opts.defaultToNull === false;
      log(!!optsOk, `A: upsert con { onConflict: 'id', defaultToNull: false } (opts=${JSON.stringify(upsertA && upsertA.opts)})`);

      const nuevaA = rowsA.find(r => r.descripcion === 'Nueva línea');
      log(!!nuevaA && nuevaA.id !== null && !('id' in nuevaA && nuevaA.id === null),
        `A: la línea nueva va sin id (undefined) para que aplique el DEFAULT de la BD (id=${JSON.stringify(nuevaA && nuevaA.id)})`);

      const sinDeleteA = !raw.callsA.some(c => c.op === 'delete');
      log(sinDeleteA, 'A: sin delete (no se quitó ninguna línea)');

      // ── Escenario B ──
      const seqB = raw.callsB.map(c => `${c.table}:${c.op}`);
      const seqBOk = JSON.stringify(seqB) === JSON.stringify(['presupuestos:update', 'presupuesto_items:select', 'presupuesto_items:upsert', 'presupuesto_items:delete']);
      log(seqBOk, `B: orden update → select → upsert → delete al final (obtenido: ${seqB.join(' | ')})`);

      const upsertB = raw.callsB.find(c => c.op === 'upsert');
      const rowsB = (upsertB && upsertB.payload) || [];
      const nullIdsB = rowsB.filter(r => r.id === null);
      log(nullIdsB.length === 0, `B: ninguna fila del upsert con id: null (idNull=${nullIdsB.length})`);

      const delB = raw.callsB.find(c => c.op === 'delete');
      const delIds = delB && delB.inFilter ? delB.inFilter.vals : null;
      log(!!delIds && delIds.length === 1 && delIds[0] === EX_2,
        `B: delete solo con el id borrado (${JSON.stringify(delIds)})`);
    }

    const fails = results.filter(ok => !ok).length;
    console.log(`\nUPDATE-PRESUPUESTO TEST: ${results.length - fails}/${results.length} checks passed`);
    await browser.close();
    killTree(server);
    process.exit(fails > 0 ? 1 : 0);
  } catch (err) {
    console.error('FATAL:', err.message);
    if (browser) { try { await browser.close(); } catch { /* ignorar */ } }
    killTree(server);
    process.exit(2);
  }
})();
