import fs from 'node:fs'
import https from 'node:https'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { startDesktop } from './dev-native.mjs'

const read = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8').trim()
const options = {
  hostname: read('address'), port: 17443, method: 'POST', ca: read('server.crt'),
  headers: { authorization: 'Bearer ' + read('token'), 'content-type': 'application/json' },
}
const root = join(process.env.LOCALAPPDATA, 'dory-dev-mirror')
const manifest = '.dory-mirror.json'
if (!fs.existsSync(root)) {
  fs.mkdirSync(root)
  fs.writeFileSync(join(root, manifest), '{}')
}
process.chdir(root)
const known = JSON.parse(fs.readFileSync(manifest, 'utf8'))
for (const name of Object.keys(known)) {
  if (!fs.existsSync(name)) delete known[name]
}

function sync() {
  return new Promise((resolve, reject) => {
    const req = https.request(options, res => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', data => { body += data })
      res.on('error', reject)
      res.on('end', () => {
        try {
          if (res.statusCode !== 200) throw new Error('HTTP ' + res.statusCode)
          resolve(JSON.parse(body))
        } catch (error) { reject(error) }
      })
    })
    req.setTimeout(15000, () => req.destroy(new Error('Timeout')))
    req.on('error', reject)
    req.end(JSON.stringify(known))
  })
}

let refresh, lastError
while (true) {
  try {
    const { updates, removed } = await sync()
    const changed = [...removed, ...updates.map(([path]) => path)]
    for (const path of changed) {
      if (!/^(cmd\/|internal\/|desktop\/|web\/|go\.(mod|sum)$)/.test(path)
          || path.includes('\\') || path.includes(':') || path.split('/').includes('..'))
        throw new Error('Invalid path: ' + path)
    }
    for (const path of removed) {
      fs.rmSync(path, { force: true })
      delete known[path]
    }
    for (const [path, hash, data] of updates) {
      fs.mkdirSync(path.slice(0, path.lastIndexOf('/') + 1) || '.', { recursive: true })
      fs.writeFileSync(path, Buffer.from(data, 'base64'))
      known[path] = hash
    }
    if (changed.length) fs.writeFileSync(manifest, JSON.stringify(known))
    if (!refresh) refresh = startDesktop()
    else if (changed.length) refresh(changed)
    lastError = null
  } catch (error) {
    if (lastError !== error.message) console.error(error.message)
    lastError = error.message
  }
  await delay(1000)
}
