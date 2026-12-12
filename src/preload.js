// preload بسيط: في Electron الحديث يعمل الـpreload داخل sandbox ولا يمكنه require ملفات محلية
// (النسخة السابقة كانت تفشل بصمت عند كل تشغيل). الواجهة لا تحتاج أكثر من هذا حالياً.
const { contextBridge } = require('electron')
contextBridge.exposeInMainWorld('electronAPI', { platform: process.platform })
