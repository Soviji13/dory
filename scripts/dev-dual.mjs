// Run from Linux. Only expose the selected source tree to the paired guest.
import fs from 'node:fs'
import https from 'node:https'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { startDesktop } from './dev-native.mjs'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const read = name => fs.readFileSync(process.env.HOME + '/.local/share/dory-dev/' + name)
const token = read('guest/token').toString().trim()
const address = read('guest/address').toString().trim()
const files = new Map()
let revision = 0

function scan() {
  const paths = execFileSync('git', ['ls-files', '-z', '--cached', '--others',
    '--exclude-standard', '--', 'cmd', 'internal', 'go.mod', 'go.sum', 'desktop', 'web'])
    .toString().split('\0').filter(Boolean)
  const present = new Set()
  const changed = []
  for (const path of paths) {
    if (/(^|\/)(node_modules|dist|bin|\.env[^/]*)(\/|$)|\.(env|pem|key|tsbuildinfo)$/.test(path)) continue
    const stat = fs.lstatSync(path, { throwIfNoEntry: false })
    if (!stat?.isFile() || fs.realpathSync(path) !== process.cwd() + '/' + path) continue
    present.add(path)
    const stamp = [stat.mtimeMs, stat.size, stat.ino].join(':')
    if (files.get(path)?.stamp === stamp) continue
    const data = fs.readFileSync(path)
    const hash = createHash('sha256').update(data).digest('hex')
    if (hash !== files.get(path)?.hash) changed.push(path)
    files.set(path, { stamp, data, hash })
  }
  for (const path of files.keys()) {
    if (!present.has(path)) {
      changed.push(path)
      files.delete(path)
    }
  }
  if (changed.length) revision++
  return changed
}

const server = https.createServer({ key: read('server.key'), cert: read('guest/server.crt') },
  (req, res) => {
    if (req.headers.authorization !== 'Bearer ' + token || req.url !== '/') {
      res.writeHead(403).end()
      return
    }
    let body = ''
    req.setEncoding('utf8')
    req.on('data', chunk => {
      body += chunk
      if (body.length > 2000000) req.destroy()
    })
    req.on('end', () => {
      try {
        const known = JSON.parse(body)
        const updates = []
        for (const [path, { hash, data }] of files) {
          if (known[path] !== hash) updates.push([path, hash, data.toString('base64')])
        }
        const removed = Object.keys(known).filter(path => !files.has(path))
        res.end(JSON.stringify({ revision, updates, removed }))
      } catch {
        res.writeHead(400).end()
      }
    })
  })

scan()
server.listen(17443, address, () => {
  const refresh = startDesktop()
  setInterval(() => {
    try {
      const changes = scan()
      if (changes.length) refresh(changes)
    } catch (error) {
      console.error(error.message)
    }
  }, 1000)
})
