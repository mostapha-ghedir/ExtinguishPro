const { app, BrowserWindow } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { spawn } = require('child_process')
const { paths, env, getRuntimeMode } = require('./config/paths')

// ─── أحداث مثبّت Squirrel (تثبيت/تحديث/إزالة): لا نشغّل التطبيق والخادم أثناءها ───
try { if (require('electron-squirrel-startup')) app.quit() } catch {}

// ─── نسخة واحدة فقط من التطبيق ───
// فتح التطبيق مرتين كان يشغّل خادمين على نفس قاعدة البيانات والمنفذ → انتظار أقفال (database is locked) وتجمّد.
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0]
    if (w) { if (w.isMinimized()) w.restore(); w.focus() }
  })
}

// ─── السجلات في ملف بدل console ───
// في النسخة المبنية لا توجد نافذة console؛ نكتب في data/logs/electron.log (مع تدوير عند 2MB)
let logStream = null
function logFile() {
  if (logStream) return logStream
  try {
    const dir = paths.logsDir
    fs.mkdirSync(dir, { recursive: true })
    const f = path.join(dir, 'electron.log')
    try { if (fs.statSync(f).size > 2 * 1024 * 1024) fs.renameSync(f, f + '.old') } catch {}
    logStream = fs.createWriteStream(f, { flags: 'a' })
  } catch { logStream = { write() {} } }
  return logStream
}
function log(...a) {
  try {
    const line = `${new Date().toISOString()} ${a.map(x => (x instanceof Error ? x.stack : String(x))).join(' ')}`
    if (env.isDev) console.log(line)   // وضع التطوير: الطرفية
    else logFile().write(line + '\n') // النسخة المبنية: ملف electron.log
  } catch {}
}

let serverProcess = null
let isQuitting = false
let isBackendStopping = false
let backendState = 'idle'

let startupTimer = null
let healthCheckTimeouts = []
let exitCheckInterval = null

function clearAllTimers() {
  if (startupTimer) {
    clearTimeout(startupTimer)
    startupTimer = null
  }
  healthCheckTimeouts.forEach(t => clearTimeout(t))
  healthCheckTimeouts = []
  if (exitCheckInterval) {
    clearInterval(exitCheckInterval)
    exitCheckInterval = null
  }
}

const createWindow = () => {
  log('[Electron] Creating window...')
  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    show: false,
    backgroundColor: '#111214',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false, // التدقيق الإملائي يعمل مع كل حرف ولا فائدة منه هنا
    },
  })
  mainWindow.once('ready-to-show', () => { mainWindow.maximize(); mainWindow.show() })
  // إصلاح احتياطي لخلل Windows: الحقول لا تستقبل الكتابة بعد فقدان التركيز ثم عودته
  mainWindow.on('focus', () => { try { mainWindow.webContents.focus() } catch {} })
  // تشخيص: هل التسريع الرسومي يعمل؟ (بدونه يصبح الرسم على المعالج وتبطؤ الواجهة)
  try { log('[GPU]', JSON.stringify(app.getGPUFeatureStatus())) } catch {}
  app.on('child-process-gone', (_e, d) => log('[child-process-gone]', JSON.stringify(d)))
  mainWindow.webContents.on('render-process-gone', (_e, d) => log('[render-process-gone]', JSON.stringify(d)))
  mainWindow.webContents.on('unresponsive', () => log('[Renderer] UNRESPONSIVE'))
  mainWindow.webContents.on('responsive', () => log('[Renderer] responsive again'))
  // اختصار لفتح أدوات المطور في النسخة المبنية (للتشخيص): Ctrl+Shift+I
  mainWindow.webContents.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown' && input.control && input.shift && input.key.toLowerCase() === 'i') mainWindow.webContents.toggleDevTools()
  })

  log('[Electron] Loading index.html...')
  mainWindow.loadFile(path.join(__dirname, 'index.html'))
  if (env.isDev) {
    mainWindow.webContents.openDevTools()
  }
  
  mainWindow.on('closed', () => {
    log('[Electron] Window closed')
  })
  
  log('[Electron] Window created successfully')
}

const checkServer = () => {
  const http = require('http')
  return new Promise((resolve, reject) => {
    const startTime = Date.now()
    const timeout = 30000

    const tryConnect = () => {
      if (backendState !== 'starting') {
        reject(new Error('Backend startup cancelled'))
        return
      }

      if (Date.now() - startTime > timeout) {
        backendState = 'failed'
        reject(new Error('Server did not start within 30 seconds'))
        return
      }

      http.get(`${paths.apiBase}/ping-logs`, (res) => {
        if (backendState !== 'starting') {
          reject(new Error('Backend startup cancelled'))
          return
        }
        if (res.statusCode === 200) {
          backendState = 'running'
          resolve(true)
        } else {
          const timer = setTimeout(tryConnect, 500)
          healthCheckTimeouts.push(timer)
        }
      }).on('error', () => {
        if (backendState !== 'starting') {
          reject(new Error('Backend startup cancelled'))
          return
        }
        const timer = setTimeout(tryConnect, 500)
        healthCheckTimeouts.push(timer)
      })
    }

    startupTimer = setTimeout(() => {
      if (backendState === 'starting') {
        backendState = 'failed'
        reject(new Error('Server did not start within 30 seconds'))
      }
    }, timeout)

    tryConnect()
  })
}

const waitForBackendExit = (timeout = 10000) => {
  return new Promise((resolve) => {
    if (!serverProcess || serverProcess.killed) {
      resolve(true)
      return
    }

    const startTime = Date.now()
    exitCheckInterval = setInterval(() => {
      if (!serverProcess || serverProcess.killed || serverProcess.exitCode !== null) {
        clearInterval(exitCheckInterval)
        exitCheckInterval = null
        resolve(true)
        return
      }
      if (Date.now() - startTime > timeout) {
        clearInterval(exitCheckInterval)
        exitCheckInterval = null
        resolve(false)
      }
    }, 500)
  })
}

const stopBackend = async () => {
  if (!serverProcess || isBackendStopping || backendState === 'stopped') {
    return
  }

  isBackendStopping = true
  backendState = 'stopping'
  log('[Electron] Stopping backend...')
  clearAllTimers()

  const pid = serverProcess.pid

  try {
    const http = require('http')
    await new Promise((resolve) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port: paths.backendPort,
        path: '/shutdown',
        method: 'POST',
        timeout: 3000,
      }, () => resolve())
      req.on('error', () => resolve())
      req.on('timeout', () => {
        req.destroy()
        resolve()
      })
      req.end()
    })

    const exited = await waitForBackendExit(5000)
    if (!exited && serverProcess && !serverProcess.killed) {
      log('[Electron] Backend did not exit gracefully, forcing...')
      serverProcess.kill('SIGTERM')
      await waitForBackendExit(3000)
      if (serverProcess && !serverProcess.killed) {
        log('[Electron] Force killing backend...')
        killProcessTree(pid)
      }
    }
  } catch (e) {
    log('[Electron] Error during backend shutdown:', e.message)
    killProcessTree(pid)
  } finally {
    serverProcess = null
    isBackendStopping = false
    backendState = 'stopped'
    log('[Electron] Backend stopped')
  }
}

function killProcessTree(pid) {
  if (!pid) return
  try {
    const { execSync } = require('child_process')
    execSync(`taskkill /F /T /PID ${pid}`, { windowsHide: true, stdio: 'ignore' })
  } catch {}
}

const startServer = () => {
  if (backendState === 'starting' || backendState === 'running') {
    log('[Electron] Backend already running or starting')
    return
  }

  const mode = getRuntimeMode()
  let backendCommand
  let backendArgs = []
  let backendCwd = paths.backendDir

  log(`[Electron] Runtime mode: ${mode}`)

  if (mode === 'development') {
    backendCommand = 'py'
    backendArgs = ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(paths.backendPort)]
    log(`[Electron] Backend mode: Python/Uvicorn`)
  } else {
    let backendExe = null
    let backendDir = null

    // 1. Try to find backend directory with app/main.py (Python source) - PREFERRED
    // This ensures latest database.py changes (migrations, env var support) are used
    const possibleDirPaths = [
      path.join(process.resourcesPath, 'backend'),
      path.join(process.execPath, '..', 'backend'),
      path.join(process.execPath, '..', '..', 'backend'),
      path.join(__dirname, '..', 'backend'),
    ]
    for (const candidate of possibleDirPaths) {
      try {
        if (require('fs').existsSync(path.join(candidate, 'app', 'main.py'))) {
          backendDir = candidate
          break
        }
      } catch {}
    }

    // 2. Fallback: Try to find a pre-built fireforce-backend.exe (PyInstaller bundle)
    const possibleExePaths = [
      path.join(process.resourcesPath, 'backend', 'fireforce-backend.exe'),
      path.join(process.execPath, '..', 'backend', 'fireforce-backend.exe'),
      path.join(process.execPath, '..', '..', 'backend', 'fireforce-backend.exe'),
      path.join(__dirname, '..', 'backend', 'fireforce-backend.exe'),
    ]
    for (const candidate of possibleExePaths) {
      try { if (require('fs').existsSync(candidate)) { backendExe = candidate; break } } catch {}
    }

    if (backendDir) {
      // Check if Python is available on the system
      let pythonCmd = null
      for (const cmd of ['py', 'python', 'python3']) {
        try {
          require('child_process').execSync(`"${cmd}" --version`, { stdio: 'ignore', windowsHide: true })
          pythonCmd = cmd
          break
        } catch {}
      }

      if (!pythonCmd) {
        log('[Electron] Python not found on system for production backend')
        // If Python not found but exe exists, use exe as fallback
        if (backendExe) {
          log('[Electron] Falling back to fireforce-backend.exe')
          backendCommand = backendExe
          backendArgs = ['--host', '127.0.0.1', '--port', String(paths.backendPort)]
          backendCwd = path.dirname(backendExe)
          log(`[Electron] Backend mode: fireforce-backend.exe (fallback)`)
          log(`[Electron] Backend path: ${backendExe}`)
        } else {
          const { dialog } = require('electron')
          dialog.showErrorBox(
            'FireForce - المكون الداخلي غير متاح',
            `لا يمكن تشغيل المكون الداخلي (FastAPI) لأن Python غير مثبت على هذا الجهاز.\n\nيرجى تثبيت Python من https://python.org ثم إعادة تشغيل التطبيق.`
          )
          app.quit()
          return
        }
      } else {
        backendCommand = pythonCmd
        backendArgs = ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(paths.backendPort), '--no-access-log', '--log-level', 'warning']
        backendCwd = backendDir
        log(`[Electron] Production mode: using Python backend from ${backendCwd}`)
        log(`[Electron] Python command: ${pythonCmd}`)
      }
    } else if (backendExe) {
      backendCommand = backendExe
      backendArgs = ['--host', '127.0.0.1', '--port', String(paths.backendPort)]
      backendCwd = path.dirname(backendExe)
      log(`[Electron] Backend mode: fireforce-backend.exe`)
      log(`[Electron] Backend path: ${backendExe}`)
    } else {
      log('[Electron] Production backend not found in:')
      for (const candidate of possibleDirPaths) {
        log(`[Electron]   - ${candidate}`)
      }
      for (const candidate of possibleExePaths) {
        log(`[Electron]   - ${candidate}`)
      }
      const { dialog } = require('electron')
      dialog.showErrorBox(
        'FireForce - خطأ في التشغيل',
        `لم يتم العثور على المكون الداخلي للتطبيق.\n\nيرجى إعادة تثبيت التطبيق أو الاتصال بالدعم الفني.`
      )
      app.quit()
      return
    }
  }

  const envVars = {
    ...process.env,
    DATABASE_DIR: paths.databaseDir,
    UPLOADS_DIR: paths.uploadsDir,
    BACKUPS_DIR: paths.backupsDir,
    LOGS_DIR: paths.logsDir,
    NODE_ENV: env.NODE_ENV,
    ELECTRON_APP_PATH: path.join(__dirname, '..'),
    PORTABLE: require('fs').existsSync(path.join(process.execPath, '..', 'data')) ? '1' : '0',
  }

  backendState = 'starting'
  clearAllTimers()

  log(`[Electron] Starting backend: ${backendCommand} ${backendArgs.join(' ')}`)
  serverProcess = spawn(backendCommand, backendArgs, {
    cwd: backendCwd,
    windowsHide: true,
    env: { ...envVars, PYTHONUNBUFFERED: '1', PYTHONDONTWRITEBYTECODE: '0' },
  })

  serverProcess.on('error', (err) => {
    log('[Electron] Backend process error:', err)
    if (backendState === 'starting') {
      backendState = 'failed'
    }
  })

  serverProcess.on('exit', (code, signal) => {
    log(`[Electron] Backend process exited with code ${code} and signal ${signal}`)
    clearAllTimers()
    serverProcess = null
    if (backendState === 'starting') {
      backendState = 'failed'
    } else if (backendState === 'running') {
      backendState = 'stopped'
    }
  })

  // مخرجات الخادم → ملف السجل (في وضع التطوير → الطرفية)
  const onOut = (data) => log(`[Backend] ${data.toString().trimEnd()}`)
  serverProcess.stderr.on('data', onOut)
  serverProcess.stdout.on('data', onOut)
}

app.whenReady().then(async () => {
  if (!gotLock) return
  startServer()
  try {
    await checkServer()
  } catch (e) {
    log('[Electron] Backend failed to start:', e.message)
    if (!env.isDev) {
      const { dialog } = require('electron')
      dialog.showErrorBox(
        'FireForce - خطأ في التشغيل',
        'لم يتمكن FireForce من تشغيل المكون الداخلي.\n\nيرجى التأكد من عدم وجود برنامج آخر يستخدم المنفذ 8000، ثم إعادة تشغيل التطبيق.'
      )
      app.quit()
      return
    }
  }
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('before-quit', async (e) => {
  if (isQuitting) {
    return
  }
  isQuitting = true

  log('[Electron] Quit requested')
  clearAllTimers()

  if (serverProcess && !isBackendStopping) {
    e.preventDefault()
    log('[Electron] Preventing quit to stop backend gracefully')

    try {
      await stopBackend()
    } catch (err) {
      log('[Electron] Shutdown error:', err)
    }
  }

  // Keep isQuitting = true so the second before-quit (triggered by app.quit()) returns early.
  // This prevents infinite recursion → stack overflow.
  app.quit()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    if (serverProcess && !isBackendStopping) {
      stopBackend().finally(() => {
        app.quit()
      })
    } else {
      app.quit()
    }
  }
})

// Force-quit safety: ensure backend process is killed even if graceful stop fails
app.on('quit', () => {
  clearAllTimers()
  if (serverProcess && !serverProcess.killed) {
    try { serverProcess.kill('SIGKILL') } catch {}
    serverProcess = null
  }
  backendState = 'stopped'
  isQuitting = false
  isBackendStopping = false
})

const gotTheLock = app.requestSingleInstanceLock()

if (!gotTheLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const windows = BrowserWindow.getAllWindows()
    if (windows.length > 0) {
      if (windows[0].isMinimized()) windows[0].restore()
      windows[0].focus()
    }
  })
}
