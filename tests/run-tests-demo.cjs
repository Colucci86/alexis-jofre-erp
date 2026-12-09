/**
 * Levanta el dev server en modo demo (sin Supabase) y corre la suite de tests.
 *
 * Uso: npm run test:demo
 *
 * Motivo: si el server corre con variables Supabase reales (.env.local), la
 * app oculta el login demo y los tests fallan en el primer check. Este script
 * usa --mode testdemo con .env.testdemo (valores vacíos, sin secretos).
 *
 * Si ya hay un server en el puerto 5180 en modo testdemo, lo reutiliza;
 * si hay uno en otro modo, pide que lo detengas.
 */
const { spawn } = require('child_process');
const path = require('path');
const net = require('net');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.BASE_URL?.match(/:(\d+)/)?.[1] || 5180);

function checkPort(port) {
  return new Promise((resolve) => {
    // 'localhost' (no 127.0.0.1): vite puede escuchar solo en IPv6 (::1)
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

async function isTestdemoServer() {
  try {
    const res = await fetch(`http://localhost:${PORT}/src/lib/config.js`);
    const text = await res.text();
    return text.includes('"VITE_SUPABASE_URL": ""');
  } catch {
    return false;
  }
}

function run(cmd, args) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: ROOT, stdio: 'inherit' });
    child.on('close', (code) => resolve(code ?? 1));
  });
}

async function main() {
  let server = null;
  try {
    if (await checkPort(PORT)) {
      if (!(await isTestdemoServer())) {
        console.error(`ERROR: hay un server en el puerto ${PORT} que NO está en modo testdemo.`);
        console.error('Detenelo (o usá BASE_URL contra otro puerto) y volvé a correr npm run test:demo.');
        process.exit(1);
      }
      console.log(`Reutilizando server testdemo en puerto ${PORT}.`);
    } else {
      console.log('Levantando dev server en modo testdemo...');
      server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--mode', 'testdemo'], {
        cwd: ROOT,
        stdio: 'ignore',
      });
      server.on('error', (err) => {
        console.error('No se pudo iniciar vite:', err.message);
        process.exit(1);
      });
      await waitPort(PORT);
      if (!(await isTestdemoServer())) {
        console.error('ERROR: el server no quedó en modo testdemo.');
        process.exit(1);
      }
    }

    let code = await run(process.execPath, ['tests/smoke.cjs']);
    if (code !== 0) process.exit(code);
    code = await run(process.execPath, ['tests/verify_corrections.cjs']);
    if (code !== 0) process.exit(code);
    code = await run(process.execPath, ['tests/update-presupuesto.test.cjs']);
    process.exit(code);
  } finally {
    if (server && !server.killed) server.kill();
  }
}

main().catch((err) => {
  console.error('FATAL:', err.message);
  process.exit(2);
});
