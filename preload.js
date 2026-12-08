'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * Minimale Bruecke zwischen Renderer und Hauptprozess.
 * Der Renderer bekommt nur die Daten, die er wirklich braucht.
 */
contextBridge.exposeInMainWorld('schnee', {
  getSettings: () => ipcRenderer.invoke('settings:get'),

  onSettings: (callback) => {
    ipcRenderer.on('settings:changed', (_event, settings) => callback(settings));
  },

  onWindows: (callback) => {
    ipcRenderer.on('windows:rects', (_event, payload) => callback(payload));
  },

  ready: () => ipcRenderer.send('renderer:ready'),
});
