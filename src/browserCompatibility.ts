// Older Fire OS WebViews need DOM APIs in addition to the legacy ES bundle.
import 'abortcontroller-polyfill/dist/polyfill-patch-fetch';
import ResizeObserverPolyfill from 'resize-observer-polyfill';
import { installAbortSignalFallbacks } from './abortSignalFallbacks';

if (typeof window.ResizeObserver === 'undefined') {
  window.ResizeObserver = ResizeObserverPolyfill;
}
installAbortSignalFallbacks();

function detectFlexGap() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;left:-9999px;display:flex;flex-direction:column;row-gap:1px;';
  for (let index = 0; index < 2; index++) {
    const child = document.createElement('div');
    child.style.height = '1px';
    probe.appendChild(child);
  }
  document.body.appendChild(probe);
  document.documentElement.classList.toggle('no-flex-gap', probe.offsetHeight !== 3);
  probe.remove();
}
if (document.body) detectFlexGap();
else document.addEventListener('DOMContentLoaded', detectFlexGap, { once: true });

// Chrome 60 exposes fullscreen under the WebKit names. Keep player code standard.
type WebKitElement = Element & { webkitRequestFullscreen?: () => void };
type WebKitDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => void;
};
const webkitDocument = document as WebKitDocument;
if (!Element.prototype.requestFullscreen && (Element.prototype as WebKitElement).webkitRequestFullscreen) {
  Element.prototype.requestFullscreen = function () {
    try {
      (this as WebKitElement).webkitRequestFullscreen!();
      return Promise.resolve();
    } catch (error) { return Promise.reject(error); }
  };
  document.exitFullscreen = () => {
    try { webkitDocument.webkitExitFullscreen?.(); return Promise.resolve(); }
    catch (error) { return Promise.reject(error); }
  };
  if (!('fullscreenElement' in document)) {
    Object.defineProperty(document, 'fullscreenElement', { get: () => webkitDocument.webkitFullscreenElement || null });
  }
  if (!('fullscreenEnabled' in document)) {
    Object.defineProperty(document, 'fullscreenEnabled', { get: () => Boolean(webkitDocument.webkitFullscreenEnabled) });
  }
  document.addEventListener('webkitfullscreenchange', () => document.dispatchEvent(new Event('fullscreenchange')));
  document.addEventListener('webkitfullscreenerror', () => document.dispatchEvent(new Event('fullscreenerror')));
}
