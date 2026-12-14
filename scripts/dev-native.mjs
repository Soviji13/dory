import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const windows = process.platform === 'win32'
const listen = windows ? '127.0.0.1:8081' : '127.0.0.1:18081'
const api = 'http://' + listen
const port = windows ? '5173' : '15173'
const web = 'http://localhost:' + port
const env = {
  ...process.env,
  DORY_DATA_DIR: join(homedir(), '.dory', 'dev-dual'),
  DORY_LISTEN: listen, DORY_MESH_PORT: '0',
  DORY_DEV_API: api, DORY_DESKTOP_URL: web,
}
const children = new Set()

function stop() {
  for (const child of children) {
    if (!child.pid || child.exitCode !== null) continue
    if (windows) spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'])
    else {
      try { process.kill(-child.pid, 'SIGTERM') } catch {}
    }
  }
  children.clear()
}

function run(cmd, args, cwd = '.') {
  const child = spawn(cmd, args, { cwd, env, stdio: 'inherit', detached: !windows })
  children.add(child)
  child.on('exit', code => {
    if (children.delete(child) && code) console.error(cmd, 'exit', code)
  })
  return child
}

function npm(cwd, args) {
  const result = spawnSync('npm', args, { cwd, env, stdio: 'inherit', shell: windows })
  if (result.status !== 0) throw new Error('npm ' + args.join(' ') + ' failed in ' + cwd)
}

export function startDesktop() {
  process.on('exit', stop)
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit())
  let generation = 0
  async function restart(changes) {
    const current = ++generation
    stop()
    await delay(500)
    if (generation !== current) return
    for (const dir of ['web', 'desktop']) {
      if (!existsSync(dir + '/node_modules') || changes.includes(dir + '/package-lock.json'))
        npm(dir, ['ci', '--include=dev'])
    }
    if (!existsSync('web/dist/index.html')) npm('web', ['run', 'build'])
    const core = run('go', ['run', '-tags', 'dorydev', './cmd/dory', 'serve'])
    const vite = run(process.execPath, ['node_modules/vite/bin/vite.js', '--strictPort', '--port', port], 'web')
    for (let i = 0; i < 300 && generation === current; i++) {
      if (!children.has(core) || !children.has(vite)) throw new Error('Go or Vite stopped')
      try {
        const ready = await Promise.all([api + '/api/health', web].map(async url => {
          const response = await fetch(url, { signal: AbortSignal.timeout(1500) })
          await response.body?.cancel()
          return response.ok
        }))
        if (ready.every(Boolean) && generation === current) {
          run(process.execPath, ['node_modules/electron/cli.js', '.'], 'desktop')
          return
        }
      } catch {}
      await delay(500)
    }
    if (generation === current) throw new Error('Desktop startup timeout')
  }
  function refresh(changes) {
    if (changes.some(path => !path.startsWith('web/') || /\.go$|package(-lock)?\.json$/.test(path)))
      restart(changes).catch(error => console.error(error.message))
  }
  refresh(['initial'])
  return refresh
}
