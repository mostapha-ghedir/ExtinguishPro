let app
try {
  const electron = require('electron')
  app = electron.app || { isPackaged: false }
} catch (e) {
  app = { isPackaged: false }
}

function getRuntimeMode() {
  if (app.isPackaged) {
    return 'production'
  }
  if (process.execPath.includes('app-')) {
    return 'production'
  }
  return 'development'
}

const runtimeMode = getRuntimeMode()
const isDev = runtimeMode === 'development'

const paths = {
  get databaseDir() {
    if (isDev) {
      return require('path').join(process.cwd(), 'database')
    }
    // In production, store database next to the executable in data/database
    const exeDir = require('path').join(process.execPath, '..')
    const dataDir = require('path').join(exeDir, 'data', 'database')
    try {
      require('fs').mkdirSync(dataDir, { recursive: true })
      return dataDir
    } catch (e) {
      // Fallback to userData if data dir not writable
      return require('path').join(app.getPath('userData'), 'database')
    }
  },
  get databasePath() {
    return require('path').join(this.databaseDir, 'app.db')
  },
  get uploadsDir() {
    if (isDev) {
      return require('path').join(process.cwd(), 'uploads')
    }
    const exeDir = require('path').join(process.execPath, '..')
    const dataDir = require('path').join(exeDir, 'data', 'uploads')
    try {
      require('fs').mkdirSync(dataDir, { recursive: true })
      return dataDir
    } catch (e) {
      return require('path').join(app.getPath('userData'), 'uploads')
    }
  },
  get backupsDir() {
    if (isDev) {
      return require('path').join(process.cwd(), 'backend', 'backups')
    }
    const exeDir = require('path').join(process.execPath, '..')
    const dataDir = require('path').join(exeDir, 'data', 'backups')
    try {
      require('fs').mkdirSync(dataDir, { recursive: true })
      return dataDir
    } catch (e) {
      return require('path').join(app.getPath('userData'), 'backups')
    }
  },
  get logsDir() {
    if (isDev) {
      return require('path').join(process.cwd(), 'backend', 'logs')
    }
    const exeDir = require('path').join(process.execPath, '..')
    const dataDir = require('path').join(exeDir, 'data', 'logs')
    try {
      require('fs').mkdirSync(dataDir, { recursive: true })
      return dataDir
    } catch (e) {
      return require('path').join(app.getPath('userData'), 'logs')
    }
  },
  get backendDir() {
    if (isDev) {
      return require('path').join(process.cwd(), 'backend')
    }
    // Backend is in resources/backend in the packaged app
    return require('path').join(process.resourcesPath, 'backend')
  },
  get apiBase() {
    return 'http://127.0.0.1:8000'
  },
  get backendPort() {
    return 8000
  }
}

const env = {
  isDev,
  runtimeMode,
  NODE_ENV: isDev ? 'development' : 'production'
}

module.exports = { paths, env, getRuntimeMode }
