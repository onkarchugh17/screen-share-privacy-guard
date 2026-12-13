(function () {
  'use strict';

  const SOURCE = 'sspg-main-hook';
  let blockNotifications = false;

  function notify(type) {
    try {
      (window.top || window).postMessage({ source: SOURCE, type }, '*');
    } catch {
      try {
        window.postMessage({ source: SOURCE, type }, '*');
      } catch {
        // Ignore
      }
    }
  }

  let activeStreams = 0;

  function trackDisplayStream(stream) {
    if (!stream || typeof stream.getVideoTracks !== 'function') return stream;

    const videoTracks = stream.getVideoTracks();
    if (!videoTracks || videoTracks.length === 0) return stream;

    let ended = false;
    activeStreams += 1;
    notify('STARTED');

    const markStopped = () => {
      if (ended) return;
      ended = true;
      activeStreams = Math.max(0, activeStreams - 1);
      notify('STOPPED');
    };

    const checkAllTracksEnded = () => {
      const anyLive = stream.getVideoTracks().some((t) => t.readyState === 'live');
      if (!anyLive) {
        markStopped();
      }
    };

    for (const track of videoTracks) {
      track.addEventListener('ended', checkAllTracksEnded, { once: true });

      const origStop = track.stop.bind(track);
      track.stop = function () {
        const res = origStop();
        setTimeout(checkAllTracksEnded, 0);
        return res;
      };
    }

    stream.addEventListener('inactive', markStopped, { once: true });
    return stream;
  }

  function installDisplayMediaHook() {
    if (typeof MediaDevices === 'undefined' || !MediaDevices.prototype) return;
    const origGetDisplayMedia = MediaDevices.prototype.getDisplayMedia;
    if (typeof origGetDisplayMedia !== 'function' || origGetDisplayMedia.__sspgWrapped) return;

    const wrapped = function (...args) {
      return origGetDisplayMedia.apply(this, args).then((stream) => trackDisplayStream(stream));
    };
    wrapped.__sspgWrapped = true;

    try {
      Object.defineProperty(MediaDevices.prototype, 'getDisplayMedia', {
        value: wrapped,
        writable: true,
        configurable: true
      });
    } catch {
      MediaDevices.prototype.getDisplayMedia = wrapped;
    }

    const origGetUserMedia = MediaDevices.prototype.getUserMedia;
    if (typeof origGetUserMedia === 'function' && !origGetUserMedia.__sspgWrapped) {
      const wrappedGum = function (constraints, ...rest) {
        const video = constraints && constraints.video;
        const source =
          video &&
          ((video.mandatory && video.mandatory.chromeMediaSource) || video.chromeMediaSource);
        const isScreenSource =
          source === 'desktop' || source === 'screen' || source === 'window' || source === 'tab';
        return origGetUserMedia.apply(this, [constraints, ...rest]).then((stream) => {
          return isScreenSource ? trackDisplayStream(stream) : stream;
        });
      };
      wrappedGum.__sspgWrapped = true;
      try {
        Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
          value: wrappedGum,
          writable: true,
          configurable: true
        });
      } catch {
        MediaDevices.prototype.getUserMedia = wrappedGum;
      }
    }

    window.addEventListener('pagehide', () => {
      if (activeStreams > 0) {
        activeStreams = 0;
        notify('STOPPED_ALL');
      }
    });
  }

  function installNotificationHook() {
    if (typeof window.Notification === 'function' && !window.Notification.__sspgWrapped) {
      const OrigNotification = window.Notification;
      const WrappedNotification = function (title, options) {
        if (blockNotifications) {
          return {
            title: String(title || ''),
            body: (options && options.body) || '',
            close() {},
            addEventListener() {},
            removeEventListener() {},
            dispatchEvent() {
              return true;
            }
          };
        }
        return new OrigNotification(title, options);
      };
      WrappedNotification.prototype = OrigNotification.prototype;
      Object.defineProperty(WrappedNotification, 'permission', {
        get() {
          return OrigNotification.permission;
        }
      });
      if (typeof OrigNotification.requestPermission === 'function') {
        WrappedNotification.requestPermission = function (...args) {
          if (blockNotifications) {
            return Promise.resolve('denied');
          }
          return OrigNotification.requestPermission.apply(OrigNotification, args);
        };
      }
      WrappedNotification.__sspgWrapped = true;
      try {
        window.Notification = WrappedNotification;
      } catch {
        // Ignore if non-writable
      }
    }

    if (
      typeof ServiceWorkerRegistration !== 'undefined' &&
      ServiceWorkerRegistration.prototype &&
      typeof ServiceWorkerRegistration.prototype.showNotification === 'function' &&
      !ServiceWorkerRegistration.prototype.showNotification.__sspgWrapped
    ) {
      const origShow = ServiceWorkerRegistration.prototype.showNotification;
      const wrappedShow = function (...args) {
        if (blockNotifications) {
          return Promise.resolve();
        }
        return origShow.apply(this, args);
      };
      wrappedShow.__sspgWrapped = true;
      try {
        ServiceWorkerRegistration.prototype.showNotification = wrappedShow;
      } catch {
        // Ignore
      }
    }
  }

  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || data.source !== 'sspg-content') return;
    if (data.type === 'SET_BLOCK_NOTIFICATIONS') {
      blockNotifications = Boolean(data.enabled);
    }
  });

  installDisplayMediaHook();
  installNotificationHook();
})();
