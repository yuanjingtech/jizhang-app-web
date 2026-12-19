/**
 * 活动长海报 · 导出下载
 *
 * 唯一碰 DOM 的模块之一（另一个是 app.js）。主路径 toDataURL，
 * 大图降级 toBlob（内存更友好）。
 *
 *   filenameNow() -> '活动长海报-20261219-1340.png'
 *   downloadPoster(canvas, filename) -> Promise<boolean>
 */
'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Poster = root.Poster || {};
    root.Poster.export = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function filenameNow(now) {
    var d = now || new Date();
    var y = d.getFullYear();
    var m = pad(d.getMonth() + 1);
    var day = pad(d.getDate());
    var hh = pad(d.getHours());
    var mm = pad(d.getMinutes());
    return '活动长海报-' + y + m + day + '-' + hh + mm + '.png';
  }

  function triggerDownload(href, filename) {
    var a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { document.body.removeChild(a); }, 0);
  }

  function downloadPoster(canvas, filename) {
    return new Promise(function (resolve) {
      if (!canvas || typeof canvas.toDataURL !== 'function') { resolve(false); return; }
      var name = filename || filenameNow();
      try {
        var url = canvas.toDataURL('image/png');
        if (url && url.indexOf('data:image/png') === 0) {
          triggerDownload(url, name);
          resolve(true);
          return;
        }
      } catch (e) {
        // 内存不足等：走 toBlob
      }
      if (typeof canvas.toBlob === 'function') {
        try {
          canvas.toBlob(function (blob) {
            if (!blob) { resolve(false); return; }
            var obj = URL.createObjectURL(blob);
            triggerDownload(obj, name);
            setTimeout(function () { URL.revokeObjectURL(obj); }, 4000);
            resolve(true);
          }, 'image/png');
          return;
        } catch (e) {}
      }
      resolve(false);
    });
  }

  return { downloadPoster: downloadPoster, filenameNow: filenameNow };
});
