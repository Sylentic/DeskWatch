// DeskWatch Alerting Kiosk. Plain JavaScript, no libraries.
//
// The Alerting Kiosk is an opt-in mode (`[kiosk] host_view = "alerting"`) that
// turns the dashboard into a wall of host cards for a service desk. It is a
// separate piece on purpose: the bridge only serves this file, and kiosk.js
// only loads it, when the mode is on. The normal dashboard never runs any of it.
//
// kiosk.js hands over what this file needs in `init` (see docs/kiosk.md).
(function () {
  'use strict';

  var k = null; // helpers from kiosk.js: esc, $, nowS, skew, snap, rebootS, redraw, alertsOpen, setAlertsOpen

  // ---- How bad is a host ----------------------------------------------------
  // 0 fine, 1 yellow (a warning line crossed, restarted, restart needed),
  // 2 red (a critical line crossed), 3 down. `why` names the first thing that
  // put it there, for the tag on the card.
  function hostLevel(h) {
    var s = h.stats || {};
    if (!h.up) return { lvl: 3, why: 'down' };
    var out = { lvl: 0, why: '' };
    function check(label, v, warn, crit) {
      if (v == null) return;
      var lvl = v >= crit ? 2 : v >= warn ? 1 : 0;
      if (lvl > out.lvl) out = { lvl: lvl, why: label + ' ' + Math.round(v) };
    }
    check('CPU', s.cpu_pct, 70, 90);
    check('RAM', s.ram_pct, 80, 90);
    check('DISK', s.disk_pct, 80, 90);
    check('GPU', s.gpu_pct, 80, 95);
    // Security updates and a needed restart are warnings (yellow) like a full disk.
    if (!out.lvl && s.updates_security > 0) out = { lvl: 1, why: s.updates_security + ' security' };
    if (!out.lvl && s.reboot_needed) out = { lvl: 1, why: 'restart needed' };
    if (!out.lvl && s.uptime_s != null && s.uptime_s < k.rebootS) out = { lvl: 1, why: 'restarted' };
    return out;
  }

  // A host that gets worse blinks once: yellow for 10 s, red (or down) for
  // 30 s, then it stays lit and steady. The first snapshot after the page
  // opens never blinks: what was already wrong is not new.
  var BLINK_MS = { 1: 10000, 2: 30000, 3: 30000 };
  var hostSeen = null;   // host name -> level, null until the first snapshot
  var hostBlink = {};    // host name -> when the blinking stops (ms)
  function track() {
    var first = hostSeen === null;
    if (first) hostSeen = {};
    var now = Date.now();
    (k.snap().hosts || []).forEach(function (h) {
      var lvl = hostLevel(h).lvl, was = hostSeen[h.name] || 0;
      if (!first && lvl > was) {
        hostBlink[h.name] = now + BLINK_MS[lvl];
        // The blink class goes off by itself: redraw when it ends.
        setTimeout(k.redraw, BLINK_MS[lvl] + 100);
      }
      hostSeen[h.name] = lvl;
    });
  }

  // ---- The wall -------------------------------------------------------------
  // Hosts that need a look are big cards, the worst first; the hosts that are
  // fine shrink to small chips below, in the order from Setup. When nothing
  // needs a look the screen says so.
  function hosts(list) {
    var now = Date.now();
    var rows = list.map(function (h, i) { return { h: h, i: i, v: hostLevel(h) }; });
    rows.sort(function (a, b) { return (b.v.lvl - a.v.lvl) || (a.i - b.i); });
    var count = function (lvl) { return rows.filter(function (r) { return r.v.lvl === lvl; }).length; };
    var down = count(3), crit = count(2), warn = count(1), fine = count(0);
    var calm = fine === rows.length;
    var esc = k.esc;
    var html = '';

    if (calm) {
      html += '<div class="calmhead"><b>All quiet</b><span>' + fine + ' of ' + fine + ' hosts fine, nothing needs attention</span></div>';
    } else {
      var tile = function (n, label, cls) { return '<div class="sc ' + cls + (n ? '' : ' zero') + '"><b>' + n + '</b><span>' + label + '</span></div>'; };
      html += '<div class="sum">' + tile(down, 'down', 'down') + tile(crit, 'critical', 'crit') + tile(warn, 'warning', 'warn') + tile(fine, 'fine', 'ok') + '</div>';
    }

    html += '<div class="wall' + (calm ? ' calm' : '') + '">';
    rows.forEach(function (r) {
      var h = r.h, s = h.stats || {}, hide = s.hide || [];
      var show = function (part) { return hide.indexOf(part) < 0; };
      var cls = ['ok', 'warn', 'crit', 'down'][r.v.lvl];
      if (!r.v.lvl) {
        // Fine: a small chip with the name; the numbers are in its tooltip.
        var tip = [s.cpu_pct != null ? 'CPU ' + Math.round(s.cpu_pct) : '', s.ram_pct != null ? 'RAM ' + Math.round(s.ram_pct) : '',
          s.disk_pct != null ? 'DISK ' + Math.round(s.disk_pct) : '', s.gpu_pct != null ? 'GPU ' + Math.round(s.gpu_pct) : ''].filter(Boolean).join(', ');
        html += '<div class="ah ok" title="' + esc(tip) + '"><div class="an"><span class="dot"></span><span class="nm">' + esc(h.name) + '</span></div></div>';
        return;
      }
      var blink = (hostBlink[h.name] || 0) > now ? ' blink' : '';
      var cell = function (label, v, warnAt, critAt) {
        if (v == null) return '';
        var c = v >= critAt ? 'var(--red)' : v >= warnAt ? 'var(--amber)' : 'var(--green)';
        return '<div class="ac"><span class="l">' + label + '</span><span class="v' + (v >= critAt ? ' crit-text' : v >= warnAt ? ' warn-text' : '') + '">' + Math.round(v) + '<small>%</small></span>' +
          '<div class="bar"><i style="--p:' + Math.max(0, Math.min(100, v)) + '%;--c:' + c + '"></i></div></div>';
      };
      var cells = h.up ? (show('cpu') ? cell('CPU', s.cpu_pct, 70, 90) : '') + (show('memory') ? cell('RAM', s.ram_pct, 80, 90) : '') +
        (show('disk') ? cell('DISK', s.disk_pct, 80, 90) : '') + cell('GPU', s.gpu_pct, 80, 95) : '';
      // Pending security updates and a needed restart are yellow, in the text too.
      var yel = function (t) { return '<span class="y">' + t + '</span>'; };
      var foot = !h.up ? '' : [s.updates ? s.updates + ' updates' : '', s.updates_security > 0 ? yel(s.updates_security + ' security') : '',
        s.reboot_needed ? yel('restart needed') : ''].filter(Boolean).join(' &middot; ');
      html += '<div class="ah ' + cls + blink + '"><div class="an"><span class="dot"></span><span class="nm">' + esc(h.name) + '</span>' +
        (r.v.why ? '<span class="why">' + esc(r.v.why) + '</span>' : '') + '</div>' +
        (h.up ? '<div class="acs">' + cells + '</div>' + (foot ? '<div class="af">' + foot + '</div>' : '') : '<div class="gone">not answering</div>') + '</div>';
    });
    html += '</div>';
    var look = crit + warn;
    return { title: 'Hosts', count: (list.length - down) + '/' + list.length + ' up',
      tag: down ? down + ' down' : look ? look + (look === 1 ? ' needs' : ' need') + ' a look' : '', body: html };
  }

  // ---- Notices ----------------------------------------------------------------
  // Messages typed on the setup page ("Patching all servers, until 23:00"):
  // a pill each from their start until their end, problems (yellow) before
  // planned work (blue). At most three; more go behind a "+N more" pill.
  var MAX_NOTICE_PILLS = 3;
  function activeNotices() {
    var now = k.nowS();
    return (k.snap().notices || []).filter(function (n) { return (n.start || 0) <= now && (n.end == null || n.end > now); })
      .sort(function (a, b) { return (a.kind === b.kind ? 0 : a.kind === 'problem' ? -1 : 1) || ((a.start || a.created) - (b.start || b.created)); });
  }
  function noticeUntil(n) {
    if (n.end == null) return n.kind === 'problem' ? 'end unknown' : '';
    var d = new Date((n.end - k.skew()) * 1000), today = new Date(k.nowS() * 1000);
    var hm = (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
    return 'until ' + (d.toDateString() === today.toDateString() ? '' : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] + ' ') + hm;
  }
  function pills() {
    var esc = k.esc, list = activeNotices();
    var html = list.slice(0, MAX_NOTICE_PILLS).map(function (n) {
      var until = noticeUntil(n);
      return '<span class="chip npill ' + esc(n.kind) + '" title="' + esc(n.text) + '"><span class="t">' + esc(n.text) + (until ? '<span class="until">, ' + until + '</span>' : '') + '</span></span>';
    }).join('');
    if (list.length > MAX_NOTICE_PILLS) {
      html += '<button type="button" class="chip npill more action" data-alerts-toggle="1" aria-expanded="' + (k.alertsOpen() ? 'true' : 'false') +
        '" title="Show every notice">+' + (list.length - MAX_NOTICE_PILLS) + ' more</button>';
    } else k.setAlertsOpen(false);
    return html;
  }
  function pop() {
    var esc = k.esc, el = k.$('alerts-pop'), list = activeNotices();
    if (!k.alertsOpen() || list.length <= MAX_NOTICE_PILLS) { k.setAlertsOpen(false); el.hidden = true; el.innerHTML = ''; return; }
    var html = '<div class="head"><b>Notices</b></div><ul>' + list.map(function (n) {
      var until = noticeUntil(n);
      return '<li><span class="what"><span class="dot n-' + esc(n.kind) + '"></span><b>' + esc(n.text) + '</b>' +
        (until ? '<span class="sub">' + until + '</span>' : '') + '</span></li>';
    }).join('') + '</ul>';
    if (el.innerHTML !== html) el.innerHTML = html;
    el.hidden = false;
    var chip = document.querySelector('[data-alerts-toggle]');
    if (chip) el.style.left = Math.max(8, Math.min(chip.getBoundingClientRect().left, window.innerWidth - el.offsetWidth - 8)) + 'px';
  }

  window.DeskWatchAlerting = {
    init: function (helpers) { k = helpers; },
    track: track, hosts: hosts, pills: pills, pop: pop,
    // For tests and screenshots.
    hostLevel: hostLevel
  };
})();
