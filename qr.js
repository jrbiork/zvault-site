/* Tiny QR code encoder: byte mode, error correction level M, versions 1-6 (up to 106 characters).
   Returns a square matrix of booleans (true = dark). No dependencies. */
(function () {
  'use strict';

  // Per version: [total codewords, EC codewords per block, blocks]. Level M, all blocks equal size for v1-6.
  var BLOCKS = [null, [26, 10, 1], [44, 16, 1], [70, 26, 1], [100, 18, 2], [134, 24, 2], [172, 16, 4]];
  var ALIGN = [null, null, 18, 22, 26, 30, 34];

  var EXP = new Array(512), LOG = new Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();

  function rsGenerator(n) {
    var g = [1];
    for (var i = 0; i < n; i++) {
      var next = new Array(g.length + 1).fill(0);
      for (var j = 0; j < g.length; j++) {
        next[j] ^= g[j];
        next[j + 1] ^= g[j] ? EXP[LOG[g[j]] + i] : 0;
      }
      g = next;
    }
    return g; // highest degree first
  }

  function rsRemainder(data, n) {
    var gen = rsGenerator(n);
    var res = new Array(n).fill(0);
    data.forEach(function (b) {
      var factor = b ^ res.shift();
      res.push(0);
      if (factor) for (var i = 0; i < n; i++) res[i] ^= EXP[LOG[gen[i + 1]] + LOG[factor]];
    });
    return res;
  }

  function utf8(text) {
    return Array.prototype.slice.call(new TextEncoder().encode(text));
  }

  function makeCodewords(bytes, version) {
    var info = BLOCKS[version], total = info[0], ec = info[1], nb = info[2];
    var dataCw = total - ec * nb;
    var bits = [];
    function push(value, len) { for (var i = len - 1; i >= 0; i--) bits.push((value >>> i) & 1); }
    push(4, 4); push(bytes.length, 8);
    bytes.forEach(function (b) { push(b, 8); });
    push(0, Math.min(4, dataCw * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    var data = [];
    for (var i = 0; i < bits.length; i += 8) {
      var v = 0; for (var k = 0; k < 8; k++) v = (v << 1) | bits[i + k]; data.push(v);
    }
    for (var pad = 0xec; data.length < dataCw; pad ^= 0xec ^ 0x11) data.push(pad);

    var size = dataCw / nb, blocks = [], ecs = [];
    for (var b = 0; b < nb; b++) {
      var chunk = data.slice(b * size, (b + 1) * size);
      blocks.push(chunk); ecs.push(rsRemainder(chunk, ec));
    }
    var out = [];
    for (var c = 0; c < size; c++) blocks.forEach(function (blk) { out.push(blk[c]); });
    for (var e = 0; e < ec; e++) ecs.forEach(function (blk) { out.push(blk[e]); });
    return out;
  }

  function maskBit(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
  }

  function penalty(m) {
    var n = m.length, score = 0, r, c, i;
    function runs(get) {
      for (var a = 0; a < n; a++) {
        var run = 1;
        for (var b = 1; b < n; b++) {
          if (get(a, b) === get(a, b - 1)) { run++; if (run === 5) score += 3; else if (run > 5) score++; } else run = 1;
        }
      }
    }
    runs(function (a, b) { return m[a][b]; });
    runs(function (a, b) { return m[b][a]; });
    for (r = 0; r < n - 1; r++) for (c = 0; c < n - 1; c++) {
      var v = m[r][c];
      if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) score += 3;
    }
    var p1 = '10111010000', p2 = '00001011101';
    function finder(line) {
      var s = line.map(function (x) { return x ? 1 : 0; }).join('');
      for (var k = 0; k + 11 <= s.length; k++) { var w = s.substr(k, 11); if (w === p1 || w === p2) score += 40; }
    }
    for (i = 0; i < n; i++) {
      finder(m[i]);
      finder(m.map(function (row) { return row[i]; }));
    }
    var dark = 0; m.forEach(function (row) { row.forEach(function (x) { if (x) dark++; }); });
    score += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
    return score;
  }

  function encode(text) {
    var bytes = utf8(text), version = 0;
    for (var v = 1; v <= 6; v++) {
      var dc = BLOCKS[v][0] - BLOCKS[v][1] * BLOCKS[v][2];
      if (bytes.length <= dc - 2) { version = v; break; }
    }
    if (!version) throw new Error('QR text too long');
    var size = 17 + 4 * version;
    var mod = [], fn = [];
    for (var y = 0; y < size; y++) { mod.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }
    function set(x, yy, dark) { mod[yy][x] = !!dark; fn[yy][x] = true; }

    for (var i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    [[3, 3], [size - 4, 3], [3, size - 4]].forEach(function (p) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var xx = p[0] + dx, yy = p[1] + dy;
        if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
        var d = Math.max(Math.abs(dx), Math.abs(dy));
        set(xx, yy, d !== 2 && d !== 4);
      }
    });
    if (ALIGN[version]) {
      var ac = ALIGN[version];
      for (var ady = -2; ady <= 2; ady++) for (var adx = -2; adx <= 2; adx++) set(ac + adx, ac + ady, Math.max(Math.abs(adx), Math.abs(ady)) !== 1);
    }
    function drawFormat(mask, target, reserve) {
      var data = mask, rem = data << 10;
      for (var k = 14; k >= 10; k--) if ((rem >>> k) & 1) rem ^= 0x537 << (k - 10);
      var bits = ((data << 10) | rem) ^ 0x5412;
      function bit(k) { return ((bits >>> k) & 1) === 1; }
      function put(x, yy, d) { target[yy][x] = d; if (reserve) fn[yy][x] = true; }
      for (var a = 0; a <= 5; a++) put(8, a, bit(a));
      put(8, 7, bit(6)); put(8, 8, bit(7)); put(7, 8, bit(8));
      for (var b = 9; b < 15; b++) put(14 - b, 8, bit(b));
      for (var c = 0; c < 8; c++) put(size - 1 - c, 8, bit(c));
      for (var d2 = 8; d2 < 15; d2++) put(8, size - 15 + d2, bit(d2));
      put(8, size - 8, true);
    }
    drawFormat(0, mod, true); // reserve the format-info modules

    var cw = makeCodewords(bytes, version), bits = [];
    cw.forEach(function (b) { for (var k = 7; k >= 0; k--) bits.push((b >>> k) & 1); });
    var raw = mod.map(function (row) { return row.slice(); }), idx = 0, up = true;
    for (var x = size - 1; x > 0; x -= 2) {
      if (x === 6) x = 5;
      for (var k = 0; k < size; k++) {
        var row = up ? size - 1 - k : k;
        for (var dx2 = 0; dx2 < 2; dx2++) {
          var col = x - dx2;
          if (!fn[row][col]) raw[row][col] = idx < bits.length ? bits[idx++] === 1 : false;
        }
      }
      up = !up;
    }

    var best = null, bestScore = Infinity;
    for (var mask = 0; mask < 8; mask++) {
      var m = raw.map(function (row, r) { return row.map(function (v, c) { return !fn[r][c] && maskBit(mask, r, c) ? !v : v; }); });
      drawFormat(mask, m);
      var s = penalty(m);
      if (s < bestScore) { bestScore = s; best = m; }
    }
    return best;
  }

  /** Render the matrix as an SVG string (with a 2-module quiet zone). */
  function toSVG(text, dark) {
    var m = encode(text), n = m.length, q = 2, d = '';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (m[r][c]) d += 'M' + (c + q) + ' ' + (r + q) + 'h1v1h-1z';
    var s = n + q * 2;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + s + ' ' + s + '" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="' + s + '" height="' + s + '" fill="#fff"/><path d="' + d + '" fill="' + (dark || '#07090d') + '"/></svg>';
  }

  window.QR = { encode: encode, toSVG: toSVG };
})();
