const { FusesPlugin } = require('@electron-forge/plugin-fuses');
const { FuseV1Options, FuseVersion } = require('@electron/fuses');
const path = require('node:path');

module.exports = {
  packagerConfig: {
    asar: true,
    extraResource: [
      path.resolve(__dirname, 'backend')
    ],
    portable: false,
    // ملاحظة: كانت قائمة الاستثناء تحت مفتاح خاطئ (packageConfig) فلم تُطبَّق أبداً،
    // فكان ملف asar يحتوي نسخة ثانية من backend (مع exe بحجم 21MB) وقاعدة بيانات التطوير والنسخ الاحتياطية.
    ignore: [
      /^\/backend($|\/)/,      // الخادم يُنسخ مرة واحدة عبر extraResource
      /^\/database($|\/)/,
      /^\/backups($|\/)/,
      /^\/uploads($|\/)/,
      /^\/scripts($|\/)/,
      /^\/out($|\/)/,
      /^\/\.git/,
      /^\/\.kilo/,
      /^\/\.env/,
      /^\/AGENTS\.md$/,
      /^\/build-backend\.bat$/,
      /^\/run_backend\.py$/,
    ],
  },
  hooks: {
    // تنظيف نسخة الخادم داخل resources من الملفات غير اللازمة (نسخ احتياطية، سجلات، اختبارات، كاش بايثون)
    postPackage: async (_config, { outputPaths }) => {
      const fs = require('node:fs')
      for (const out of outputPaths) {
        const be = path.join(out, 'resources', 'backend')
        for (const rel of ['backups', 'logs', 'uploads', 'database', 'build', 'dist']) {
          fs.rmSync(path.join(be, rel), { recursive: true, force: true })
        }
        const walk = (dir) => {
          if (!fs.existsSync(dir)) return
          for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const fp = path.join(dir, e.name)
            if (e.isDirectory()) { if (e.name === '__pycache__') fs.rmSync(fp, { recursive: true, force: true }); else walk(fp) }
            else if (/^(seed_|test_|check_).*\.py$/.test(e.name)) fs.rmSync(fp, { force: true })
          }
        }
        walk(be)
      }
    },
  },
  rebuildConfig: {},
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: {
        name: 'FireForce',
        authors: 'FireForce',
        description: 'Fire Extinguisher Management System',
        version: '1.0.0',
        setupIcon: './build/icon.ico',
      },
    },
    {
      name: '@electron-forge/maker-zip',
      platforms: ['win32', 'darwin'],
    },
    {
      name: '@electron-forge/maker-deb',
      config: {},
    },
    {
      name: '@electron-forge/maker-rpm',
      config: {},
    },
  ],
  plugins: [
    {
      name: '@electron-forge/plugin-auto-unpack-natives',
      config: {},
    },
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};
