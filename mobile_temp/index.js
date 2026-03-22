/**
 * @format
 */

// Polyfill TextEncoder/TextDecoder for Hermes (not built-in)
if (typeof global.TextEncoder === 'undefined') {
  global.TextEncoder = class TextEncoder {
    encode(str) {
      const bytes = new Uint8Array(str.length);
      for (let i = 0; i < str.length; i++) {
        bytes[i] = str.charCodeAt(i) & 0xff;
      }
      return bytes;
    }
  };
}
if (typeof global.TextDecoder === 'undefined') {
  global.TextDecoder = class TextDecoder {
    decode(bytes) {
      let str = '';
      for (let i = 0; i < bytes.length; i++) {
        str += String.fromCharCode(bytes[i]);
      }
      return str;
    }
  };
}

// Polyfill atob/btoa for Hermes
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
if (typeof global.btoa === 'undefined') {
  global.btoa = function(str) {
    let out = '', i = 0;
    while (i < str.length) {
      const a = str.charCodeAt(i++), b = str.charCodeAt(i++), c = str.charCodeAt(i++);
      out += B64_CHARS[a >> 2]
           + B64_CHARS[((a & 3) << 4) | (b >> 4)]
           + (isNaN(b) ? '=' : B64_CHARS[((b & 15) << 2) | (c >> 6)])
           + (isNaN(c) ? '=' : B64_CHARS[c & 63]);
    }
    return out;
  };
}
if (typeof global.atob === 'undefined') {
  global.atob = function(str) {
    str = str.replace(/=+$/, '');
    let out = '', i = 0;
    while (i < str.length) {
      const a = B64_CHARS.indexOf(str[i++]), b = B64_CHARS.indexOf(str[i++]);
      const c = B64_CHARS.indexOf(str[i++]), d = B64_CHARS.indexOf(str[i++]);
      out += String.fromCharCode((a << 2) | (b >> 4));
      if (c !== -1) out += String.fromCharCode(((b & 15) << 4) | (c >> 2));
      if (d !== -1) out += String.fromCharCode(((c & 3) << 6) | d);
    }
    return out;
  };
}

// Polyfill crypto.getRandomValues for Hermes without native module
if (typeof global.crypto === 'undefined') {
  global.crypto = {};
}
if (typeof global.crypto.getRandomValues === 'undefined') {
  global.crypto.getRandomValues = function(buffer) {
    for (let i = 0; i < buffer.length; i++) {
      buffer[i] = Math.floor(Math.random() * 256);
    }
    return buffer;
  };
}

import {AppRegistry} from 'react-native';
import App from './App';
import {name as appName} from './app.json';

AppRegistry.registerComponent(appName, () => App);
