// Staging local (#19): a versão compilada da API e das apps, no Mac, com um endereço https público
// para cada app (túnel rápido do Cloudflare). Serve para testar o PIN em tablets e mostrar o progresso
// enquanto não há staging na nuvem. Só dados fictícios (ADR-006): é um ambiente como o local.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import console from 'node:console';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, URL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);

if (!existsSync('.env')) {
  console.error('Falta o ficheiro .env na raiz. Copie o exemplo: cp .env.example .env');
  process.exit(1);
}
process.loadEnvFile('.env');

const tunnels = ['tunel-gestao', 'tunel-registo'];

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.status !== 0) {
    console.error(`Falhou: ${command} ${args.join(' ')}`);
    process.exit(result.status ?? 1);
  }
}

run('docker', ['compose', 'up', '-d', '--wait']);
run('pnpm', ['build']);
// Migrações com o papel dono (MIGRATION_DATABASE_URL), como faz o pnpm dev (#36).
run('pnpm', ['--filter', '@scp/api', 'db:migrate']);

// API compilada e as duas apps em vite preview (o proxy do preview manda o /api para a API).
// O preview escuta em 127.0.0.1 e não em todas as interfaces: o túnel (Docker) chega-lhe pelo
// host.docker.internal, e o resto da rede local não. Por omissão o Vite só escutaria no ::1,
// que o Docker não alcança.
const preview = (app) =>
  spawn('pnpm', ['--filter', app, 'preview', '--host', '127.0.0.1'], { stdio: 'inherit' });
const children = [
  spawn('node', ['apps/api/dist/main.js'], { stdio: 'inherit' }),
  preview('@scp/gestao'),
  preview('@scp/registo'),
];

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  // Os túneis param sempre: o endereço público não fica aberto sem a app atrás.
  spawnSync('docker', ['compose', '--profile', 'staging-local', 'rm', '-sf', ...tunnels], {
    stdio: 'ignore',
  });
  process.exit(code);
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop(0));
for (const child of children) child.on('exit', (code) => stop(code ?? 1));

run('docker', [
  'compose',
  '--profile',
  'staging-local',
  'up',
  '-d',
  '--force-recreate',
  ...tunnels,
]);

// Cada túnel rápido tem um endereço novo; lê-se dos logs do cloudflared.
async function tunnelUrl(service) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const logs = spawnSync('docker', ['compose', 'logs', '--no-log-prefix', service], {
      encoding: 'utf8',
    });
    const match = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(`${logs.stdout}${logs.stderr}`);
    if (match) return match[0];
    await sleep(1000);
  }
  return `(sem endereço: ver "docker compose logs ${service}")`;
}

const [gestao, registo] = await Promise.all(tunnels.map(tunnelUrl));
console.log(`
Staging local pronto (só dados fictícios). Os endereços mudam a cada arranque.
  Gestão:          ${gestao}
  Registo Diário:  ${registo}
  Estado da API:   ${gestao}/api/saude
Ctrl+C para parar a API, as apps e os túneis.
`);
