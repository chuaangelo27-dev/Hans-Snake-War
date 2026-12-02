/* Hans Snake War — native bridge: Game Center, haptics, audio session.
   In the iOS app it talks to the HSWNative module (see ios-app/native/HSWNative.swift).
   On Android it vibrates; in a browser it quietly does nothing. */
'use strict';
(function (global) {
  const C = global.Capacitor;
  const isNative = !!(C && C.isNativePlatform && C.isNativePlatform());
  const platform = isNative && C.getPlatform ? C.getPlatform() : 'web';
  let P = null;
  if (isNative && platform === 'ios') {
    try { P = (C.Plugins && C.Plugins.HSWNative) || (C.registerPlugin ? C.registerPlugin('HSWNative') : null); } catch (e) { P = null; }
  }
  const coarse = global.matchMedia && global.matchMedia('(pointer: coarse)').matches;
  const canVibrate = !P && typeof navigator.vibrate === 'function' && (platform === 'android' || coarse);
  const VIB = { light: 8, medium: 18, heavy: 32, success: [12, 40, 18], error: [50, 40, 80] };
  let hapticsOn = true, lastLight = 0;

  // Mix with the player's own music and follow the silent switch, like most casual games.
  try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch (e) { }

  const gc = {
    available: !!P, signedIn: false, name: '',
    async signIn() {
      if (!P) return false;
      try { const r = await P.gcSignIn(); this.signedIn = !!(r && r.signedIn); this.name = (r && r.name) || ''; }
      catch (e) { this.signedIn = false; }
      return this.signedIn;
    },
    submit(id, score) { if (P && this.signedIn && score > 0) P.gcSubmitScore({ id, score: Math.floor(score) }).catch(() => { }); },
    unlock(id) { if (P && this.signedIn) P.gcUnlock({ id, percent: 100 }).catch(() => { }); },
    show(what) { if (P && this.signedIn) P.gcShow({ what }).catch(() => { }); }
  };

  global.HSWNative = {
    isNative, platform, gc,
    hasHaptics: !!P || canVibrate,
    setHaptics(v) { hapticsOn = !!v; },
    haptic(kind) {
      if (!hapticsOn) return;
      if (kind === 'light') { const n = performance.now(); if (n - lastLight < 70) return; lastLight = n; }
      if (P) { P.haptic({ kind }).catch(() => { }); return; }
      if (canVibrate) { try { navigator.vibrate(VIB[kind] || 10); } catch (e) { } }
    }
  };
})(window);
