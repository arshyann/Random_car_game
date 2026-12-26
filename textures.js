/* ============================================================================
 * IRON DOMINION — Procedural PBR Texture Forge
 * Generates crisp, high-detail CanvasTextures (albedo, bump, roughness,
 * emissive, particle alpha sprites, skidmarks, and PMREM environment map).
 * Zero external image assets required; zero flat plain-color surfaces.
 * ============================================================================ */

(function (global) {
  'use strict';

  function createCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  // Deterministic pseudo-random helper so textures stay crisp & consistent
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeTexture(canvas, { repeatX = 1, repeatY = 1, srgb = true, maxAniso = 8 } = {}) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = Math.min(maxAniso, 8);
    if (srgb && THREE.SRGBColorSpace) {
      tex.colorSpace = THREE.SRGBColorSpace;
    } else if (srgb && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  // Multi-octave soft value noise painter onto an ImageData buffer
  function paintNoise(ctx, w, h, seed, base, variance, scale = 4) {
    const rand = mulberry32(seed);
    const img = ctx.createImageData(w, h);
    const d = img.data;
    const gw = Math.ceil(w / scale) + 2;
    const gh = Math.ceil(h / scale) + 2;
    const grid = new Float32Array(gw * gh);
    for (let i = 0; i < grid.length; i++) grid[i] = rand();

    for (let y = 0; y < h; y++) {
      const fy = y / scale;
      const iy = fy | 0;
      const ty = fy - iy;
      const sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < w; x++) {
        const fx = x / scale;
        const ix = fx | 0;
        const tx = fx - ix;
        const sx = tx * tx * (3 - 2 * tx);
        const a = grid[iy * gw + ix];
        const b = grid[iy * gw + ix + 1];
        const c = grid[(iy + 1) * gw + ix];
        const e = grid[(iy + 1) * gw + ix + 1];
        const n1 = a + (b - a) * sx;
        const n2 = c + (e - c) * sx;
        const n = n1 + (n2 - n1) * sy;
        const fine = (rand() - 0.5) * 0.35;
        const val = n + fine;
        const idx = (y * w + x) * 4;
        d[idx] = Math.max(0, Math.min(255, base[0] + (val - 0.5) * variance[0]));
        d[idx + 1] = Math.max(0, Math.min(255, base[1] + (val - 0.5) * variance[1]));
        d[idx + 2] = Math.max(0, Math.min(255, base[2] + (val - 0.5) * variance[2]));
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  function addCracks(ctx, w, h, seed, count, alpha = 0.45, color = '#121519') {
    const rand = mulberry32(seed);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    for (let i = 0; i < count; i++) {
      let x = rand() * w;
      let y = rand() * h;
      let angle = rand() * Math.PI * 2;
      ctx.lineWidth = 0.8 + rand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const segs = 5 + Math.floor(rand() * 8);
      for (let s = 0; s < segs; s++) {
        angle += (rand() - 0.5) * 0.9;
        const len = 8 + rand() * 20;
        x += Math.cos(angle) * len;
        y += Math.sin(angle) * len;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function addGrimeBlotches(ctx, w, h, seed, count, color, maxR, alpha) {
    const rand = mulberry32(seed);
    ctx.save();
    for (let i = 0; i < count; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 10 + rand() * maxR;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = alpha * (0.4 + rand() * 0.6);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function buildIndustrialEnv(renderer) {
    const c = createCanvas(512, 256);
    const ctx = c.getContext('2d');

    // Warm golden-amber industrial dusk horizon with slate overcast sky
    const sky = ctx.createLinearGradient(0, 0, 0, 256);
    sky.addColorStop(0.0, '#1e2c3f');
    sky.addColorStop(0.28, '#384b62');
    sky.addColorStop(0.45, '#7c7e80');
    sky.addColorStop(0.51, '#d99852');
    sky.addColorStop(0.56, '#7a5a3a');
    sky.addColorStop(0.62, '#2d2f33');
    sky.addColorStop(1.0, '#15171a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 512, 256);

    // Subtle soft cloud bands
    const rand = mulberry32(77);
    for (let i = 0; i < 42; i++) {
      const x = rand() * 512;
      const y = 24 + rand() * 90;
      const rw = 40 + rand() * 95;
      const rh = 6 + rand() * 16;
      const g = ctx.createRadialGradient(x, y, 2, x, y, rw);
      g.addColorStop(0, y > 80 ? 'rgba(245,190,120,0.22)' : 'rgba(180,198,220,0.16)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, rh / rw);
      ctx.beginPath();
      ctx.arc(0, 0, rw, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Sun specular disc for metallic car reflections
    const sun = ctx.createRadialGradient(145, 114, 2, 145, 114, 48);
    sun.addColorStop(0, 'rgba(255,244,214,1.0)');
    sun.addColorStop(0.18, 'rgba(255,196,120,0.85)');
    sun.addColorStop(0.5, 'rgba(240,140,60,0.28)');
    sun.addColorStop(1, 'rgba(240,140,60,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(85, 54, 120, 120);

    // Industrial skyline silhouettes reflected in metal/glass
    ctx.fillStyle = '#1b1f25';
    for (let x = 0; x < 512; x += 14 + Math.floor(rand() * 18)) {
      const bh = 8 + rand() * 24;
      ctx.fillRect(x, 142 - bh, 12 + rand() * 16, bh + 10);
    }

    // Overhead hangar strip light glints for crisp highlights on car roofs
    ctx.fillStyle = 'rgba(220,235,255,0.45)';
    ctx.fillRect(40, 26, 130, 5);
    ctx.fillRect(280, 32, 160, 4);

    const eqTex = new THREE.CanvasTexture(c);
    eqTex.mapping = THREE.EquirectangularReflectionMapping;
    if (THREE.SRGBColorSpace) eqTex.colorSpace = THREE.SRGBColorSpace;
    else if (THREE.sRGBEncoding) eqTex.encoding = THREE.sRGBEncoding;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromEquirectangular(eqTex);
    eqTex.dispose();
    pmrem.dispose();
    return envRT.texture;
  }

  function buildConcreteYard() {
    const size = 512;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    paintNoise(ctx, size, size, 101, [74, 76, 78], [26, 26, 28], 10);

    // Slab expansion grid
    ctx.strokeStyle = 'rgba(24,26,28,0.65)';
    ctx.lineWidth = 3;
    const step = 128;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();

      // Subtle light bevel edge
      ctx.strokeStyle = 'rgba(130,134,138,0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(i + 2, 0);
      ctx.lineTo(i + 2, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i + 2);
      ctx.lineTo(size, i + 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(24,26,28,0.65)';
      ctx.lineWidth = 3;
    }

    addGrimeBlotches(ctx, size, size, 102, 28, '#23201b', 70, 0.34);
    addGrimeBlotches(ctx, size, size, 103, 18, '#8d8b84', 48, 0.16);
    addGrimeBlotches(ctx, size, size, 104, 14, '#5a3f29', 42, 0.15); // dust / rust stains
    addCracks(ctx, size, size, 105, 18, 0.45, '#17191c');

    // Fine aggregate gravel specks
    const rand = mulberry32(106);
    for (let i = 0; i < 2800; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const v = rand() > 0.5 ? 'rgba(165,165,160,0.18)' : 'rgba(18,18,20,0.22)';
      ctx.fillStyle = v;
      ctx.fillRect(x, y, 1.5, 1.5);
    }

    // Bump map
    const bc = createCanvas(size, size);
    const bctx = bc.getContext('2d');
    paintNoise(bctx, size, size, 107, [130, 130, 130], [70, 70, 70], 6);
    bctx.strokeStyle = '#333';
    bctx.lineWidth = 4;
    for (let i = 0; i <= size; i += step) {
      bctx.beginPath();
      bctx.moveTo(i, 0);
      bctx.lineTo(i, size);
      bctx.stroke();
      bctx.beginPath();
      bctx.moveTo(0, i);
      bctx.lineTo(size, i);
      bctx.stroke();
    }
    addCracks(bctx, size, size, 105, 18, 0.7, '#222');

    // Roughness map (damp oil patches slightly glossier)
    const rc = createCanvas(size, size);
    const rctx = rc.getContext('2d');
    paintNoise(rctx, size, size, 108, [215, 215, 215], [40, 40, 40], 14);
    addGrimeBlotches(rctx, size, size, 102, 18, '#6e6e6e', 58, 0.55);

    return {
      map: makeTexture(c, { repeatX: 20, repeatY: 20, srgb: true }),
      bumpMap: makeTexture(bc, { repeatX: 20, repeatY: 20, srgb: false }),
      roughnessMap: makeTexture(rc, { repeatX: 20, repeatY: 20, srgb: false })
    };
  }

  function buildAsphaltRoad() {
    const size = 512;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    paintNoise(ctx, size, size, 201, [40, 42, 46], [20, 20, 22], 4);
    addGrimeBlotches(ctx, size, size, 202, 20, '#18191c', 65, 0.45);
    addGrimeBlotches(ctx, size, size, 203, 12, '#625646', 45, 0.16);
    addCracks(ctx, size, size, 204, 14, 0.55, '#0e0f12');

    // Subtle rubber wear tracks
    ctx.fillStyle = 'rgba(18,19,22,0.34)';
    ctx.fillRect(108, 0, 56, size);
    ctx.fillRect(348, 0, 56, size);

    // Faded white edge lines
    ctx.fillStyle = 'rgba(218,215,205,0.68)';
    ctx.fillRect(18, 0, 12, size);
    ctx.fillRect(size - 30, 0, 12, size);

    // Weathered amber dashed center line
    ctx.fillStyle = 'rgba(228,162,48,0.82)';
    for (let y = 16; y < size; y += 96) {
      ctx.fillRect(size / 2 - 7, y, 14, 52);
    }

    // Road paint chip distress
    const rand = mulberry32(205);
    for (let i = 0; i < 650; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = 'rgba(40,42,46,0.6)';
      ctx.fillRect(x, y, 3, 2);
    }

    const bc = createCanvas(size, size);
    const bctx = bc.getContext('2d');
    paintNoise(bctx, size, size, 206, [128, 128, 128], [90, 90, 90], 3);
    addCracks(bctx, size, size, 204, 14, 0.75, '#181818');

    return {
      map: makeTexture(c, { repeatX: 1, repeatY: 10, srgb: true }),
      bumpMap: makeTexture(bc, { repeatX: 1, repeatY: 10, srgb: false })
    };
  }

  function buildContainerTexture(baseHex, accentHex, codeText, seed) {
    const w = 512;
    const h = 256;
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    const bc = createCanvas(w, h);
    const bctx = bc.getContext('2d');

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, w, h);

    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, w, h);

    // Deep vertical corrugated steel ribs
    const ribW = 16;
    for (let x = 20; x < w - 20; x += ribW) {
      const g = ctx.createLinearGradient(x, 0, x + ribW, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.34)');
      g.addColorStop(0.25, 'rgba(255,255,255,0.14)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.06)');
      g.addColorStop(0.85, 'rgba(0,0,0,0.28)');
      g.addColorStop(1, 'rgba(0,0,0,0.34)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 18, ribW, h - 36);

      const bg = bctx.createLinearGradient(x, 0, x + ribW, 0);
      bg.addColorStop(0, '#333');
      bg.addColorStop(0.35, '#efefef');
      bg.addColorStop(0.75, '#444');
      bg.addColorStop(1, '#333');
      bctx.fillStyle = bg;
      bctx.fillRect(x, 18, ribW, h - 36);
    }

    // Steel structural perimeter frame
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 0, w, 18);
    ctx.fillRect(0, h - 18, w, 18);
    ctx.fillRect(0, 0, 20, h);
    ctx.fillRect(w - 20, 0, 20, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // Corner castings
    ctx.fillStyle = '#202327';
    [[0, 0], [w - 22, 0], [0, h - 22], [w - 22, h - 22]].forEach(([px, py]) => {
      ctx.fillRect(px, py, 22, 22);
      ctx.strokeStyle = '#4e545c';
      ctx.strokeRect(px + 2, py + 2, 18, 18);
    });

    // Rust & grime streaks from roof and lower sill
    const rand = mulberry32(seed);
    for (let i = 0; i < 42; i++) {
      const rx = rand() * w;
      const rw = 2 + rand() * 8;
      const rh = 20 + rand() * 80;
      const gTop = ctx.createLinearGradient(rx, 0, rx, rh);
      gTop.addColorStop(0, 'rgba(92,40,18,0.55)');
      gTop.addColorStop(1, 'rgba(92,40,18,0)');
      ctx.fillStyle = gTop;
      ctx.fillRect(rx, 14, rw, rh);

      const gBot = ctx.createLinearGradient(rx, h, rx, h - rh * 0.7);
      gBot.addColorStop(0, 'rgba(72,34,14,0.68)');
      gBot.addColorStop(1, 'rgba(72,34,14,0)');
      ctx.fillStyle = gBot;
      ctx.fillRect(rx, h - rh * 0.7, rw + 4, rh * 0.7);
    }

    // Industrial accent stripe + stencil code
    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(36, 48, 185, 8);
    ctx.globalAlpha = 0.88;
    ctx.font = 'bold 34px "Chakra Petch", sans-serif';
    ctx.fillStyle = '#f0ebe2';
    ctx.fillText(codeText, 36, 92);
    ctx.font = 'bold 14px monospace';
    ctx.fillStyle = 'rgba(240,235,226,0.72)';
    ctx.fillText('MAX GROSS 30480 KG', 38, 114);
    ctx.fillText('SECTOR // INDUSTRIAL', 38, 132);

    // Hazard chevron patch
    ctx.save();
    ctx.beginPath();
    ctx.rect(w - 110, h - 54, 72, 20);
    ctx.clip();
    ctx.fillStyle = '#f5a623';
    ctx.fillRect(w - 110, h - 54, 72, 20);
    ctx.fillStyle = '#181818';
    for (let sx = w - 130; sx < w - 20; sx += 16) {
      ctx.beginPath();
      ctx.moveTo(sx, h - 54);
      ctx.lineTo(sx + 8, h - 54);
      ctx.lineTo(sx + 20, h - 34);
      ctx.lineTo(sx + 12, h - 34);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    addGrimeBlotches(ctx, w, h, seed + 1, 20, '#181410', 46, 0.25);

    return {
      map: makeTexture(c, { srgb: true }),
      bumpMap: makeTexture(bc, { srgb: false })
    };
  }

  function buildBuildingWall(seed = 301, bayLabel = 'BAY 01') {
    const w = 512;
    const h = 512;
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    const bc = createCanvas(w, h);
    const bctx = bc.getContext('2d');

    // Lower concrete plinth
    paintNoise(ctx, w, h, seed, [84, 86, 84], [24, 24, 24], 12);
    paintNoise(bctx, w, h, seed + 1, [128, 128, 128], [60, 60, 60], 8);

    // Upper corrugated metal cladding
    const cladY = 230;
    ctx.fillStyle = '#383e46';
    ctx.fillRect(0, 0, w, cladY);
    for (let x = 0; x < w; x += 14) {
      const g = ctx.createLinearGradient(x, 0, x + 14, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.28)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.11)');
      g.addColorStop(1, 'rgba(0,0,0,0.28)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 14, cladY);

      bctx.fillStyle = x % 28 === 0 ? '#dadada' : '#555';
      bctx.fillRect(x, 0, 7, cladY);
    }

    // Horizontal I-beam band & caution stripe
    ctx.fillStyle = '#1e2228';
    ctx.fillRect(0, cladY - 6, w, 16);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, cladY + 10, w, 14);
    ctx.clip();
    ctx.fillStyle = '#e09a24';
    ctx.fillRect(0, cladY + 10, w, 14);
    ctx.fillStyle = '#1a1c1f';
    for (let sx = -24; sx < w + 24; sx += 24) {
      ctx.beginPath();
      ctx.moveTo(sx, cladY + 10);
      ctx.lineTo(sx + 10, cladY + 10);
      ctx.lineTo(sx + 22, cladY + 24);
      ctx.lineTo(sx + 12, cladY + 24);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Industrial skylight clerestory windows (some softly lit warm)
    const rand = mulberry32(seed + 5);
    for (let i = 0; i < 4; i++) {
      const wx = 34 + i * 116;
      const wy = 48;
      ctx.fillStyle = '#14191e';
      ctx.fillRect(wx - 4, wy - 4, 86, 56);
      const lit = rand() > 0.4;
      const wg = ctx.createLinearGradient(wx, wy, wx, wy + 48);
      if (lit) {
        wg.addColorStop(0, '#c69351');
        wg.addColorStop(1, '#584329');
      } else {
        wg.addColorStop(0, '#2e3a46');
        wg.addColorStop(1, '#12171d');
      }
      ctx.fillStyle = wg;
      ctx.fillRect(wx, wy, 78, 48);
      ctx.strokeStyle = '#1b1f24';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(wx + 26, wy);
      ctx.lineTo(wx + 26, wy + 48);
      ctx.moveTo(wx + 52, wy);
      ctx.lineTo(wx + 52, wy + 48);
      ctx.moveTo(wx, wy + 24);
      ctx.lineTo(wx + 78, wy + 24);
      ctx.stroke();
    }

    // Industrial louver vents & steel gusset panel (tiles cleanly without duplicate text!)
    ctx.fillStyle = '#252a31';
    ctx.fillRect(36, 286, 136, 68);
    ctx.strokeStyle = '#121519';
    ctx.lineWidth = 3;
    for (let vy = 296; vy < 350; vy += 9) {
      ctx.beginPath();
      ctx.moveTo(44, vy);
      ctx.lineTo(164, vy);
      ctx.stroke();
    }
    ctx.fillStyle = '#2f353d';
    ctx.fillRect(280, 292, 168, 56);
    ctx.strokeStyle = '#4e5661';
    ctx.lineWidth = 2;
    ctx.strokeRect(280, 292, 168, 56);

    // Concrete seam lines + weathering streaks
    ctx.strokeStyle = 'rgba(20,22,25,0.45)';
    ctx.lineWidth = 2;
    for (let x = 128; x < w; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, cladY + 24);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    addGrimeBlotches(ctx, w, h, seed + 8, 22, '#221f1a', 60, 0.36);
    // Rain drip stains down from base
    for (let i = 0; i < 32; i++) {
      const rx = rand() * w;
      const g = ctx.createLinearGradient(rx, h, rx, h - 100 - rand() * 80);
      g.addColorStop(0, 'rgba(26,22,18,0.65)');
      g.addColorStop(1, 'rgba(26,22,18,0)');
      ctx.fillStyle = g;
      ctx.fillRect(rx, h - 180, 4 + rand() * 14, 180);
    }

    return {
      map: makeTexture(c, { repeatX: 2, repeatY: 1, srgb: true }),
      bumpMap: makeTexture(bc, { repeatX: 2, repeatY: 1, srgb: false })
    };
  }

  function buildDiamondPlate() {
    const size = 256;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const bc = createCanvas(size, size);
    const bctx = bc.getContext('2d');

    ctx.fillStyle = '#3d434a';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#555';
    bctx.fillRect(0, 0, size, size);

    // Diamond treads
    for (let y = 12; y < size; y += 24) {
      for (let x = 12; x < size; x += 24) {
        const ang = ((x + y) / 24) % 2 === 0 ? Math.PI / 4 : -Math.PI / 4;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        ctx.fillStyle = 'rgba(220,228,236,0.22)';
        ctx.fillRect(-7, -2.5, 14, 5);
        ctx.restore();

        bctx.save();
        bctx.translate(x, y);
        bctx.rotate(ang);
        bctx.fillStyle = '#ececec';
        bctx.fillRect(-7, -2.5, 14, 5);
        bctx.restore();
      }
    }

    // Yellow hazard borders on left/right edges for ramp clarity
    for (const edgeX of [0, size - 26]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(edgeX, 0, 26, size);
      ctx.clip();
      ctx.fillStyle = '#f5a623';
      ctx.fillRect(edgeX, 0, 26, size);
      ctx.fillStyle = '#181a1e';
      for (let sy = -30; sy < size + 30; sy += 28) {
        ctx.beginPath();
        ctx.moveTo(edgeX, sy);
        ctx.lineTo(edgeX + 26, sy + 14);
        ctx.lineTo(edgeX + 26, sy + 28);
        ctx.lineTo(edgeX, sy + 14);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Center white launch chevrons
    ctx.strokeStyle = 'rgba(245,166,35,0.45)';
    ctx.lineWidth = 6;
    for (let cy = 48; cy < size; cy += 84) {
      ctx.beginPath();
      ctx.moveTo(64, cy + 28);
      ctx.lineTo(size / 2, cy);
      ctx.lineTo(size - 64, cy + 28);
      ctx.stroke();
    }

    addGrimeBlotches(ctx, size, size, 412, 16, '#1e1b18', 40, 0.28);

    return {
      map: makeTexture(c, { repeatX: 1, repeatY: 2, srgb: true }),
      bumpMap: makeTexture(bc, { repeatX: 1, repeatY: 2, srgb: false })
    };
  }

  function buildBarrierTexture() {
    const w = 256;
    const h = 128;
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    paintNoise(ctx, w, h, 501, [120, 122, 118], [32, 32, 32], 6);

    // Top yellow/black hazard reflective stripe
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, 28);
    ctx.clip();
    ctx.fillStyle = '#e69b22';
    ctx.fillRect(0, 0, w, 28);
    ctx.fillStyle = '#181a1d';
    for (let x = -28; x < w + 28; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 14, 0);
      ctx.lineTo(x + 28, 28);
      ctx.lineTo(x + 14, 28);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    addGrimeBlotches(ctx, w, h, 502, 14, '#241f18', 32, 0.35);

    return makeTexture(c, { srgb: true });
  }

  function buildCrateTexture() {
    const s = 256;
    const c = createCanvas(s, s);
    const ctx = c.getContext('2d');
    const bc = createCanvas(s, s);
    const bctx = bc.getContext('2d');

    ctx.fillStyle = '#5e4b34';
    ctx.fillRect(0, 0, s, s);
    bctx.fillStyle = '#888';
    bctx.fillRect(0, 0, s, s);

    // Horizontal wood/composite planks
    const rand = mulberry32(601);
    for (let y = 0; y < s; y += 32) {
      const shade = 0.88 + rand() * 0.24;
      ctx.fillStyle = `rgb(${Math.floor(104 * shade)}, ${Math.floor(82 * shade)}, ${Math.floor(54 * shade)})`;
      ctx.fillRect(0, y + 2, s, 28);
      bctx.fillStyle = '#b4b4b4';
      bctx.fillRect(0, y + 2, s, 28);
      bctx.fillStyle = '#252525';
      bctx.fillRect(0, y, s, 3);
    }

    // Steel reinforcing edge frame + diagonal brace
    ctx.strokeStyle = '#292e33';
    ctx.lineWidth = 24;
    ctx.strokeRect(12, 12, s - 24, s - 24);
    ctx.beginPath();
    ctx.moveTo(16, 16);
    ctx.lineTo(s - 16, s - 16);
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#363c42';
    ctx.stroke();

    // Bolts
    ctx.fillStyle = '#858d96';
    for (let p = 24; p < s; p += 48) {
      ctx.beginPath(); ctx.arc(12, p, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(s - 12, p, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(p, 12, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(p, s - 12, 3.5, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = 'rgba(240,180,55,0.85)';
    ctx.font = 'bold 26px "Chakra Petch", sans-serif';
    ctx.fillText('ORDNANCE', 58, 128);
    ctx.fillStyle = 'rgba(230,225,215,0.6)';
    ctx.font = 'bold 14px monospace';
    ctx.fillText('CLASS 1.4', 82, 150);

    addGrimeBlotches(ctx, s, s, 602, 12, '#1c1812', 36, 0.25);

    return {
      map: makeTexture(c, { srgb: true }),
      bumpMap: makeTexture(bc, { srgb: false })
    };
  }

  function buildTireTreadTexture() {
    const w = 128;
    const h = 256;
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    const bc = createCanvas(w, h);
    const bctx = bc.getContext('2d');

    ctx.fillStyle = '#181a1d';
    ctx.fillRect(0, 0, w, h);
    bctx.fillStyle = '#222';
    bctx.fillRect(0, 0, w, h);

    // Aggressive off-road/combat chevron tread blocks
    ctx.fillStyle = '#2b2e33';
    bctx.fillStyle = '#ececec';
    for (let y = 0; y < h; y += 22) {
      // Left lugs
      ctx.fillRect(6, y + 2, 34, 13);
      ctx.fillRect(46, y + 8, 14, 13);
      bctx.fillRect(6, y + 2, 34, 13);
      bctx.fillRect(46, y + 8, 14, 13);
      // Right lugs (staggered)
      ctx.fillRect(68, y + 2, 14, 13);
      ctx.fillRect(88, y + 8, 34, 13);
      bctx.fillRect(68, y + 2, 14, 13);
      bctx.fillRect(88, y + 8, 34, 13);
    }

    return {
      map: makeTexture(c, { repeatX: 1, repeatY: 2, srgb: true }),
      bumpMap: makeTexture(bc, { repeatX: 1, repeatY: 2, srgb: false })
    };
  }

  function buildCarbonTexture() {
    const s = 64;
    const c = createCanvas(s, s);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#16191f';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 8) {
      for (let x = 0; x < s; x += 8) {
        const even = ((x + y) / 8) % 2 === 0;
        const g = ctx.createLinearGradient(x, y, x + 8, y + 8);
        if (even) {
          g.addColorStop(0, '#2a2f38');
          g.addColorStop(1, '#12151a');
        } else {
          g.addColorStop(0, '#13161b');
          g.addColorStop(1, '#262b33');
        }
        ctx.fillStyle = g;
        ctx.fillRect(x, y, 8, 8);
      }
    }
    return makeTexture(c, { repeatX: 6, repeatY: 6, srgb: true });
  }

  function buildRustMetalTexture() {
    const s = 256;
    const c = createCanvas(s, s);
    const ctx = c.getContext('2d');
    paintNoise(ctx, s, s, 701, [70, 74, 78], [28, 28, 28], 8);
    addGrimeBlotches(ctx, s, s, 702, 24, '#6d391c', 48, 0.45);
    addGrimeBlotches(ctx, s, s, 703, 18, '#232629', 42, 0.4);
    const bc = createCanvas(s, s);
    const bctx = bc.getContext('2d');
    paintNoise(bctx, s, s, 704, [130, 130, 130], [75, 75, 75], 6);
    return {
      map: makeTexture(c, { repeatX: 2, repeatY: 2, srgb: true }),
      bumpMap: makeTexture(bc, { repeatX: 2, repeatY: 2, srgb: false })
    };
  }

  function buildHazardPadTexture(colorHex) {
    const s = 256;
    const c = createCanvas(s, s);
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, s, s);
    const cx = s / 2;
    const cy = s / 2;
    const g = ctx.createRadialGradient(cx, cy, 12, cx, cy, 120);
    g.addColorStop(0, colorHex);
    g.addColorStop(0.55, 'rgba(20,26,32,0.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 120, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 98, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([18, 12]);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 80, 0, Math.PI * 2);
    ctx.stroke();

    return makeTexture(c, { srgb: true });
  }

  // Particle Sprites: soft multi-puff billowing smoke / pollution / fireball / spark / ring / skidmark
  function buildSmokeSprite(seed = 801) {
    const s = 128;
    const c = createCanvas(s, s);
    const ctx = c.getContext('2d');
    const rand = mulberry32(seed);
    ctx.clearRect(0, 0, s, s);
    for (let i = 0; i < 16; i++) {
      const a = rand() * Math.PI * 2;
      const dist = rand() * 24;
      const x = s / 2 + Math.cos(a) * dist;
      const y = s / 2 + Math.sin(a) * dist;
      const r = 24 + rand() * 26;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.46)');
      g.addColorStop(0.55, 'rgba(225,222,216,0.22)');
      g.addColorStop(1, 'rgba(180,178,174,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function buildFireballSprite() {
    const s = 128;
    const c = createCanvas(s, s);
    const ctx = c.getContext('2d');
    const rand = mulberry32(805);
    ctx.clearRect(0, 0, s, s);
    for (let i = 0; i < 12; i++) {
      const a = rand() * Math.PI * 2;
      const d = rand() * 18;
      const x = s / 2 + Math.cos(a) * d;
      const y = s / 2 + Math.sin(a) * d;
      const r = 22 + rand() * 26;
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      g.addColorStop(0, 'rgba(255,250,210,0.92)');
      g.addColorStop(0.28, 'rgba(255,168,45,0.78)');
      g.addColorStop(0.65, 'rgba(220,58,16,0.34)');
      g.addColorStop(1, 'rgba(60,12,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function buildSparkSprite() {
    const s = 64;
    const c = createCanvas(s, s);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,240,1)');
    g.addColorStop(0.22, 'rgba(255,220,120,0.95)');
    g.addColorStop(0.55, 'rgba(255,120,20,0.45)');
    g.addColorStop(1, 'rgba(255,80,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function buildMuzzleFlashSprite() {
    const s = 128;
    const c = createCanvas(s, s);
    const ctx = c.getContext('2d');
    const cx = s / 2;
    const cy = s / 2;
    ctx.clearRect(0, 0, s, s);
    // Spiky starburst flash
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      const len = i % 2 === 0 ? 58 : 36;
      const g = ctx.createLinearGradient(0, 0, 0, -len);
      g.addColorStop(0, 'rgba(255,255,220,0.95)');
      g.addColorStop(0.4, 'rgba(255,175,45,0.65)');
      g.addColorStop(1, 'rgba(255,80,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(0, -len);
      ctx.lineTo(8, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 26);
    core.addColorStop(0, 'rgba(255,255,255,1)');
    core.addColorStop(1, 'rgba(255,200,80,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, Math.PI * 2);
    ctx.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function buildShockwaveRing() {
    const s = 256;
    const c = createCanvas(s, s);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(s / 2, s / 2, 72, s / 2, s / 2, 126);
    g.addColorStop(0, 'rgba(255,200,110,0)');
    g.addColorStop(0.45, 'rgba(255,215,130,0.75)');
    g.addColorStop(0.75, 'rgba(255,140,45,0.45)');
    g.addColorStop(1, 'rgba(255,90,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, 126, 0, Math.PI * 2);
    ctx.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function buildSkidmarkTexture() {
    const w = 64;
    const h = 64;
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    const rand = mulberry32(909);

    // Ribbed twin rubber tire mark with rough streaks
    const ribs = [
      { x: 6, width: 14 },
      { x: 25, width: 14 },
      { x: 44, width: 14 }
    ];
    ribs.forEach((r) => {
      ctx.fillStyle = 'rgba(10,10,12,0.88)';
      ctx.fillRect(r.x, 0, r.width, h);
      for (let i = 0; i < 24; i++) {
        ctx.fillStyle = `rgba(0,0,0,${0.3 + rand() * 0.5})`;
        ctx.fillRect(r.x + rand() * (r.width - 2), rand() * h, 2, 6 + rand() * 14);
      }
    });
    // Feather outer edges
    const fadeL = ctx.createLinearGradient(0, 0, 8, 0);
    fadeL.addColorStop(0, 'rgba(10,10,12,0)');
    fadeL.addColorStop(1, 'rgba(10,10,12,0.4)');
    ctx.fillStyle = fadeL;
    ctx.fillRect(0, 0, 8, h);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  function buildPaintFlakeBump() {
    const s = 128;
    const c = createCanvas(s, s);
    const ctx = c.getContext('2d');
    paintNoise(ctx, s, s, 950, [128, 128, 128], [26, 26, 26], 1);
    return makeTexture(c, { repeatX: 6, repeatY: 6, srgb: false });
  }

  function createAll(renderer) {
    return {
      envMap: buildIndustrialEnv(renderer),
      concrete: buildConcreteYard(),
      asphalt: buildAsphaltRoad(),
      containers: [
        buildContainerTexture('#7c2d23', '#f5a623', 'IND-07', 311),
        buildContainerTexture('#26415c', '#e8edf2', 'PORT-42', 312),
        buildContainerTexture('#3e4c36', '#f2be42', 'MIL-09', 313),
        buildContainerTexture('#916326', '#1e2024', 'HAZ-88', 314)
      ],
      warehouseWall: buildBuildingWall(320, 'BAY 01'),
      factoryWall: buildBuildingWall(340, 'SEC 04'),
      rampPlate: buildDiamondPlate(),
      barrier: buildBarrierTexture(),
      crate: buildCrateTexture(),
      tireTread: buildTireTreadTexture(),
      carbon: buildCarbonTexture(),
      rustMetal: buildRustMetalTexture(),
      paintFlakeBump: buildPaintFlakeBump(),
      smoke: buildSmokeSprite(801),
      pollution: buildSmokeSprite(817),
      fireball: buildFireballSprite(),
      spark: buildSparkSprite(),
      muzzleFlash: buildMuzzleFlashSprite(),
      shockwave: buildShockwaveRing(),
      skidmark: buildSkidmarkTexture(),
      padTextures: {
        health: buildHazardPadTexture('#22c55e'),
        speed: buildHazardPadTexture('#f59e0b'),
        shield: buildHazardPadTexture('#38bdf8'),
        damage: buildHazardPadTexture('#ef4444'),
        rapid: buildHazardPadTexture('#facc15')
      }
    };
  }

  global.IDTextures = { createAll };
})(window);
