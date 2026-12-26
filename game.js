/* ============================================================================
 * IRON DOMINION — Core 3D Engine, Physics, Combat, VFX, Skidmarks & State
 * Connects textures.js, audio.js, vehicles.js, arena.js, and network.js.
 * ============================================================================ */

(function () {
  'use strict';

  const STORAGE_KEY = 'iron_dominion_settings_v1';

  const WEAPON_DEFS = {
    mg: {
      id: 'mg', label: 'MG', cooldown: 0.095, speed: 155, damage: 28,
      magSize: 40, reloadTime: 1.45, range: 170, spread: 0.018, splash: 0, color: 0xffd166
    },
    rocket: {
      id: 'rocket', label: 'ROCKET', cooldown: 1.35, speed: 78, damage: 175,
      magSize: 0, reloadTime: 0, range: 210, spread: 0.008, splash: 11.5, color: 0xff6b2b
    },
    energy: {
      id: 'energy', label: 'ENERGY', cooldown: 1.15, speed: 130, damage: 135,
      magSize: 0, reloadTime: 0, range: 195, spread: 0.005, splash: 3.5, color: 0x38bdf8
    },
    mine: {
      id: 'mine', label: 'MINE', cooldown: 0.9, speed: 0, damage: 210,
      magSize: 3, reloadTime: 0, range: 0, spread: 0, splash: 10.5, color: 0xef4444
    }
  };

  const DEFAULT_SETTINGS = {
    callsign: 'PILOT-' + Math.floor(100 + Math.random() * 899),
    vehicleId: 'muscle',
    paintHex: '#b91c1c',
    graphics: (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) ? 'MEDIUM' : 'HIGH',
    showFps: false,
    sfxVol: 0.78,
    musicVol: 0.35,
    camDist: 10.5,
    camSens: 1.0,
    ctrlSens: 1.0,
    touchMode: 'auto',
    autoFull: true,
    net: {
      useCustomServer: false,
      host: '',
      port: 9000,
      path: '/',
      secure: true,
      turnUrl: '',
      turnUser: '',
      turnPass: ''
    }
  };

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerpAngle(a, b, t) {
    let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return a + diff * t;
  }
  function round2(n) { return Math.round(n * 100) / 100; }

  // =========================================================================
  // Pooled Tire Skidmarks (flush ribbon quads on concrete/asphalt)
  // =========================================================================
  class SkidmarkPool {
    constructor(scene, texture, maxQuads = 900) {
      this.max = maxQuads;
      this.head = 0;
      this.mesh = null;
      const positions = new Float32Array(maxQuads * 6 * 3);
      const uvs = new Float32Array(maxQuads * 6 * 2);
      const colors = new Float32Array(maxQuads * 6 * 3);
      const alphas = new Float32Array(maxQuads * 6);

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      this.positions = positions;
      this.uvs = uvs;
      this.colors = colors;
      this.geom = geom;

      const mat = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        vertexColors: true,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3
      });

      this.mesh = new THREE.Mesh(geom, mat);
      this.mesh.frustumCulled = false;
      this.mesh.renderOrder = 2;
      scene.add(this.mesh);
      this.clear();
    }

    addSegment(x1, y1, z1, x2, y2, z2, width = 0.42, intensity = 1.0) {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.08 || len > 5.0) return;

      const nx = (-dz / len) * (width * 0.5);
      const nz = (dx / len) * (width * 0.5);
      const v0 = [x1 + nx, y1 + 0.045, z1 + nz];
      const v1 = [x1 - nx, y1 + 0.045, z1 - nz];
      const v2 = [x2 - nx, y2 + 0.045, z2 - nz];
      const v3 = [x2 + nx, y2 + 0.045, z2 + nz];

      const shade = clamp(0.75 + (1 - intensity) * 0.25, 0.55, 1.0);
      const baseV = this.head * 6;
      const verts = [v0, v1, v2, v0, v2, v3];
      const tc = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];

      for (let i = 0; i < 6; i++) {
        const pi = (baseV + i) * 3;
        const ui = (baseV + i) * 2;
        this.positions[pi] = verts[i][0];
        this.positions[pi + 1] = verts[i][1];
        this.positions[pi + 2] = verts[i][2];
        this.uvs[ui] = tc[i][0];
        this.uvs[ui + 1] = tc[i][1];
        this.colors[pi] = shade;
        this.colors[pi + 1] = shade;
        this.colors[pi + 2] = shade;
      }

      this.geom.attributes.position.needsUpdate = true;
      this.geom.attributes.uv.needsUpdate = true;
      this.geom.attributes.color.needsUpdate = true;
      this.head = (this.head + 1) % this.max;
    }

    clear() {
      this.positions.fill(0);
      this.colors.fill(0.1);
      this.geom.attributes.position.needsUpdate = true;
      this.geom.attributes.color.needsUpdate = true;
      this.head = 0;
    }
  }

  // =========================================================================
  // Pooled Sprite Particle & Shockwave VFX System
  // (sparks, drift smoke, rocket pollution plumes, fireballs, muzzle flashes)
  // =========================================================================
  class ParticlePool {
    constructor(scene, textures, budget = 260) {
      this.scene = scene;
      this.textures = textures;
      this.budget = budget;
      this.items = [];
      this.shockwaves = [];

      // Pre-allocate sprite pool (zero allocations during gameplay loop)
      for (let i = 0; i < budget; i++) {
        const mat = new THREE.SpriteMaterial({
          map: textures.smoke,
          color: 0xffffff,
          transparent: true,
          opacity: 0,
          depthWrite: false
        });
        const sprite = new THREE.Sprite(mat);
        sprite.visible = false;
        scene.add(sprite);
        this.items.push({
          sprite, mat,
          active: false,
          life: 0, maxLife: 1,
          vx: 0, vy: 0, vz: 0,
          gravity: 0, drag: 0,
          startScale: 1, endScale: 2,
          startOpacity: 1,
          rotSpeed: 0,
          bounce: false
        });
      }

      // Shockwave ground rings
      for (let i = 0; i < 8; i++) {
        const mat = new THREE.MeshBasicMaterial({
          map: textures.shockwave,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.visible = false;
        scene.add(mesh);
        this.shockwaves.push({ mesh, mat, active: false, life: 0, maxLife: 0.5, maxScale: 18 });
      }

      // Dynamic explosion / muzzle flash light
      this.flashLight = new THREE.PointLight(0xff8c2b, 0, 48, 1.6);
      this.flashLight.position.set(0, -100, 0);
      scene.add(this.flashLight);
      this.flashTimer = 0;
    }

    _acquire() {
      for (let i = 0; i < this.items.length; i++) {
        if (!this.items[i].active) return this.items[i];
      }
      // Recycle oldest-feeling slot
      return this.items[Math.floor(Math.random() * this.items.length)];
    }

    emit({
      tex, color = 0xffffff, additive = false,
      x, y, z, vx = 0, vy = 0, vz = 0,
      life = 0.6, startScale = 0.6, endScale = 2.0,
      opacity = 0.8, gravity = 0, drag = 0.96, rotSpeed = 0, bounce = false
    }) {
      const p = this._acquire();
      p.active = true;
      p.life = life;
      p.maxLife = life;
      p.vx = vx; p.vy = vy; p.vz = vz;
      p.gravity = gravity;
      p.drag = drag;
      p.startScale = startScale;
      p.endScale = endScale;
      p.startOpacity = opacity;
      p.rotSpeed = rotSpeed;
      p.bounce = bounce;

      p.mat.map = tex;
      p.mat.color.setHex(color);
      p.mat.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
      p.mat.opacity = opacity;
      p.mat.rotation = Math.random() * Math.PI * 2;
      p.sprite.position.set(x, y, z);
      p.sprite.scale.set(startScale, startScale, 1);
      p.sprite.visible = true;
    }

    flash(x, y, z, color, intensity, duration) {
      this.flashLight.position.set(x, y, z);
      this.flashLight.color.setHex(color);
      this.flashLight.intensity = intensity;
      this.flashTimer = Math.max(this.flashTimer, duration);
    }

    spawnSparks(x, y, z, count = 12, color = 0xffd27a, speed = 16) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const up = 0.25 + Math.random() * 0.85;
        const spd = speed * (0.45 + Math.random() * 0.85);
        this.emit({
          tex: this.textures.spark,
          color: i % 3 === 0 ? 0xfff8d6 : color,
          additive: true,
          x, y, z,
          vx: Math.cos(a) * spd,
          vy: up * spd,
          vz: Math.sin(a) * spd,
          life: 0.18 + Math.random() * 0.26,
          startScale: 0.42 + Math.random() * 0.28,
          endScale: 0.08,
          opacity: 1.0,
          gravity: -34,
          drag: 0.94,
          bounce: true
        });
      }
    }

    spawnMuzzle(x, y, z, color = 0xffbe55, scale = 1.6) {
      this.emit({
        tex: this.textures.muzzleFlash,
        color,
        additive: true,
        x, y, z,
        life: 0.075,
        startScale: scale,
        endScale: scale * 0.45,
        opacity: 0.98
      });
      this.flash(x, y + 0.3, z, color, 4.5, 0.06);
    }

    spawnTireSmoke(x, y, z, intensity = 1) {
      this.emit({
        tex: this.textures.smoke,
        color: 0xd8dce0,
        x: x + (Math.random() - 0.5) * 0.35,
        y: y + 0.22,
        z: z + (Math.random() - 0.5) * 0.35,
        vx: (Math.random() - 0.5) * 1.4,
        vy: 1.2 + Math.random() * 1.6,
        vz: (Math.random() - 0.5) * 1.4,
        life: 0.65 + Math.random() * 0.42,
        startScale: 0.85 * intensity,
        endScale: 3.4 * intensity,
        opacity: 0.56 * clamp(intensity, 0.45, 1.0),
        gravity: 0.6,
        drag: 0.95,
        rotSpeed: (Math.random() - 0.5) * 1.2
      });
    }

    spawnPollutionPuff(x, y, z, scale = 1.0, darkness = 0x262626, life = 2.6) {
      this.emit({
        tex: this.textures.pollution,
        color: darkness,
        x: x + (Math.random() - 0.5) * 1.1 * scale,
        y: y + Math.random() * 0.5,
        z: z + (Math.random() - 0.5) * 1.1 * scale,
        vx: 1.4 + (Math.random() - 0.5) * 2.2, // subtle industrial breeze drift
        vy: 3.4 + Math.random() * 3.8,
        vz: (Math.random() - 0.5) * 2.2,
        life: life * (0.75 + Math.random() * 0.5),
        startScale: 1.4 * scale,
        endScale: 6.2 * scale,
        opacity: 0.62,
        gravity: 1.2,
        drag: 0.975,
        rotSpeed: (Math.random() - 0.5) * 0.7
      });
    }

    spawnExplosion(x, y, z, scale = 1.0) {
      // Blinding core fireball puffs
      const fireCount = Math.round(11 * scale);
      for (let i = 0; i < fireCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = (2 + Math.random() * 9) * scale;
        this.emit({
          tex: this.textures.fireball,
          color: i % 2 === 0 ? 0xffbb44 : 0xff621a,
          additive: true,
          x: x + (Math.random() - 0.5) * 1.2,
          y: y + 0.5 + Math.random() * 1.2,
          z: z + (Math.random() - 0.5) * 1.2,
          vx: Math.cos(a) * spd,
          vy: (3 + Math.random() * 9) * scale,
          vz: Math.sin(a) * spd,
          life: 0.42 + Math.random() * 0.35,
          startScale: 2.2 * scale,
          endScale: 7.4 * scale,
          opacity: 0.95,
          gravity: -2.0,
          drag: 0.91,
          rotSpeed: (Math.random() - 0.5) * 2.4
        });
      }

      // Billowing dark soot / pollution cloud rising high over the arena!
      const smokeCount = Math.round(14 * scale);
      for (let i = 0; i < smokeCount; i++) {
        const shade = i % 3 === 0 ? 0x161618 : (i % 3 === 1 ? 0x2b2927 : 0x453e38);
        this.spawnPollutionPuff(
          x + (Math.random() - 0.5) * 3.0 * scale,
          y + 0.8 + Math.random() * 1.8 * scale,
          z + (Math.random() - 0.5) * 3.0 * scale,
          1.25 * scale,
          shade,
          2.6 + Math.random() * 1.8
        );
      }

      // Metal shrapnel sparks flying outward
      this.spawnSparks(x, y + 0.8, z, Math.round(24 * scale), 0xffc660, 26 * scale);

      // Ground expanding shockwave ring
      const sw = this.shockwaves.find((s) => !s.active) || this.shockwaves[0];
      sw.active = true;
      sw.life = 0.52;
      sw.maxLife = 0.52;
      sw.maxScale = 22 * scale;
      sw.mesh.position.set(x, Math.max(0.18, y + 0.15), z);
      sw.mesh.scale.set(1, 1, 1);
      sw.mesh.visible = true;

      // Intense dynamic orange blast illumination
      this.flash(x, y + 3.2, z, 0xff7b29, 14 * scale, 0.34);
    }

    update(dt) {
      if (this.flashTimer > 0) {
        this.flashTimer -= dt;
        if (this.flashTimer <= 0) {
          this.flashLight.intensity = 0;
        } else {
          this.flashLight.intensity *= 0.84;
        }
      }

      for (let i = 0; i < this.items.length; i++) {
        const p = this.items[i];
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          p.sprite.visible = false;
          continue;
        }
        p.vy += p.gravity * dt;
        const d = Math.pow(p.drag, dt * 60);
        p.vx *= d; p.vz *= d;
        const pos = p.sprite.position;
        pos.x += p.vx * dt;
        pos.y += p.vy * dt;
        pos.z += p.vz * dt;
        if (p.bounce && pos.y < 0.08) {
          pos.y = 0.08;
          p.vy = Math.abs(p.vy) * 0.42;
          p.vx *= 0.7;
          p.vz *= 0.7;
        }

        const t = 1 - (p.life / p.maxLife);
        const s = lerp(p.startScale, p.endScale, t);
        p.sprite.scale.set(s, s, 1);
        p.mat.opacity = p.startOpacity * (1 - t * t);
        p.mat.rotation += p.rotSpeed * dt;
      }

      for (let i = 0; i < this.shockwaves.length; i++) {
        const s = this.shockwaves[i];
        if (!s.active) continue;
        s.life -= dt;
        if (s.life <= 0) {
          s.active = false;
          s.mesh.visible = false;
          continue;
        }
        const t = 1 - (s.life / s.maxLife);
        const sc = 1 + t * s.maxScale;
        s.mesh.scale.set(sc, sc, 1);
        s.mat.opacity = 0.9 * (1 - t);
      }
    }
  }

  // =========================================================================
  // Main Game Controller
  // =========================================================================
  class IronDominionGame {
    constructor() {
      this.state = 'MAIN_MENU';
      this.mode = 'FREE_COMBAT';
      this.settings = this._loadSettings();
      this.net = new window.IDNetwork.Manager();
      this.net.setConfig(this.settings.net);

      this.isMultiplayer = false;
      this.localScore = 0;
      this.oppScore = 0;
      this.totalDamageDealt = 0;
      this.oppCallsign = 'OPPONENT';
      this.oppVehicleId = 'sports';
      this.oppPaintHex = '#1d4ed8';
      this.rematchRequested = false;
      this.oppRematchRequested = false;
      this.dismissedRotate = false;

      // Simulation containers
      this.localCar = null;
      this.remoteCar = null;
      this.projectiles = [];
      this.mines = [];
      this.projIdCounter = 1;
      this.mineIdCounter = 1;
      this.inputSeq = 0;
      this.netSendAccum = 0;

      // Remote interpolation buffer
      this.remoteTarget = null;

      // Camera state
      this.camPos = new THREE.Vector3(0, 8, -16);
      this.camLook = new THREE.Vector3(0, 2, 0);
      this.camShake = 0;
      this.garageAngle = 0.55;
      this.aimYawOffset = 0;
      this.aimPitch = -0.02;
      this.mouseNdcX = 0;
      this.mouseNdcY = 0;
      this.usingPointerLock = false;

      // Inputs
      this.keys = {};
      this.mouseDown = false;
      this.touchInput = {
        active: false, steer: 0, gas: false, rev: false, drift: false,
        boost: false, fire: false, special: false, aimDx: 0, aimDy: 0
      };

      // Timing / Telemetry
      this.lastTime = performance.now();
      this.fpsAccum = 0;
      this.fpsFrames = 0;
      this.lowHpBeepTimer = 0;
      this.toastTimer = 0;
      this.hitMarkerTimer = 0;
      this.dmgIndTimer = 0;
      this.destroyedTimer = 0;
      this.pollutionColumns = []; // burning wrecks emit rising pollution smoke

      // Cached vectors (avoid per-frame GC churn)
      this._v1 = new THREE.Vector3();
      this._v2 = new THREE.Vector3();
      this._v3 = new THREE.Vector3();

      this._init();
    }

    _loadSettings() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
        const parsed = JSON.parse(raw);
        return {
          ...JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
          ...parsed,
          net: { ...DEFAULT_SETTINGS.net, ...(parsed.net || {}) }
        };
      } catch (e) {
        return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
      }
    }

    _saveSettings() {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings)); } catch (e) {}
    }

    _init() {
      this._cacheDom();
      this._setLoading(18, 'BUILDING WEBGL RENDERER...');

      try {
        this._initThree();
      } catch (err) {
        this.dom.loadingStatus.textContent = 'WEBGL ERROR: ' + (err.message || err);
        return;
      }

      this._setLoading(46, 'FORGING PBR PROCEDURAL TEXTURES...');
      setTimeout(() => {
        this.textures = window.IDTextures.createAll(this.renderer);
        this.scene.environment = this.textures.envMap;

        this._setLoading(72, 'ASSEMBLING INDUSTRIAL ARENA...');
        this.arena = window.IDArena.buildArena(this.scene, this.textures);
        this.skids = new SkidmarkPool(this.scene, this.textures.skidmark, this.settings.graphics === 'LOW' ? 350 : 950);
        this.fx = new ParticlePool(this.scene, this.textures, this.settings.graphics === 'LOW' ? 120 : 280);

        this._initProjectileMeshes();
        this._buildGaragePlatform();

        this._setLoading(92, 'CONFIGURING COMBAT RIG & AUDIO...');
        this._spawnLocalCar(0, 74, Math.PI, false);
        this._applyGraphicsSettings();
        window.IDAudio.setVolumes(this.settings.sfxVol, this.settings.musicVol);

        this._bindUI();
        this._bindInputs();
        this._bindNetwork();
        this._syncUIFromSettings();
        this._buildGarageUI();
        this._updateTouchVisibility();

        this._setLoading(100, 'READY FOR DEPLOYMENT');
        setTimeout(() => {
          this.dom.loading.style.opacity = '0';
          setTimeout(() => this.dom.loading.classList.add('hidden'), 460);
          this._setState('MAIN_MENU');
        }, 280);

        this.lastTime = performance.now();
        requestAnimationFrame((t) => this._loop(t));
      }, 30);
    }

    _setLoading(pct, text) {
      if (this.dom.loadingFill) this.dom.loadingFill.style.width = pct + '%';
      if (this.dom.loadingStatus) this.dom.loadingStatus.textContent = text;
    }

    _cacheDom() {
      const $ = (id) => document.getElementById(id);
      this.dom = {
        canvas: $('game-canvas'),
        loading: $('screen-loading'),
        loadingFill: $('loading-bar-fill'),
        loadingStatus: $('loading-status'),
        menu: $('screen-menu'),
        garage: $('screen-garage'),
        mp: $('screen-mp'),
        settings: $('screen-settings'),
        howto: $('screen-howto'),
        pause: $('screen-pause'),
        result: $('screen-result'),
        disc: $('screen-disconnected'),
        hud: $('hud-root'),
        fps: $('hud-fps'),
        touch: $('touch-controls'),
        rotateHint: $('rotate-hint'),
        vigLow: $('vignette-lowhp'),
        vigHit: $('vignette-hit'),
        vigBoost: $('vignette-boost'),
        dmgFlash: $('damage-flash'),
        toast: $('hud-toast'),
        buffs: $('hud-buffs'),
        hitMarker: $('hit-marker'),
        dmgInd: $('dmg-indicator'),
        crosshair: $('hud-crosshair'),
        mpStatusBar: $('mp-status-bar'),
        mpStatusText: $('mp-status-text'),
        hostCodeBox: $('host-code-box'),
        hostOtpDigits: $('host-otp-digits')
      };
    }

    _initThree() {
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x28323e);
      this.scene.fog = new THREE.FogExp2(0x3a3734, 0.0046);

      this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 620);

      this.renderer = new THREE.WebGLRenderer({
        canvas: this.dom.canvas,
        antialias: this.settings.graphics !== 'LOW',
        powerPreference: 'high-performance'
      });
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      if (THREE.SRGBColorSpace) this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      else if (THREE.sRGBEncoding) this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      // Industrial Golden-Hour Lighting Rig
      this.hemiLight = new THREE.HemisphereLight(0xbdd4ef, 0x3b3127, 0.65);
      this.scene.add(this.hemiLight);

      this.sunLight = new THREE.DirectionalLight(0xffdfb0, 1.55);
      this.sunLight.position.set(85, 115, -75);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.camera.near = 20;
      this.sunLight.shadow.camera.far = 360;
      const sc = 96;
      this.sunLight.shadow.camera.left = -sc;
      this.sunLight.shadow.camera.right = sc;
      this.sunLight.shadow.camera.top = sc;
      this.sunLight.shadow.camera.bottom = -sc;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.scene.add(this.sunLight);
      this.scene.add(this.sunLight.target);

      this.rimLight = new THREE.DirectionalLight(0x7cb8e8, 0.45);
      this.rimLight.position.set(-70, 48, 85);
      this.scene.add(this.rimLight);

      window.addEventListener('resize', () => this._handleResize());
      window.addEventListener('orientationchange', () => setTimeout(() => {
        this._handleResize();
        this._checkRotateHint();
      }, 150));
      document.addEventListener('fullscreenchange', () => this._handleResize());
      document.addEventListener('pointerlockchange', () => {
        this.usingPointerLock = (document.pointerLockElement === this.dom.canvas);
      });
    }

    _handleResize() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this._checkRotateHint();
    }

    _applyGraphicsSettings() {
      const g = this.settings.graphics;
      if (g === 'HIGH') {
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.set(2048, 2048);
        this.renderer.shadowMap.enabled = true;
      } else if (g === 'MEDIUM') {
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.set(1024, 1024);
        this.renderer.shadowMap.enabled = true;
      } else {
        this.renderer.setPixelRatio(1);
        this.sunLight.castShadow = false;
        this.renderer.shadowMap.enabled = false;
      }
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
      this.dom.fps.classList.toggle('hidden', !this.settings.showFps);
    }

    _buildGaragePlatform() {
      // Subtle showcase ring spotlight on center pad for Menu & Garage turntable
      this.garageRing = new THREE.Mesh(
        new THREE.RingGeometry(4.2, 4.55, 48),
        new THREE.MeshBasicMaterial({ color: 0xf5a623, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
      );
      this.garageRing.rotation.x = -Math.PI / 2;
      this.garageRing.position.set(0, 0.08, 0);
      this.scene.add(this.garageRing);
    }

    _initProjectileMeshes() {
      this.projGeoms = {
        mg: new THREE.CylinderGeometry(0.08, 0.08, 1.6, 6),
        rocket: new THREE.CylinderGeometry(0.16, 0.2, 1.35, 8),
        energy: new THREE.SphereGeometry(0.36, 10, 8)
      };
      this.projGeoms.mg.rotateX(Math.PI / 2);
      this.projGeoms.rocket.rotateX(Math.PI / 2);

      this.projMats = {
        mg: new THREE.MeshBasicMaterial({ color: 0xffe484 }),
        rocket: new THREE.MeshStandardMaterial({ color: 0x3b424c, emissive: 0xff5a1f, emissiveIntensity: 0.85, roughness: 0.4 }),
        energy: new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
      };
    }

    // -----------------------------------------------------------------------
    // Vehicle Entity Creation & Reset
    // -----------------------------------------------------------------------
    _createActor(typeId, paintHex, isLocal) {
      const model = window.IDVehicles.buildVehicle(typeId, paintHex, this.textures);
      this.scene.add(model.root);
      const spec = model.spec;
      return {
        isLocal,
        model,
        spec,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        yaw: 0, pitch: 0, roll: 0,
        visualPitch: 0, visualRoll: 0, suspOffset: 0, suspVel: 0,
        steer: 0,
        wheelSpin: 0,
        turretYaw: 0, turretPitch: 0,
        recoil: 0,
        grounded: true,
        drifting: false,
        driftIntensity: 0,
        boosting: false,
        boostFuel: 100,
        hp: spec.stats.maxHp,
        maxHp: spec.stats.maxHp,
        shieldHp: 0,
        alive: true,
        weapon: spec.defaultWeapon,
        mgAmmo: WEAPON_DEFS.mg.magSize,
        reloading: 0,
        mineAmmo: 3,
        cooldowns: { mg: 0, rocket: 0, energy: 0, mine: 0 },
        specialCd: 0,
        specialMaxCd: 14,
        buffs: { speed: 0, damage: 0, rapid: 0, shield: 0 },
        prevWheels: [null, null, null, null],
        smokeAccum: 0,
        wreckSmokeAccum: 0
      };
    }

    _spawnLocalCar(x, z, yaw, inArena = true) {
      if (this.localCar) {
        this.scene.remove(this.localCar.model.root);
      }
      this.localCar = this._createActor(this.settings.vehicleId, this.settings.paintHex, true);
      this.localCar.x = x;
      this.localCar.z = z;
      this.localCar.yaw = yaw;
      this.localCar.y = inArena ? this.arena.sampleGround(x, z, yaw).y : 0;
      this.localCar.model.root.position.set(x, this.localCar.y, z);
      this.localCar.model.root.rotation.y = yaw;
      this.localCar.model.setActiveWeapon(this.localCar.weapon);
      this._updateWeaponButtons();
    }

    _spawnRemoteCar(vehicleId, paintHex, x, z, yaw) {
      if (this.remoteCar) {
        this.scene.remove(this.remoteCar.model.root);
      }
      this.remoteCar = this._createActor(vehicleId, paintHex, false);
      this.remoteCar.x = x;
      this.remoteCar.z = z;
      this.remoteCar.yaw = yaw;
      this.remoteCar.model.root.position.set(x, 0, z);
      this.remoteCar.model.root.rotation.y = yaw;
      this.remoteTarget = { x, y: 0, z, yaw, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, steer: 0, turretYaw: 0, turretPitch: 0, boosting: false, drifting: false, braking: false, weapon: this.remoteCar.weapon };
    }

    _clearArenaEntities() {
      this.projectiles.forEach((p) => this.scene.remove(p.mesh));
      this.projectiles = [];
      this.mines.forEach((m) => this.scene.remove(m.mesh));
      this.mines = [];
      this.pollutionColumns = [];
      if (this.skids) this.skids.clear();
      this.arena.powerups.forEach((p) => {
        p.active = true;
        p.respawnTimer = 0;
        p.icon.visible = true;
        p.beam.visible = true;
      });
      this.arena.targets.forEach((t) => {
        t.alive = true;
        t.hp = t.maxHp;
        t.respawnTimer = 0;
        t.mesh.visible = true;
      });
    }

    // -----------------------------------------------------------------------
    // Fullscreen & Horizontal Orientation Lock
    // -----------------------------------------------------------------------
    async _requestAutoFullscreen() {
      if (!this.settings.autoFull) return;
      try {
        const el = document.documentElement;
        if (!document.fullscreenElement && !document.webkitFullscreenElement) {
          if (el.requestFullscreen) {
            await el.requestFullscreen({ navigationUI: 'hide' });
          } else if (el.webkitRequestFullscreen) {
            el.webkitRequestFullscreen();
          }
        }
      } catch (e) { /* gracefully ignore if browser blocks outside gesture */ }

      try {
        if (screen.orientation && screen.orientation.lock) {
          await screen.orientation.lock('landscape');
        }
      } catch (e) { /* desktop / iOS Safari silently ignores */ }

      this._checkRotateHint();
    }

    _toggleFullscreen() {
      try {
        if (document.fullscreenElement || document.webkitFullscreenElement) {
          if (document.exitFullscreen) document.exitFullscreen();
          else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        } else {
          const prev = this.settings.autoFull;
          this.settings.autoFull = true;
          this._requestAutoFullscreen();
          this.settings.autoFull = prev;
        }
      } catch (e) {}
    }

    _checkRotateHint() {
      const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
      const isPortrait = window.innerHeight > window.innerWidth;
      const show = isTouch && isPortrait && this.state === 'PLAYING' && !this.dismissedRotate;
      this.dom.rotateHint.classList.toggle('hidden', !show);
    }

    // -----------------------------------------------------------------------
    // State Machine
    // -----------------------------------------------------------------------
    _setState(next) {
      this.state = next;
      const allScreens = [
        this.dom.menu, this.dom.garage, this.dom.mp, this.dom.settings,
        this.dom.howto, this.dom.pause, this.dom.result, this.dom.disc
      ];
      allScreens.forEach((s) => s.classList.add('hidden'));

      this.dom.hud.classList.add('hidden');
      this.dom.touch.classList.add('hidden');
      this.dom.vigLow.classList.add('hidden');
      this.dom.vigBoost.classList.add('hidden');

      if (next === 'MAIN_MENU') {
        this.dom.menu.classList.remove('hidden');
        this.garageRing.visible = true;
        this._spawnLocalCar(0, 0, 0, false);
        if (this.remoteCar) { this.scene.remove(this.remoteCar.model.root); this.remoteCar = null; }
        this._clearArenaEntities();
        this.isMultiplayer = false;
        window.IDAudio.updateDrive({ active: false });
        if (document.pointerLockElement) document.exitPointerLock();
      } else if (next === 'VEHICLE_SELECTION') {
        this.dom.garage.classList.remove('hidden');
        this.garageRing.visible = true;
        this._spawnLocalCar(0, 0, 0, false);
        window.IDAudio.updateDrive({ active: false });
      } else if (next === 'MULTIPLAYER_LOBBY' || next === 'CONNECTING' || next === 'WAITING_FOR_PLAYER') {
        this.dom.mp.classList.remove('hidden');
        this.garageRing.visible = true;
        window.IDAudio.updateDrive({ active: false });
      } else if (next === 'PLAYING') {
        this.garageRing.visible = false;
        this.dom.hud.classList.remove('hidden');
        this._updateTouchVisibility();
        this._checkRotateHint();
        this._updateHUDStatic();
      } else if (next === 'PAUSED') {
        this.dom.hud.classList.remove('hidden');
        this.dom.pause.classList.remove('hidden');
        window.IDAudio.updateDrive({ active: false });
        if (document.pointerLockElement) document.exitPointerLock();
      } else if (next === 'PLAYER_DESTROYED' || next === 'MATCH_FINISHED') {
        this.dom.hud.classList.remove('hidden');
        this.dom.result.classList.remove('hidden');
        window.IDAudio.updateDrive({ active: false });
      }
    }

    _startSoloMatch() {
      window.IDAudio.init();
      window.IDAudio.playUIClick(true);
      this._requestAutoFullscreen();
      this.isMultiplayer = false;
      this.localScore = 0;
      this.oppScore = 0;
      this.totalDamageDealt = 0;
      this.dismissedRotate = false;
      this._clearArenaEntities();
      const sp = this.arena.spawnPoints[0];
      this._spawnLocalCar(sp.x, sp.z, sp.yaw, true);
      if (this.remoteCar) { this.scene.remove(this.remoteCar.model.root); this.remoteCar = null; }
      this._snapCameraBehindCar();
      this._setState('PLAYING');
      this._showToast(this.mode === 'PRACTICE' ? 'PRACTICE RANGE DEPLOYED' : 'OPEN ARENA ACTIVE');
    }

    _snapCameraBehindCar() {
      const c = this.localCar;
      if (!c) return;
      const dist = this.settings.camDist;
      this.camPos.set(c.x - Math.sin(c.yaw) * dist, c.y + 4.4, c.z - Math.cos(c.yaw) * dist);
      this.camLook.set(c.x, c.y + 1.8, c.z);
    }

    _updateHUDStatic() {
      document.getElementById('hud-my-name').textContent = this.settings.callsign;
      document.getElementById('hud-opp-name').textContent = this.isMultiplayer ? this.oppCallsign : 'RANGE DRUMS';
      document.getElementById('hud-mode-label').textContent =
        this.mode === 'SURVIVAL_COMBAT' ? 'SURVIVAL DUEL' :
        (this.mode === 'PRACTICE' ? 'PRACTICE RANGE' : 'FREE COMBAT');
      document.getElementById('hud-special-name').textContent =
        this.localCar ? this.localCar.spec.specialName.split(' ')[0] : 'SPECIAL';
      const chip = document.getElementById('hud-room-chip');
      if (this.isMultiplayer && this.net.roomCode) {
        chip.textContent = '#' + this.net.roomCode;
        chip.classList.remove('hidden');
      } else {
        chip.classList.add('hidden');
      }
      document.getElementById('hud-conn-label').textContent = this.isMultiplayer ? (this.net.pingMs ? this.net.pingMs + 'ms' : 'P2P') : 'LOCAL';
    }

    _updateTouchVisibility() {
      const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
      const show = this.state === 'PLAYING' && (this.settings.touchMode === 'on' || (this.settings.touchMode === 'auto' && isTouch));
      this.dom.touch.classList.toggle('hidden', !show);
    }

    _showToast(text, duration = 2.1) {
      this.dom.toast.textContent = text;
      this.dom.toast.classList.remove('hidden');
      this.toastTimer = duration;
    }

    // -----------------------------------------------------------------------
    // PeerJS Multiplayer Integration (Authoritative Host + Smooth Guest)
    // -----------------------------------------------------------------------
    _setMpStatus(text, kind = 'idle') {
      this.dom.mpStatusText.textContent = text;
      this.dom.mpStatusBar.className = 'mp-status-bar ' + kind;
    }

    _bindNetwork() {
      this.net.setHandlers({
        onStatus: (msg, kind) => {
          this._setMpStatus(msg, kind);
        },
        onRoomReady: (code) => {
          this.dom.hostCodeBox.classList.remove('hidden');
          const spans = this.dom.hostOtpDigits.querySelectorAll('span');
          for (let i = 0; i < 6; i++) {
            spans[i].textContent = code[i] || '-';
          }
          document.getElementById('btn-create-room').classList.add('hidden');
          this._setState('WAITING_FOR_PLAYER');
        },
        onConnected: (role, code) => {
          this.isMultiplayer = true;
          this._setMpStatus(`Connected to room ${code}! Syncing vehicles...`, 'connected');
          if (role === 'guest') {
            this.net.send({
              type: 'HELLO',
              name: this.settings.callsign,
              vehicleId: this.settings.vehicleId,
              paintHex: this.settings.paintHex
            });
          }
        },
        onMessage: (msg) => this._handleNetMessage(msg),
        onPing: (ms) => {
          if (this.isMultiplayer) {
            document.getElementById('hud-conn-label').textContent = ms + 'ms';
          }
        },
        onDisconnected: (reason) => {
          this.isMultiplayer = false;
          this.rematchRequested = false;
          this.oppRematchRequested = false;
          if (this.state === 'PLAYING' || this.state === 'PAUSED' || this.state === 'PLAYER_DESTROYED' || this.state === 'MATCH_FINISHED' || this.state === 'WAITING_FOR_PLAYER' || this.state === 'CONNECTING') {
            document.getElementById('disc-reason').textContent = reason || 'Opponent disconnected.';
            this._setState('MAIN_MENU');
            this.dom.menu.classList.add('hidden');
            this.dom.disc.classList.remove('hidden');
          } else {
            this._setMpStatus(reason || 'Disconnected', 'error');
          }
        },
        onError: (msg) => {
          this._setMpStatus(msg, 'error');
          window.IDAudio.playUIClick(false);
        }
      });
    }

    _handleNetMessage(msg) {
      switch (msg.type) {
        case 'HELLO': {
          if (!this.net.isHost()) return;
          this.oppCallsign = String(msg.name || 'OPPONENT').slice(0, 14);
          this.oppVehicleId = window.IDVehicles.SPECS[msg.vehicleId] ? msg.vehicleId : 'muscle';
          this.oppPaintHex = msg.paintHex || '#1d4ed8';
          this.mode = document.getElementById('mp-mode').value || 'FREE_COMBAT';
          this.net.send({
            type: 'WELCOME',
            name: this.settings.callsign,
            vehicleId: this.settings.vehicleId,
            paintHex: this.settings.paintHex,
            mode: this.mode,
            roomCode: this.net.roomCode
          });
          // Launch both peers simultaneously!
          const hostSpawn = this.arena.spawnPoints[0];
          const guestSpawn = this.arena.spawnPoints[1];
          this.localScore = 0;
          this.oppScore = 0;
          this.totalDamageDealt = 0;
          this.net.send({
            type: 'START_MATCH',
            mode: this.mode,
            hostSpawn,
            guestSpawn,
            hostScore: 0,
            guestScore: 0
          });
          this._beginOnlineMatch(hostSpawn, guestSpawn);
          break;
        }
        case 'WELCOME': {
          this.oppCallsign = String(msg.name || 'HOST').slice(0, 14);
          this.oppVehicleId = window.IDVehicles.SPECS[msg.vehicleId] ? msg.vehicleId : 'muscle';
          this.oppPaintHex = msg.paintHex || '#b91c1c';
          this.mode = msg.mode || 'FREE_COMBAT';
          break;
        }
        case 'START_MATCH': {
          this.mode = msg.mode || 'FREE_COMBAT';
          this.localScore = msg.guestScore || 0;
          this.oppScore = msg.hostScore || 0;
          this.totalDamageDealt = 0;
          this._beginOnlineMatch(msg.guestSpawn, msg.hostSpawn);
          break;
        }
        case 'INPUT': {
          if (!this.net.isHost() || !this.remoteCar) return;
          this.remoteTarget = msg;
          break;
        }
        case 'STATE': {
          if (this.net.isHost() || !this.localCar || !this.remoteCar) return;
          // Host position for enemy car (smooth interpolation target)
          if (msg.h) this.remoteTarget = msg.h;
          // Authoritative health/shield/buffs for guest car
          if (msg.g) {
            this.localCar.hp = msg.g.hp;
            this.localCar.shieldHp = msg.g.sh;
            this.localCar.alive = msg.g.al;
          }
          // Powerup active mask sync
          if (Array.isArray(msg.pm)) {
            msg.pm.forEach((act, idx) => {
              const p = this.arena.powerups[idx];
              if (p) {
                p.active = Boolean(act);
                p.icon.visible = p.active;
                p.beam.visible = p.active;
              }
            });
          }
          break;
        }
        case 'FIRE': {
          // Guest wants to shoot -> Host validates and broadcasts
          if (!this.net.isHost() || !this.remoteCar || !this.remoteCar.alive) return;
          const id = this.projIdCounter++;
          const w = WEAPON_DEFS[msg.weapon] ? msg.weapon : 'mg';
          if (w === 'mine') {
            this._spawnMine(id, 'guest', msg.ox, msg.oy, msg.oz);
            this.net.send({ type: 'MINE_SPAWN', id, owner: 'guest', x: msg.ox, y: msg.oy, z: msg.oz });
          } else {
            this._spawnProjectile(id, 'guest', w, msg.ox, msg.oy, msg.oz, msg.dx, msg.dy, msg.dz);
            this.net.send({ type: 'FIRE_EVENT', owner: 'guest', weapon: w, id, ox: msg.ox, oy: msg.oy, oz: msg.oz, dx: msg.dx, dy: msg.dy, dz: msg.dz });
          }
          break;
        }
        case 'FIRE_EVENT': {
          if (msg.owner === 'guest') return; // guest already predicted visually on fire
          this._spawnProjectile(msg.id, msg.owner, msg.weapon, msg.ox, msg.oy, msg.oz, msg.dx, msg.dy, msg.dz);
          this._playWeaponSound(msg.weapon);
          this.fx.spawnMuzzle(msg.ox, msg.oy, msg.oz, WEAPON_DEFS[msg.weapon].color, msg.weapon === 'rocket' ? 2.4 : 1.5);
          break;
        }
        case 'MINE_SPAWN': {
          this._spawnMine(msg.id, msg.owner, msg.x, msg.y, msg.z);
          window.IDAudio.playMineDeploy();
          break;
        }
        case 'MINE_BOOM': {
          const idx = this.mines.findIndex((m) => m.id === msg.id);
          if (idx >= 0) {
            this.scene.remove(this.mines[idx].mesh);
            this.mines.splice(idx, 1);
          }
          this._triggerExplosionVisual(msg.x, msg.y, msg.z, 1.35);
          break;
        }
        case 'HIT_EVENT': {
          const isMe = (msg.target === 'guest' && !this.net.isHost()) || (msg.target === 'host' && this.net.isHost());
          this.fx.spawnSparks(msg.hx, msg.hy, msg.hz, msg.weapon === 'rocket' ? 22 : 12, msg.weapon === 'energy' ? 0x7dd3fc : 0xffd27a, 18);
          if (isMe) {
            this.localCar.hp = msg.hp;
            this.localCar.shieldHp = msg.shieldHp;
            this.camShake = Math.max(this.camShake, msg.weapon === 'rocket' ? 0.65 : 0.24);
            this.dmgIndTimer = 0.45;
            this.dom.dmgFlash.style.opacity = '0.85';
            setTimeout(() => { this.dom.dmgFlash.style.opacity = '0'; }, 90);
            window.IDAudio.playImpact(0.7);
          } else {
            this.remoteCar.hp = msg.hp;
            this.remoteCar.shieldHp = msg.shieldHp;
            this.totalDamageDealt += msg.dmg || 0;
            this.hitMarkerTimer = 0.16;
            window.IDAudio.playHitMarker();
          }
          break;
        }
        case 'EXPLOSION': {
          this._triggerExplosionVisual(msg.x, msg.y, msg.z, msg.weapon === 'mine' ? 1.35 : 1.15);
          break;
        }
        case 'POWERUP_TAKE': {
          const pad = this.arena.powerups[msg.padId];
          if (pad) {
            pad.active = false;
            pad.icon.visible = false;
            pad.beam.visible = false;
            const isMe = (msg.who === 'guest' && !this.net.isHost()) || (msg.who === 'host' && this.net.isHost());
            if (isMe) {
              this._applyPowerupBuff(this.localCar, msg.type);
              this._showToast(pad.def.label);
              window.IDAudio.playPowerUp();
            }
          }
          break;
        }
        case 'DESTROYED': {
          this.localScore = this.net.isHost() ? msg.hostKills : msg.guestKills;
          this.oppScore = this.net.isHost() ? msg.guestKills : msg.hostKills;
          const victimIsMe = (msg.victim === 'guest' && !this.net.isHost()) || (msg.victim === 'host' && this.net.isHost());
          const victimCar = victimIsMe ? this.localCar : this.remoteCar;
          if (victimCar) this._destroyCarVisual(victimCar);
          if (msg.mode === 'SURVIVAL_COMBAT') {
            this._showResultScreen(!victimIsMe);
          } else {
            this._showToast(victimIsMe ? 'CHASSIS DESTROYED — RESPAWNING...' : 'ENEMY ELIMINATED +1');
          }
          break;
        }
        case 'RESPAWN': {
          const isMe = (msg.who === 'guest' && !this.net.isHost()) || (msg.who === 'host' && this.net.isHost());
          const car = isMe ? this.localCar : this.remoteCar;
          if (car) {
            this._respawnActor(car, msg.x, msg.z, msg.yaw);
            if (isMe) this._snapCameraBehindCar();
          }
          break;
        }
        case 'REMATCH_REQ': {
          this.oppRematchRequested = true;
          this._showToast('OPPONENT READY FOR REMATCH');
          if (this.net.isHost() && this.rematchRequested) {
            this._hostTriggerRematch();
          }
          break;
        }
        case 'REMATCH_GO': {
          this.rematchRequested = false;
          this.oppRematchRequested = false;
          this._clearArenaEntities();
          if (this.net.isHost()) {
            this._respawnActor(this.localCar, msg.hostSpawn.x, msg.hostSpawn.z, msg.hostSpawn.yaw);
            this._respawnActor(this.remoteCar, msg.guestSpawn.x, msg.guestSpawn.z, msg.guestSpawn.yaw);
          } else {
            this._respawnActor(this.localCar, msg.guestSpawn.x, msg.guestSpawn.z, msg.guestSpawn.yaw);
            this._respawnActor(this.remoteCar, msg.hostSpawn.x, msg.hostSpawn.z, msg.hostSpawn.yaw);
          }
          this._snapCameraBehindCar();
          this._setState('PLAYING');
          this._showToast('REMATCH STARTED');
          break;
        }
      }
    }

    _beginOnlineMatch(mySpawn, oppSpawn) {
      window.IDAudio.init();
      this._requestAutoFullscreen();
      this.dismissedRotate = false;
      this.rematchRequested = false;
      this.oppRematchRequested = false;
      this._clearArenaEntities();
      this._spawnLocalCar(mySpawn.x, mySpawn.z, mySpawn.yaw, true);
      this._spawnRemoteCar(this.oppVehicleId, this.oppPaintHex, oppSpawn.x, oppSpawn.z, oppSpawn.yaw);
      this._snapCameraBehindCar();
      this._setState('PLAYING');
      this._showToast(`FIGHT! VS ${this.oppCallsign}`);
    }

    _hostTriggerRematch() {
      const hs = this.arena.spawnPoints[0];
      const gs = this.arena.spawnPoints[1];
      this.rematchRequested = false;
      this.oppRematchRequested = false;
      this._clearArenaEntities();
      this._respawnActor(this.localCar, hs.x, hs.z, hs.yaw);
      this._respawnActor(this.remoteCar, gs.x, gs.z, gs.yaw);
      this.net.send({ type: 'REMATCH_GO', hostSpawn: hs, guestSpawn: gs });
      this._snapCameraBehindCar();
      this._setState('PLAYING');
      this._showToast('REMATCH STARTED');
    }

    _respawnActor(car, x, z, yaw) {
      car.x = x; car.z = z; car.yaw = yaw;
      car.y = this.arena.sampleGround(x, z, yaw).y;
      car.vx = 0; car.vy = 0; car.vz = 0;
      car.pitch = 0; car.roll = 0;
      car.hp = car.maxHp;
      car.shieldHp = 0;
      car.boostFuel = 100;
      car.alive = true;
      car.mgAmmo = WEAPON_DEFS.mg.magSize;
      car.mineAmmo = 3;
      car.buffs = { speed: 0, damage: 0, rapid: 0, shield: 0 };
      car.model.bodyPivot.rotation.set(0, 0, 0);
      car.model.root.position.set(x, car.y, z);
      car.model.root.rotation.y = yaw;
      car.model.setPaint(car.isLocal ? this.settings.paintHex : this.oppPaintHex);
    }

    // -----------------------------------------------------------------------
    // Combat: Weapons, Projectiles, Mines, Explosions, Specials
    // -----------------------------------------------------------------------
    _playWeaponSound(weapon) {
      if (weapon === 'mg') window.IDAudio.playMachineGun();
      else if (weapon === 'rocket') window.IDAudio.playRocketLaunch();
      else if (weapon === 'energy') window.IDAudio.playEnergyCannon();
      else if (weapon === 'mine') window.IDAudio.playMineDeploy();
    }

    _selectWeapon(wKey) {
      if (!this.localCar || !WEAPON_DEFS[wKey]) return;
      this.localCar.weapon = wKey;
      this.localCar.model.setActiveWeapon(wKey);
      this._updateWeaponButtons();
      window.IDAudio.playUIClick(false);
    }

    _updateWeaponButtons() {
      if (!this.localCar) return;
      document.querySelectorAll('.weapon-slot').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.weapon === this.localCar.weapon);
      });
    }

    _tryFire() {
      const car = this.localCar;
      if (!car || !car.alive || this.state !== 'PLAYING') return;
      const wKey = car.weapon;
      const def = WEAPON_DEFS[wKey];
      if (!def || car.cooldowns[wKey] > 0 || car.reloading > 0) return;

      if (wKey === 'mg') {
        if (car.mgAmmo <= 0) {
          this._startReload();
          return;
        }
        car.mgAmmo--;
      } else if (wKey === 'mine') {
        if (car.mineAmmo <= 0) {
          this._showToast('NO MINES REMAINING', 1.1);
          car.cooldowns.mine = 0.5;
          return;
        }
        car.mineAmmo--;
      }

      const rapidMult = car.buffs.rapid > 0 ? 0.55 : 1.0;
      car.cooldowns[wKey] = def.cooldown * rapidMult;

      if (wKey === 'mine') {
        const dropX = car.x - Math.sin(car.yaw) * 3.1;
        const dropZ = car.z - Math.cos(car.yaw) * 3.1;
        const dropY = this.arena.sampleGround(dropX, dropZ, 0).y + 0.14;
        window.IDAudio.playMineDeploy();
        if (this.isMultiplayer) {
          if (this.net.isHost()) {
            const id = this.mineIdCounter++;
            this._spawnMine(id, 'host', dropX, dropY, dropZ);
            this.net.send({ type: 'MINE_SPAWN', id, owner: 'host', x: dropX, y: dropY, z: dropZ });
          } else {
            this.net.send({ type: 'FIRE', weapon: 'mine', ox: dropX, oy: dropY, oz: dropZ, dx: 0, dy: 0, dz: 0 });
          }
        } else {
          this._spawnMine(this.mineIdCounter++, 'host', dropX, dropY, dropZ);
        }
        this._showToast('MINE ARMED', 0.9);
        return;
      }

      // Compute exact muzzle position & turret forward vector
      const muzzle = car.model.getMuzzleWorldPos(this._v1);
      const totalYaw = car.yaw + car.turretYaw;
      const dx = Math.sin(totalYaw) + (Math.random() - 0.5) * def.spread;
      const dy = Math.sin(car.turretPitch) + (Math.random() - 0.5) * def.spread * 0.5;
      const dz = Math.cos(totalYaw) + (Math.random() - 0.5) * def.spread;
      const len = Math.hypot(dx, dy, dz) || 1;
      const nx = dx / len, ny = dy / len, nz = dz / len;

      car.recoil = wKey === 'rocket' ? 0.28 : (wKey === 'energy' ? 0.22 : 0.11);
      this.camShake = Math.max(this.camShake, wKey === 'rocket' ? 0.22 : (wKey === 'energy' ? 0.14 : 0.04));
      this._playWeaponSound(wKey);
      this.fx.spawnMuzzle(muzzle.x, muzzle.y, muzzle.z, def.color, wKey === 'rocket' ? 2.5 : (wKey === 'energy' ? 2.1 : 1.4));
      // Little gun barrel puff + brass/hot spark flash right at muzzle
      if (wKey === 'mg') {
        this.fx.spawnSparks(muzzle.x, muzzle.y, muzzle.z, 3, 0xffe484, 10);
      } else if (wKey === 'rocket') {
        this.fx.spawnPollutionPuff(muzzle.x - nx * 1.4, muzzle.y, muzzle.z - nz * 1.4, 0.55, 0xc8c8c8, 0.9);
      }

      if (this.isMultiplayer) {
        if (this.net.isHost()) {
          const id = this.projIdCounter++;
          this._spawnProjectile(id, 'host', wKey, muzzle.x, muzzle.y, muzzle.z, nx, ny, nz);
          this.net.send({ type: 'FIRE_EVENT', owner: 'host', weapon: wKey, id, ox: muzzle.x, oy: muzzle.y, oz: muzzle.z, dx: nx, dy: ny, dz: nz });
        } else {
          // Guest spawns visual tracer immediately for responsive feel & asks host to validate hit
          this._spawnProjectile(this.projIdCounter++, 'guest', wKey, muzzle.x, muzzle.y, muzzle.z, nx, ny, nz);
          this.net.send({ type: 'FIRE', weapon: wKey, ox: muzzle.x, oy: muzzle.y, oz: muzzle.z, dx: nx, dy: ny, dz: nz });
        }
      } else {
        this._spawnProjectile(this.projIdCounter++, 'host', wKey, muzzle.x, muzzle.y, muzzle.z, nx, ny, nz);
      }
    }

    _startReload() {
      const car = this.localCar;
      if (!car || car.reloading > 0 || car.mgAmmo === WEAPON_DEFS.mg.magSize) return;
      car.reloading = WEAPON_DEFS.mg.reloadTime;
      window.IDAudio.playReload();
      this._showToast('RELOADING...', 1.1);
    }

    _triggerSpecial() {
      const car = this.localCar;
      if (!car || !car.alive || car.specialCd > 0 || this.state !== 'PLAYING') return;
      car.specialCd = car.specialMaxCd;
      window.IDAudio.playPowerUp();

      if (car.spec.id === 'muscle' || car.spec.id === 'supercar') {
        car.boostFuel = 100;
        car.buffs.speed = Math.max(car.buffs.speed, 4.5);
        car.buffs.rapid = Math.max(car.buffs.rapid, 4.5);
        this._showToast(car.spec.specialName);
      } else if (car.spec.id === 'sports') {
        car.mineAmmo = Math.min(5, car.mineAmmo + 2);
        this._showToast('SHOCK MINES RESUPPLIED');
        const oldW = car.weapon;
        car.weapon = 'mine';
        car.cooldowns.mine = 0;
        this._tryFire();
        car.weapon = oldW;
      } else if (car.spec.id === 'tank') {
        car.shieldHp = 350;
        car.buffs.shield = Math.max(car.buffs.shield, 5.5);
        this._showToast('AEGIS ARMOR ONLINE');
      } else if (car.spec.id === 'suv') {
        car.hp = Math.min(car.maxHp, car.hp + 320);
        this._showToast('FIELD REPAIR +320 HP');
      }
    }

    _spawnProjectile(id, owner, weapon, ox, oy, oz, dx, dy, dz) {
      const def = WEAPON_DEFS[weapon] || WEAPON_DEFS.mg;
      const mesh = new THREE.Mesh(this.projGeoms[weapon] || this.projGeoms.mg, this.projMats[weapon] || this.projMats.mg);
      mesh.position.set(ox, oy, oz);
      mesh.lookAt(ox + dx, oy + dy, oz + dz);
      this.scene.add(mesh);

      this.projectiles.push({
        id, owner, weapon, def, mesh,
        x: ox, y: oy, z: oz,
        dx, dy, dz,
        speed: def.speed,
        dist: 0,
        trailTimer: 0
      });
    }

    _spawnMine(id, owner, x, y, z) {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.68, 0.82, 0.24, 12),
        new THREE.MeshStandardMaterial({ color: 0x262b32, roughness: 0.45, metalness: 0.78 })
      );
      const light = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xef4444 })
      );
      light.position.y = 0.16;
      g.add(body, light);
      this.scene.add(g);
      this.mines.push({ id, owner, mesh: g, light, x, y, z, age: 0, life: 30, armed: false });
    }

    _triggerExplosionVisual(x, y, z, scale = 1.0) {
      this.fx.spawnExplosion(x, y, z, scale);
      window.IDAudio.playExplosion(scale);
      if (this.localCar) {
        const d = Math.hypot(this.localCar.x - x, this.localCar.z - z);
        if (d < 55) {
          this.camShake = Math.max(this.camShake, (1 - d / 55) * 0.9 * scale);
        }
      }
    }

    _destroyCarVisual(car) {
      car.alive = false;
      this._triggerExplosionVisual(car.x, car.y + 1.0, car.z, 1.65);
      car.model.setPaint('#1d1e20'); // charred scorched hull
      car.model.bodyPivot.rotation.z = 0.22;
      car.model.bodyPivot.rotation.x = -0.1;
      // Add persistent dark pollution smoke column over wreck site
      this.pollutionColumns.push({ x: car.x, y: car.y + 1.2, z: car.z, life: 11.0, acc: 0 });
    }

    _applyPowerupBuff(car, type) {
      if (type === 'health') car.hp = Math.min(car.maxHp, car.hp + 350);
      else if (type === 'speed') car.buffs.speed = 10;
      else if (type === 'shield') { car.buffs.shield = 9; car.shieldHp = Math.max(car.shieldHp, 260); }
      else if (type === 'damage') car.buffs.damage = 10;
      else if (type === 'rapid') car.buffs.rapid = 9;
    }

    _applyAuthoritativeDamage(targetRole, dmg, hx, hy, hz, weapon, attackerRole) {
      if (!this.isMultiplayer || !this.net.isHost()) return;
      const car = targetRole === 'host' ? this.localCar : this.remoteCar;
      if (!car || !car.alive) return;

      let rem = Math.round(dmg);
      if (car.shieldHp > 0) {
        const absorbed = Math.min(car.shieldHp, rem);
        car.shieldHp -= absorbed;
        rem -= absorbed;
      }
      car.hp = Math.max(0, car.hp - rem);

      this.net.send({
        type: 'HIT_EVENT',
        target: targetRole,
        dmg: Math.round(dmg),
        hx, hy, hz, weapon,
        hp: car.hp, shieldHp: car.shieldHp,
        attacker: attackerRole
      });

      if (targetRole === 'host') {
        this.camShake = Math.max(this.camShake, weapon === 'rocket' ? 0.7 : 0.25);
        this.dmgIndTimer = 0.42;
        this.dom.dmgFlash.style.opacity = '0.85';
        setTimeout(() => { this.dom.dmgFlash.style.opacity = '0'; }, 90);
        window.IDAudio.playImpact(0.75);
      } else {
        this.totalDamageDealt += Math.round(dmg);
        this.hitMarkerTimer = 0.16;
        window.IDAudio.playHitMarker();
      }

      this.fx.spawnSparks(hx, hy, hz, weapon === 'rocket' ? 22 : 12, weapon === 'energy' ? 0x7dd3fc : 0xffd27a, 18);

      if (car.hp <= 0) {
        this._destroyCarVisual(car);
        if (targetRole === 'host') this.oppScore++;
        else this.localScore++;

        this.net.send({
          type: 'DESTROYED',
          victim: targetRole,
          killer: attackerRole,
          hostKills: this.localScore,
          guestKills: this.oppScore,
          mode: this.mode
        });

        if (this.mode === 'SURVIVAL_COMBAT') {
          this._showResultScreen(targetRole !== 'host');
        } else {
          this._showToast(targetRole === 'host' ? 'CHASSIS DESTROYED — RESPAWNING...' : 'ENEMY ELIMINATED +1');
          setTimeout(() => {
            if (!this.isMultiplayer || !this.net.isHost()) return;
            const sp = this.arena.spawnPoints[targetRole === 'host' ? 0 : 1];
            this._respawnActor(car, sp.x, sp.z, sp.yaw);
            if (targetRole === 'host') this._snapCameraBehindCar();
            this.net.send({ type: 'RESPAWN', who: targetRole, x: sp.x, z: sp.z, yaw: sp.yaw });
          }, 3200);
        }
      }
    }

    _showResultScreen(isVictory) {
      const title = document.getElementById('result-title');
      const sub = document.getElementById('result-sub');
      title.textContent = isVictory ? 'VICTORY' : 'DESTROYED';
      title.className = 'result-title ' + (isVictory ? 'victory' : 'defeat');
      sub.textContent = isVictory ? 'Enemy combat vehicle neutralized!' : 'Your hull reached zero integrity.';
      document.getElementById('res-my-kills').textContent = this.localScore;
      document.getElementById('res-opp-kills').textContent = this.oppScore;
      document.getElementById('res-dmg').textContent = this.totalDamageDealt;
      this._setState('MATCH_FINISHED');
    }

    // -----------------------------------------------------------------------
    // Core Physics & Simulation Step
    // -----------------------------------------------------------------------
    _updateLocalVehicle(dt) {
      const car = this.localCar;
      if (!car) return;

      // Cooldowns & buffs tick
      Object.keys(car.cooldowns).forEach((k) => { if (car.cooldowns[k] > 0) car.cooldowns[k] -= dt; });
      if (car.specialCd > 0) car.specialCd = Math.max(0, car.specialCd - dt);
      if (car.reloading > 0) {
        car.reloading -= dt;
        if (car.reloading <= 0) {
          car.mgAmmo = WEAPON_DEFS.mg.magSize;
          this._showToast('MAGAZINE FULL', 0.9);
        }
      }
      Object.keys(car.buffs).forEach((k) => {
        if (car.buffs[k] > 0) {
          car.buffs[k] = Math.max(0, car.buffs[k] - dt);
          if (k === 'shield' && car.buffs[k] === 0) car.shieldHp = 0;
        }
      });

      if (!car.alive) {
        // Gentle coast & smoke on wreck
        car.vx *= Math.pow(0.92, dt * 60);
        car.vz *= Math.pow(0.92, dt * 60);
        this._syncCarVisuals(car, dt, false);
        return;
      }

      // Gather desktop + touch controls cleanly
      const throttle = (this.keys['KeyW'] || this.keys['ArrowUp'] || this.touchInput.gas ? 1 : 0) -
                       (this.keys['KeyS'] || this.keys['ArrowDown'] || this.touchInput.rev ? 1 : 0);
      let steerInput = (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) -
                       (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0);
      if (Math.abs(this.touchInput.steer) > 0.05) {
        steerInput = clamp(-this.touchInput.steer * this.settings.ctrlSens, -1, 1);
      } else {
        steerInput *= this.settings.ctrlSens;
        steerInput = clamp(steerInput, -1, 1);
      }

      const handbrake = Boolean(this.keys['Space'] || this.touchInput.drift);
      const wantBoost = Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.touchInput.boost);
      const braking = throttle < 0;

      // Boost fuel
      car.boosting = wantBoost && car.boostFuel > 2 && throttle >= 0;
      if (car.boosting) {
        car.boostFuel = Math.max(0, car.boostFuel - 28 * dt);
      } else {
        car.boostFuel = Math.min(100, car.boostFuel + 14 * dt);
      }

      // Local forward/right basis
      const fwdX = Math.sin(car.yaw);
      const fwdZ = Math.cos(car.yaw);
      const rightX = Math.cos(car.yaw);
      const rightZ = -Math.sin(car.yaw);

      let vFwd = car.vx * fwdX + car.vz * fwdZ;
      let vLat = car.vx * rightX + car.vz * rightZ;

      const s = car.spec.stats;
      const speedBuff = car.buffs.speed > 0 ? 1.28 : 1.0;
      const maxSpd = s.maxSpeed * speedBuff * (car.boosting ? s.boostPower : 1.0);
      const accelForce = s.accel * speedBuff * (car.boosting ? 1.65 : 1.0);

      if (car.grounded) {
        if (throttle > 0) {
          vFwd += accelForce * dt;
        } else if (throttle < 0) {
          if (vFwd > 2) vFwd -= s.brake * dt;
          else vFwd -= accelForce * 0.72 * dt;
        } else {
          vFwd *= Math.pow(0.975, dt * 60);
        }

        if (handbrake) {
          vFwd *= Math.pow(0.968, dt * 60);
        }

        // Steering scales naturally with speed and flips smoothly in reverse
        const speedAbs = Math.abs(vFwd);
        const turnFactor = clamp(speedAbs / 9.5, 0, 1) * (1 - clamp(speedAbs / 95, 0, 0.32));
        const revSign = vFwd >= -0.5 ? 1 : -1;
        const driftTurnBoost = handbrake ? 1.38 : 1.0;
        car.yaw += steerInput * s.handling * turnFactor * driftTurnBoost * revSign * dt;

        // Recompute basis after yaw update for crisp arcade grip/drift slip
        const nFwdX = Math.sin(car.yaw);
        const nFwdZ = Math.cos(car.yaw);
        const nRightX = Math.cos(car.yaw);
        const nRightZ = -Math.sin(car.yaw);

        const latGrip = handbrake ? s.driftGrip : s.grip;
        vLat *= Math.exp(-latGrip * dt);

        vFwd = clamp(vFwd, -s.reverseSpeed, maxSpd);
        car.vx = nFwdX * vFwd + nRightX * vLat;
        car.vz = nFwdZ * vFwd + nRightZ * vLat;

        // Suspension bounce pitch/roll reaction to throttle & cornering
        const targetPitch = -throttle * 0.045 - (car.boosting ? 0.035 : 0);
        const targetRoll = clamp(-vLat * 0.011, -0.14, 0.14);
        car.visualPitch = lerp(car.visualPitch, targetPitch, clamp(dt * 10, 0, 1));
        car.visualRoll = lerp(car.visualRoll, targetRoll, clamp(dt * 10, 0, 1));
      } else {
        // Gentle air drag while soaring off diamond-plate ramps
        car.vx *= Math.pow(0.996, dt * 60);
        car.vz *= Math.pow(0.996, dt * 60);
        car.yaw += steerInput * 0.65 * dt;
      }

      // Integrate position
      const prevY = car.y;
      car.x += car.vx * dt;
      car.z += car.vz * dt;

      // Ground & Jump Ramp sampling
      const gInfo = this.arena.sampleGround(car.x, car.z, car.yaw);
      if (car.y <= gInfo.y + 0.25 && car.vy <= 0.8) {
        // Check if launching smoothly off crest of a ramp!
        if (!car.grounded) {
          // Just landed! Suspension squash + dust burst + screen punch
          const impactVy = Math.abs(car.vy);
          if (impactVy > 5) {
            car.suspVel = -impactVy * 0.05;
            this.camShake = Math.max(this.camShake, Math.min(0.42, impactVy * 0.025));
            window.IDAudio.playImpact(Math.min(0.65, impactVy * 0.04));
            this.fx.spawnTireSmoke(car.x, gInfo.y, car.z, 1.4);
          }
        }
        const slopeRise = (gInfo.y - prevY) / Math.max(dt, 0.001);
        car.y = gInfo.y;
        car.grounded = true;
        if (gInfo.onRamp && Math.hypot(car.vx, car.vz) > 12) {
          car.vy = Math.max(0, slopeRise * 0.92);
        } else {
          car.vy = 0;
        }
        car.pitch = lerp(car.pitch, gInfo.pitch, clamp(dt * 14, 0, 1));
        car.roll = lerp(car.roll, gInfo.roll, clamp(dt * 14, 0, 1));
      } else {
        // Airborne physics!
        car.grounded = false;
        car.vy -= 26 * dt;
        car.y += car.vy * dt;
        if (car.y < gInfo.y) {
          car.y = gInfo.y;
        }
        car.pitch = lerp(car.pitch, clamp(-car.vy * 0.022, -0.35, 0.35), clamp(dt * 6, 0, 1));
        car.roll = lerp(car.roll, 0, clamp(dt * 4, 0, 1));
      }

      // Collision Resolution against Arena Static Boxes & Blast Wall
      this._resolveArenaCollisions(car);
      this._resolveVehicleVsVehicle();

      // Drift intensity & skidmarks / tire smoke
      const slipSpeed = Math.abs(vLat);
      car.drifting = car.grounded && ((handbrake && Math.hypot(car.vx, car.vz) > 5) || slipSpeed > 6.5);
      car.driftIntensity = car.grounded ? clamp((handbrake ? 0.55 : 0) + (slipSpeed - 3.5) / 14, 0, 1) : 0;

      // Smooth steering wheel visual angle
      car.steer = lerp(car.steer, steerInput * 0.48, clamp(dt * 14, 0, 1));
      car.wheelSpin += (vFwd / Math.max(0.35, car.model.wheels[0].radius)) * dt;

      // Turret aiming from mouse / touch offset
      if (this.usingPointerLock) {
        car.turretYaw = lerpAngle(car.turretYaw, this.aimYawOffset, clamp(dt * 18, 0, 1));
      } else {
        // Effortless screen-space turret aim relative to car camera forward!
        const targetOffset = -this.mouseNdcX * 1.15 + this.aimYawOffset;
        car.turretYaw = lerpAngle(car.turretYaw, clamp(targetOffset, -Math.PI, Math.PI), clamp(dt * 12, 0, 1));
        car.turretPitch = lerp(car.turretPitch, clamp(this.mouseNdcY * 0.28, -0.18, 0.36), clamp(dt * 10, 0, 1));
      }

      // Continuous firing
      if (this.mouseDown || this.touchInput.fire) this._tryFire();
      if (this.touchInput.special) { this._triggerSpecial(); this.touchInput.special = false; }

      // Sync visual model, skidmarks, exhausts & engine smoke
      this._syncCarVisuals(car, dt, braking);

      // Update dynamic engine/tire/boost audio
      window.IDAudio.updateDrive({
        active: true,
        speedRatio: clamp(Math.hypot(car.vx, car.vz) / s.maxSpeed, 0, 1.3),
        throttle,
        driftIntensity: car.driftIntensity,
        boosting: car.boosting,
        heavy: car.spec.id === 'tank'
      });

      // Low-HP warning chime
      if (car.hp / car.maxHp < 0.28 && car.hp > 0) {
        this.lowHpBeepTimer -= dt;
        if (this.lowHpBeepTimer <= 0) {
          this.lowHpBeepTimer = 1.65;
          window.IDAudio.playLowHealthBeep();
        }
      }
    }

    _resolveArenaCollisions(car) {
      const bound = this.arena.halfSize - car.spec.halfWidth - 0.6;
      if (car.x < -bound) { car.x = -bound; car.vx = Math.abs(car.vx) * 0.35; this._wallBump(car, 0.4); }
      if (car.x > bound) { car.x = bound; car.vx = -Math.abs(car.vx) * 0.35; this._wallBump(car, 0.4); }
      if (car.z < -bound) { car.z = -bound; car.vz = Math.abs(car.vz) * 0.35; this._wallBump(car, 0.4); }
      if (car.z > bound) { car.z = bound; car.vz = -Math.abs(car.vz) * 0.35; this._wallBump(car, 0.4); }

      const r = car.spec.hitRadius * 0.85;
      const cols = this.arena.colliders;
      for (let i = 0; i < cols.length; i++) {
        const b = cols[i];
        if (car.y > b.height + 0.1) continue; // flew cleanly over barrier!
        const closestX = clamp(car.x, b.minX, b.maxX);
        const closestZ = clamp(car.z, b.minZ, b.maxZ);
        const dx = car.x - closestX;
        const dz = car.z - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq < r * r) {
          const dist = Math.sqrt(distSq);
          let nx = 0, nz = 1;
          if (dist > 0.0001) {
            nx = dx / dist;
            nz = dz / dist;
          } else {
            // Inside box fallback — push along shallowest axis
            const ox = Math.min(car.x - b.minX, b.maxX - car.x);
            const oz = Math.min(car.z - b.minZ, b.maxZ - car.z);
            if (ox < oz) nx = (car.x - b.cx < 0) ? -1 : 1;
            else nz = (car.z - b.cz < 0) ? -1 : 1;
          }
          const push = r - dist + 0.02;
          car.x += nx * push;
          car.z += nz * push;

          const vn = car.vx * nx + car.vz * nz;
          if (vn < 0) {
            const impact = Math.abs(vn);
            car.vx -= (1.35 * vn) * nx;
            car.vz -= (1.35 * vn) * nz;
            car.vx *= 0.82;
            car.vz *= 0.82;
            if (impact > 9) {
              this._wallBump(car, clamp(impact / 35, 0.25, 1.0));
              this.fx.spawnSparks(closestX, car.y + 0.9, closestZ, 7, 0xffd166, 12);
            }
          }
        }
      }
    }

    _wallBump(car, intensity) {
      if (intensity > 0.35) {
        this.camShake = Math.max(this.camShake, intensity * 0.26);
        window.IDAudio.playImpact(intensity * 0.7);
      }
    }

    _resolveVehicleVsVehicle() {
      const a = this.localCar;
      const b = this.remoteCar;
      if (!a || !b || !a.alive || !b.alive) return;
      const dx = a.x - b.x;
      const dz = a.z - b.z;
      const minD = a.spec.hitRadius + b.spec.hitRadius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD && dSq > 0.001) {
        const d = Math.sqrt(dSq);
        const nx = dx / d;
        const nz = dz / d;
        const overlap = minD - d;
        a.x += nx * overlap * 0.58;
        a.z += nz * overlap * 0.58;
        const relVn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
        if (relVn < 0) {
          const j = -relVn * (1.25 / a.spec.stats.weight) * 1.1;
          a.vx += nx * j;
          a.vz += nz * j;
          this.fx.spawnSparks((a.x + b.x) / 2, a.y + 1.0, (a.z + b.z) / 2, 12, 0xffd166, 14);
          window.IDAudio.playImpact(clamp(Math.abs(relVn) / 28, 0.3, 1.0));
          this.camShake = Math.max(this.camShake, 0.32);
        }
      }
    }

    _syncCarVisuals(car, dt, braking) {
      // Spring-damped suspension heave
      car.suspVel += (-car.suspOffset * 48 - car.suspVel * 7.5) * dt;
      car.suspOffset = clamp(car.suspOffset + car.suspVel * dt, -0.32, 0.25);

      car.model.root.position.set(car.x, car.y, car.z);
      car.model.root.rotation.set(0, car.yaw, 0);
      car.model.bodyPivot.position.y = car.suspOffset;
      car.model.bodyPivot.rotation.set(car.pitch + car.visualPitch, 0, car.roll + car.visualRoll);

      // Wheels spin + steer + tire skidmarks!
      const cosY = Math.cos(car.yaw);
      const sinY = Math.sin(car.yaw);

      car.model.wheels.forEach((w, idx) => {
        w.spinGroup.rotation.x = car.wheelSpin;
        if (w.isFront) w.group.rotation.y = car.steer;

        // World contact patch position for tire skidmarks & smoke
        const wx = car.x + w.localX * cosY + w.localZ * sinY;
        const wz = car.z - w.localX * sinY + w.localZ * cosY;

        const leaveMark = car.grounded && car.alive && (
          (!w.isFront && car.driftIntensity > 0.16) ||
          (w.isFront && car.driftIntensity > 0.62) ||
          (braking && Math.hypot(car.vx, car.vz) > 12)
        );

        if (leaveMark && car.prevWheels[idx]) {
          const prev = car.prevWheels[idx];
          this.skids.addSegment(prev.x, prev.y, prev.z, wx, car.y, wz, w.isFront ? 0.42 : 0.56, Math.max(0.55, car.driftIntensity));
          if (!w.isFront && Math.random() < (this.settings.graphics === 'LOW' ? 0.35 : 0.85)) {
            this.fx.spawnTireSmoke(wx, car.y, wz, 0.9 + car.driftIntensity * 0.75);
          }
        }
        car.prevWheels[idx] = leaveMark ? { x: wx, y: car.y, z: wz } : null;
      });

      // Brake lights glow bright red when braking / drifting
      car.model.brakeLights.forEach((bl) => {
        bl.material.emissiveIntensity = (braking || car.drifting) ? 3.8 : 0.85;
      });

      // Boost afterburner flames
      car.model.boostFlames.forEach((fl) => {
        fl.visible = car.boosting && car.alive;
        if (fl.visible) {
          fl.scale.set(0.9 + Math.random() * 0.25, 0.9 + Math.random() * 0.25, 0.8 + Math.random() * 0.65);
        }
      });

      // Turret aim & barrel recoil recovery
      car.model.turretPivot.rotation.y = car.turretYaw;
      car.model.turretPivot.rotation.x = -car.turretPitch;
      car.recoil = Math.max(0, car.recoil - dt * 1.4);
      car.model.recoilBarrel(car.recoil);

      // Shield bubble visual
      car.model.shieldMesh.visible = car.shieldHp > 0 && car.alive;
      if (car.model.shieldMesh.visible) {
        car.model.shieldMesh.rotation.y += dt * 1.4;
      }

      // Damaged engine smoke & sparks!
      const hpRatio = car.hp / car.maxHp;
      if (car.alive && hpRatio < 0.72) {
        car.smokeAccum += dt * (hpRatio < 0.35 ? 16 : 6);
        if (car.smokeAccum >= 1) {
          car.smokeAccum = 0;
          const es = car.model.engineSmokeLocal;
          const ex = car.x + es.x * cosY + es.z * sinY;
          const ez = car.z - es.x * sinY + es.z * cosY;
          this.fx.spawnPollutionPuff(ex, car.y + es.y, ez, hpRatio < 0.35 ? 0.48 : 0.3, hpRatio < 0.35 ? 0x1d1d1f : 0x7a7d82, 1.3);
          if (hpRatio < 0.3 && Math.random() < 0.45) {
            this.fx.spawnSparks(ex, car.y + es.y, ez, 2, 0xff9d3b, 6);
          }
        }
      }

      // Ground contact shadow stays flush below car even when soaring in air!
      const gy = this.arena.sampleGround(car.x, car.z, 0).y;
      car.model.contactShadow.position.y = (gy - car.y) + 0.04;
      const airGap = Math.max(0, car.y - gy);
      const sScale = Math.max(0.45, 1 - airGap * 0.06);
      car.model.contactShadow.scale.set(sScale, sScale, 1);
    }

    _updateRemoteInterpolation(dt) {
      const car = this.remoteCar;
      const t = this.remoteTarget;
      if (!car || !t) return;
      const k = clamp(dt * 12, 0, 1);
      car.x = lerp(car.x, t.x + (t.vx || 0) * 0.04, k);
      car.y = lerp(car.y, t.y || 0, k);
      car.z = lerp(car.z, t.z + (t.vz || 0) * 0.04, k);
      car.yaw = lerpAngle(car.yaw, t.yaw || 0, k);
      car.pitch = lerp(car.pitch, t.pitch || 0, k);
      car.roll = lerp(car.roll, t.roll || 0, k);
      car.vx = t.vx || 0; car.vy = t.vy || 0; car.vz = t.vz || 0;
      car.steer = lerp(car.steer, t.steer || 0, k);
      car.turretYaw = lerpAngle(car.turretYaw, t.turretYaw || 0, k);
      car.turretPitch = lerp(car.turretPitch, t.turretPitch || 0, k);
      car.boosting = Boolean(t.boosting);
      car.drifting = Boolean(t.drifting);
      car.driftIntensity = car.drifting ? 0.72 : 0;
      car.grounded = car.y <= this.arena.sampleGround(car.x, car.z, car.yaw).y + 0.3;
      if (t.weapon && t.weapon !== car.weapon) {
        car.weapon = t.weapon;
        car.model.setActiveWeapon(t.weapon);
      }
      car.wheelSpin += Math.hypot(car.vx, car.vz) * dt * 2.1;
      this._syncCarVisuals(car, dt, Boolean(t.braking));
    }

    // -----------------------------------------------------------------------
    // Projectiles, Mines, Targets, Power-Ups, Pollution Plumes
    // -----------------------------------------------------------------------
    _updateProjectiles(dt) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        const step = p.speed * dt;
        p.x += p.dx * step;
        p.y += p.dy * step;
        p.z += p.dz * step;
        p.dist += step;
        p.mesh.position.set(p.x, p.y, p.z);

        // Rocket billowing exhaust flame & pollution smoke trail!
        if (p.weapon === 'rocket') {
          p.trailTimer += dt;
          if (p.trailTimer >= 0.025) {
            p.trailTimer = 0;
            this.fx.emit({
              tex: this.textures.fireball,
              color: 0xff9b38,
              additive: true,
              x: p.x - p.dx * 0.9, y: p.y - p.dy * 0.9, z: p.z - p.dz * 0.9,
              life: 0.16, startScale: 0.72, endScale: 0.25, opacity: 0.9
            });
            this.fx.spawnPollutionPuff(
              p.x - p.dx * 1.4, p.y - p.dy * 1.4, p.z - p.dz * 1.4,
              0.38, 0x5c5854, 1.35
            );
          }
        } else if (p.weapon === 'energy') {
          p.trailTimer += dt;
          if (p.trailTimer >= 0.03) {
            p.trailTimer = 0;
            this.fx.emit({
              tex: this.textures.spark, color: 0x38bdf8, additive: true,
              x: p.x, y: p.y, z: p.z, life: 0.14, startScale: 0.65, endScale: 0.12, opacity: 0.85
            });
          }
        }

        let hit = false;
        let hitCarRole = null;

        // Ground or Arena Boundary hit
        if (p.y <= 0.1 || Math.abs(p.x) > this.arena.halfSize || Math.abs(p.z) > this.arena.halfSize || p.dist > p.def.range) {
          hit = true;
        }

        // Static building/container/barrier hit
        if (!hit) {
          for (let c = 0; c < this.arena.colliders.length; c++) {
            const b = this.arena.colliders[c];
            if (p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ && p.y <= b.height) {
              hit = true;
              break;
            }
          }
        }

        // Destructible practice explosive drums
        if (!hit) {
          for (let t = 0; t < this.arena.targets.length; t++) {
            const trg = this.arena.targets[t];
            if (!trg.alive) continue;
            if (Math.hypot(p.x - trg.x, p.z - trg.z) < trg.radius + 0.5 && p.y < 2.3) {
              hit = true;
              trg.hp -= p.def.damage;
              this.hitMarkerTimer = 0.14;
              window.IDAudio.playHitMarker();
              if (trg.hp <= 0) {
                trg.alive = false;
                trg.mesh.visible = false;
                trg.respawnTimer = 14;
                if (!this.isMultiplayer) {
                  this.localScore++;
                  this.totalDamageDealt += 100;
                }
                this._triggerExplosionVisual(trg.x, 0.9, trg.z, 1.15);
                this.pollutionColumns.push({ x: trg.x, y: 0.9, z: trg.z, life: 5.5, acc: 0 });
              }
              break;
            }
          }
        }

        // Hit opposing vehicle!
        if (!hit && this.isMultiplayer && this.remoteCar && this.localCar) {
          const checkTarget = p.owner === 'host' ? this.remoteCar : this.localCar;
          const targetRole = p.owner === 'host' ? 'guest' : 'host';
          if (checkTarget.alive) {
            const d = Math.hypot(p.x - checkTarget.x, p.z - checkTarget.z);
            if (d < checkTarget.spec.hitRadius + 0.5 && p.y >= checkTarget.y - 0.3 && p.y <= checkTarget.y + 3.0) {
              hit = true;
              hitCarRole = targetRole;
            }
          }
        }

        if (hit) {
          this.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);

          if (p.weapon === 'rocket') {
            this._triggerExplosionVisual(p.x, Math.max(0.4, p.y), p.z, 1.15);
            if (this.isMultiplayer && this.net.isHost()) {
              this.net.send({ type: 'EXPLOSION', x: p.x, y: p.y, z: p.z, radius: p.def.splash, weapon: 'rocket', owner: p.owner });
              // Area splash validation
              ['host', 'guest'].forEach((role) => {
                const c = role === 'host' ? this.localCar : this.remoteCar;
                if (!c || !c.alive) return;
                const dist = Math.hypot(p.x - c.x, p.z - c.z);
                if (dist <= p.def.splash) {
                  const falloff = 1 - (dist / p.def.splash) * 0.65;
                  const attCar = p.owner === 'host' ? this.localCar : this.remoteCar;
                  const mult = (attCar && attCar.buffs.damage > 0) ? 1.45 : 1.0;
                  this._applyAuthoritativeDamage(role, p.def.damage * falloff * mult, p.x, p.y, p.z, 'rocket', p.owner);
                }
              });
            }
          } else {
            // Crisp metallic spark burst on bullet or plasma hit!
            this.fx.spawnSparks(p.x, Math.max(0.25, p.y), p.z, p.weapon === 'energy' ? 18 : 10, p.weapon === 'energy' ? 0x7dd3fc : 0xffd27a, p.weapon === 'energy' ? 20 : 15);
            if (this.isMultiplayer && this.net.isHost() && hitCarRole) {
              const attCar = p.owner === 'host' ? this.localCar : this.remoteCar;
              const mult = (attCar && attCar.buffs.damage > 0) ? 1.45 : 1.0;
              this._applyAuthoritativeDamage(hitCarRole, p.def.damage * mult, p.x, p.y, p.z, p.weapon, p.owner);
            }
          }
        }
      }
    }

    _updateMines(dt) {
      for (let i = this.mines.length - 1; i >= 0; i--) {
        const m = this.mines[i];
        m.age += dt;
        m.armed = m.age > 1.0;
        m.light.visible = (Math.floor(m.age * (m.armed ? 7 : 3)) % 2 === 0);

        let boom = m.age >= m.life;
        if (!boom && m.armed && this.isMultiplayer && this.net.isHost()) {
          const enemy = m.owner === 'host' ? this.remoteCar : this.localCar;
          if (enemy && enemy.alive && Math.hypot(enemy.x - m.x, enemy.z - m.z) < 3.6) {
            boom = true;
          }
        }

        if (boom) {
          this.scene.remove(m.mesh);
          this.mines.splice(i, 1);
          this._triggerExplosionVisual(m.x, m.y + 0.5, m.z, 1.35);
          if (this.isMultiplayer && this.net.isHost()) {
            this.net.send({ type: 'MINE_BOOM', id: m.id, x: m.x, y: m.y, z: m.z });
            ['host', 'guest'].forEach((role) => {
              const c = role === 'host' ? this.localCar : this.remoteCar;
              if (!c || !c.alive) return;
              const dist = Math.hypot(m.x - c.x, m.z - c.z);
              if (dist <= WEAPON_DEFS.mine.splash) {
                const falloff = 1 - (dist / WEAPON_DEFS.mine.splash) * 0.6;
                this._applyAuthoritativeDamage(role, WEAPON_DEFS.mine.damage * falloff, m.x, m.y + 0.5, m.z, 'mine', m.owner);
              }
            });
          }
        }
      }
    }

    _updatePowerupsAndTargets(dt, timeSec) {
      // Animate & check powerup pads
      const auth = !this.isMultiplayer || this.net.isHost();
      for (let i = 0; i < this.arena.powerups.length; i++) {
        const p = this.arena.powerups[i];
        if (!p.active) {
          if (auth) {
            p.respawnTimer -= dt;
            if (p.respawnTimer <= 0) {
              p.active = true;
              p.icon.visible = true;
              p.beam.visible = true;
            }
          }
          continue;
        }
        p.icon.rotation.y += dt * 1.9;
        p.icon.position.y = 2.0 + Math.sin(timeSec * 2.8 + i) * 0.28;

        if (auth) {
          // Host checks both players; solo checks localCar
          const takers = this.isMultiplayer && this.remoteCar ? [['host', this.localCar], ['guest', this.remoteCar]] : [['host', this.localCar]];
          for (const [role, car] of takers) {
            if (car && car.alive && Math.hypot(car.x - p.x, car.z - p.z) < 3.4) {
              p.active = false;
              p.respawnTimer = p.def.respawn;
              p.icon.visible = false;
              p.beam.visible = false;
              if (role === 'host') {
                this._applyPowerupBuff(car, p.type);
                this._showToast(p.def.label);
                window.IDAudio.playPowerUp();
              }
              if (this.isMultiplayer) {
                this.net.send({ type: 'POWERUP_TAKE', padId: p.id, who: role, type: p.type });
              }
              break;
            }
          }
        }
      }

      // Respawn destroyed practice barrels
      for (let i = 0; i < this.arena.targets.length; i++) {
        const t = this.arena.targets[i];
        if (!t.alive) {
          t.respawnTimer -= dt;
          if (t.respawnTimer <= 0) {
            t.alive = true;
            t.hp = t.maxHp;
            t.mesh.visible = true;
          }
        }
      }

      // Persistent billowing smoke/pollution columns from exploded barrels & wrecks
      for (let i = this.pollutionColumns.length - 1; i >= 0; i--) {
        const col = this.pollutionColumns[i];
        col.life -= dt;
        col.acc += dt * 4.5;
        if (col.acc >= 1) {
          col.acc = 0;
          this.fx.spawnPollutionPuff(col.x, col.y, col.z, 0.85, 0x1e1d1c, 3.0);
        }
        if (col.life <= 0) this.pollutionColumns.splice(i, 1);
      }
    }

    // -----------------------------------------------------------------------
    // Camera Controller (Smooth Chase + Boost FOV + Impact Shake + Garage)
    // -----------------------------------------------------------------------
    _updateCamera(dt) {
      if (this.state === 'MAIN_MENU' || this.state === 'VEHICLE_SELECTION' || this.state === 'MULTIPLAYER_LOBBY' || this.state === 'CONNECTING' || this.state === 'WAITING_FOR_PLAYER') {
        this.garageAngle += dt * 0.28;
        const radius = this.state === 'VEHICLE_SELECTION' ? 6.8 : 7.6;
        const cx = Math.sin(this.garageAngle) * radius;
        const cz = Math.cos(this.garageAngle) * radius;
        this.camera.position.lerp(this._v1.set(cx, 2.75, cz), clamp(dt * 4, 0, 1));
        const lookX = this.state === 'MAIN_MENU' ? -1.4 : 0;
        this.camLook.lerp(this._v2.set(lookX, 1.0, 0), clamp(dt * 4, 0, 1));
        this.camera.lookAt(this.camLook);
        this.camera.fov = lerp(this.camera.fov, 50, clamp(dt * 4, 0, 1));
        this.camera.updateProjectionMatrix();
        return;
      }

      const car = this.localCar;
      if (!car) return;

      if (!car.alive) {
        // Dramatic slow orbit around burning wreck
        this.garageAngle += dt * 0.45;
        const ox = car.x + Math.sin(this.garageAngle) * 14;
        const oz = car.z + Math.cos(this.garageAngle) * 14;
        this.camera.position.lerp(this._v1.set(ox, car.y + 6.5, oz), clamp(dt * 3, 0, 1));
        this.camera.lookAt(car.x, car.y + 1.4, car.z);
        return;
      }

      const speed = Math.hypot(car.vx, car.vz);
      const dist = this.settings.camDist + (car.boosting ? 1.8 : 0) + clamp(speed * 0.035, 0, 2.2);
      const height = 4.35 + (this.settings.camDist - 10.5) * 0.26;
      const desiredYaw = car.yaw + this.aimYawOffset * 0.16;

      this._v1.set(
        car.x - Math.sin(desiredYaw) * dist,
        Math.max(1.8, car.y + height),
        car.z - Math.cos(desiredYaw) * dist
      );
      this.camPos.lerp(this._v1, clamp(dt * 7.2, 0, 1));

      this._v2.set(
        car.x + Math.sin(car.yaw + car.turretYaw * 0.22) * 5.2,
        car.y + 1.85,
        car.z + Math.cos(car.yaw + car.turretYaw * 0.22) * 5.2
      );
      this.camLook.lerp(this._v2, clamp(dt * 11, 0, 1));

      // Apply decaying impact shake
      this.camShake = Math.max(0, this.camShake - dt * 2.2);
      const sx = (Math.random() - 0.5) * this.camShake * 1.4;
      const sy = (Math.random() - 0.5) * this.camShake * 1.1;

      this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
      this.camera.lookAt(this.camLook);

      // Move directional shadow frustum smoothly with player for crisp shadows everywhere!
      this.sunLight.position.set(car.x + 80, 110, car.z - 70);
      this.sunLight.target.position.set(car.x, 0, car.z);

      const targetFov = 62 + (car.boosting ? 11 : 0) + clamp(speed * 0.16, 0, 10);
      this.camera.fov = lerp(this.camera.fov, targetFov, clamp(dt * 6, 0, 1));
      this.camera.updateProjectionMatrix();
    }

    // -----------------------------------------------------------------------
    // Network State Broadcast (20 Hz efficient packets)
    // -----------------------------------------------------------------------
    _tickNetworkSend(dt) {
      if (!this.isMultiplayer || !this.net.isConnected() || !this.localCar) return;
      this.netSendAccum += dt;
      if (this.netSendAccum < 0.05) return; // 20 Hz
      this.netSendAccum = 0;

      const c = this.localCar;
      const snap = {
        x: round2(c.x), y: round2(c.y), z: round2(c.z),
        yaw: round2(c.yaw), pitch: round2(c.pitch), roll: round2(c.roll),
        vx: round2(c.vx), vy: round2(c.vy), vz: round2(c.vz),
        steer: round2(c.steer),
        turretYaw: round2(c.turretYaw), turretPitch: round2(c.turretPitch),
        boosting: c.boosting, drifting: c.drifting, braking: Boolean(this.keys['KeyS'] || this.touchInput.rev),
        weapon: c.weapon
      };

      if (this.net.isHost()) {
        this.net.send({
          type: 'STATE',
          t: performance.now(),
          h: snap,
          g: this.remoteCar ? { hp: this.remoteCar.hp, sh: this.remoteCar.shieldHp, al: this.remoteCar.alive } : null,
          pm: this.arena.powerups.map((p) => (p.active ? 1 : 0))
        });
      } else {
        this.net.send({ type: 'INPUT', seq: ++this.inputSeq, ...snap });
      }
    }

    // -----------------------------------------------------------------------
    // HUD Updates
    // -----------------------------------------------------------------------
    _updateHUD(dt) {
      const car = this.localCar;
      if (!car) return;

      const speedKmh = Math.round(Math.hypot(car.vx, car.vz) * 3.1);
      document.getElementById('hud-speed').textContent = speedKmh;
      document.getElementById('hud-drift-tag').classList.toggle('hidden', !car.drifting);
      document.getElementById('hud-air-tag').classList.toggle('hidden', car.grounded);

      const hpPct = clamp((car.hp / car.maxHp) * 100, 0, 100);
      const hpBar = document.getElementById('hud-hp-fill');
      hpBar.style.width = hpPct + '%';
      hpBar.style.background = hpPct > 55 ? 'linear-gradient(90deg,#16a34a,#4ade80)' :
                               (hpPct > 28 ? 'linear-gradient(90deg,#d97706,#facc15)' : 'linear-gradient(90deg,#b91c1c,#ef4444)');
      document.getElementById('hud-my-top-hp').style.width = hpPct + '%';
      document.getElementById('hud-shield-fill').style.width = clamp((car.shieldHp / car.maxHp) * 100, 0, 100) + '%';
      document.getElementById('hud-hp-num').textContent = Math.ceil(car.hp);
      document.getElementById('hud-hp-max').textContent = car.maxHp;

      const cond = document.getElementById('hud-condition');
      if (hpPct > 60) { cond.textContent = 'OPTIMAL'; cond.className = 'cond-ok'; }
      else if (hpPct > 28) { cond.textContent = 'DAMAGED'; cond.className = 'cond-warn'; }
      else { cond.textContent = 'CRITICAL'; cond.className = 'cond-crit'; }

      document.getElementById('hud-my-score').textContent = this.localScore;
      document.getElementById('hud-opp-score').textContent = this.oppScore;
      if (this.remoteCar) {
        document.getElementById('hud-opp-top-hp').style.width = clamp((this.remoteCar.hp / this.remoteCar.maxHp) * 100, 0, 100) + '%';
      } else {
        document.getElementById('hud-opp-top-hp').style.width = '100%';
      }

      document.getElementById('hud-boost-fill').style.width = car.boostFuel + '%';
      document.getElementById('hud-special-fill').style.width = ((car.specialMaxCd - car.specialCd) / car.specialMaxCd) * 100 + '%';

      document.getElementById('w-ammo-mg').textContent = car.reloading > 0 ? 'RLD' : car.mgAmmo;
      document.getElementById('w-ammo-rocket').textContent = car.cooldowns.rocket > 0 ? car.cooldowns.rocket.toFixed(1) + 's' : 'RDY';
      document.getElementById('w-ammo-energy').textContent = car.cooldowns.energy > 0 ? car.cooldowns.energy.toFixed(1) + 's' : 'RDY';
      document.getElementById('w-ammo-mine').textContent = 'x' + car.mineAmmo;

      // Active buffs chips
      const buffList = [];
      if (car.buffs.speed > 0) buffList.push(`<span class="buff-pill">SPEED ${Math.ceil(car.buffs.speed)}s</span>`);
      if (car.buffs.damage > 0) buffList.push(`<span class="buff-pill">HEAVY ${Math.ceil(car.buffs.damage)}s</span>`);
      if (car.buffs.rapid > 0) buffList.push(`<span class="buff-pill">RAPID ${Math.ceil(car.buffs.rapid)}s</span>`);
      if (car.buffs.shield > 0) buffList.push(`<span class="buff-pill">SHIELD ${Math.ceil(car.buffs.shield)}s</span>`);
      this.dom.buffs.innerHTML = buffList.join('');

      this.dom.vigLow.classList.toggle('hidden', hpPct > 28 || !car.alive);
      this.dom.vigBoost.classList.toggle('hidden', !car.boosting);

      if (this.toastTimer > 0) {
        this.toastTimer -= dt;
        if (this.toastTimer <= 0) this.dom.toast.classList.add('hidden');
      }
      if (this.hitMarkerTimer > 0) {
        this.hitMarkerTimer -= dt;
        this.dom.hitMarker.classList.remove('hidden');
      } else {
        this.dom.hitMarker.classList.add('hidden');
      }
      if (this.dmgIndTimer > 0) {
        this.dmgIndTimer -= dt;
        this.dom.dmgInd.classList.remove('hidden');
      } else {
        this.dom.dmgInd.classList.add('hidden');
      }
    }

    // -----------------------------------------------------------------------
    // Main Animation Loop
    // -----------------------------------------------------------------------
    _loop(now) {
      requestAnimationFrame((t) => this._loop(t));
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;

      // FPS badge update
      if (this.settings.showFps) {
        this.fpsAccum += dt;
        this.fpsFrames++;
        if (this.fpsAccum >= 0.45) {
          this.dom.fps.textContent = Math.round(this.fpsFrames / this.fpsAccum) + ' FPS';
          this.fpsAccum = 0;
          this.fpsFrames = 0;
        }
      }

      if (this.state === 'PLAYING' || this.state === 'PLAYER_DESTROYED' || this.state === 'MATCH_FINISHED') {
        if (this.state === 'PLAYING') {
          this._updateLocalVehicle(dt);
        }
        this._updateRemoteInterpolation(dt);
        this._updateProjectiles(dt);
        this._updateMines(dt);
        this._updatePowerupsAndTargets(dt, now * 0.001);
        this._tickNetworkSend(dt);
        this._updateHUD(dt);
      } else if (this.state === 'MAIN_MENU' || this.state === 'VEHICLE_SELECTION') {
        this._updatePowerupsAndTargets(dt, now * 0.001);
        if (this.localCar) this.localCar.model.root.rotation.y += 0; // turntable moves camera smoothly
      }

      if (this.fx) this.fx.update(dt);
      this._updateCamera(dt);
      this.renderer.render(this.scene, this.camera);
    }

    // -----------------------------------------------------------------------
    // UI Wiring & Event Listeners
    // -----------------------------------------------------------------------
    _buildGarageUI() {
      const cardHost = document.getElementById('vehicle-cards');
      cardHost.innerHTML = '';
      Object.values(window.IDVehicles.SPECS).forEach((sp) => {
        const btn = document.createElement('button');
        btn.className = 'v-card' + (sp.id === this.settings.vehicleId ? ' active' : '');
        btn.dataset.vid = sp.id;
        btn.innerHTML = `<span class="v-name">${sp.name}</span><span class="v-role">${sp.classLabel.split(' ')[0]}</span>`;
        btn.addEventListener('click', () => {
          window.IDAudio.init();
          window.IDAudio.playUIClick(false);
          this.settings.vehicleId = sp.id;
          this.settings.paintHex = sp.defaultPaint;
          this._saveSettings();
          this._spawnLocalCar(0, 0, 0, false);
          this._refreshGarageInfo();
        });
        cardHost.appendChild(btn);
      });

      const swatchHost = document.getElementById('paint-swatches');
      swatchHost.innerHTML = '';
      window.IDVehicles.PAINT_SWATCHES.forEach((sw) => {
        const b = document.createElement('button');
        b.className = 'swatch';
        b.title = sw.name;
        b.style.background = sw.hex;
        b.dataset.hex = sw.hex;
        b.addEventListener('click', () => {
          window.IDAudio.init();
          window.IDAudio.playUIClick(false);
          this.settings.paintHex = sw.hex;
          this._saveSettings();
          if (this.localCar) this.localCar.model.setPaint(sw.hex);
          this._refreshGarageInfo();
        });
        swatchHost.appendChild(b);
      });

      this._refreshGarageInfo();
    }

    _refreshGarageInfo() {
      const sp = window.IDVehicles.SPECS[this.settings.vehicleId] || window.IDVehicles.SPECS.muscle;
      document.getElementById('menu-car-name').textContent = sp.name;
      document.getElementById('menu-car-class').textContent = sp.classLabel;
      document.getElementById('garage-name').textContent = sp.name;
      document.getElementById('garage-class').textContent = sp.classLabel;
      document.getElementById('garage-desc').textContent = sp.desc;
      document.getElementById('garage-special').textContent = sp.specialName;
      document.getElementById('stat-speed').style.width = sp.ui.speed + '%';
      document.getElementById('stat-accel').style.width = sp.ui.accel + '%';
      document.getElementById('stat-handling').style.width = sp.ui.handling + '%';
      document.getElementById('stat-armor').style.width = sp.ui.armor + '%';

      document.querySelectorAll('.v-card').forEach((c) => c.classList.toggle('active', c.dataset.vid === sp.id));
      document.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('active', s.dataset.hex.toLowerCase() === this.settings.paintHex.toLowerCase()));
    }

    _syncUIFromSettings() {
      document.getElementById('set-callsign').value = this.settings.callsign;
      document.getElementById('mp-callsign').value = this.settings.callsign;
      document.getElementById('set-graphics').value = this.settings.graphics;
      document.getElementById('set-sfx').value = Math.round(this.settings.sfxVol * 100);
      document.getElementById('val-sfx').textContent = Math.round(this.settings.sfxVol * 100) + '%';
      document.getElementById('set-music').value = Math.round(this.settings.musicVol * 100);
      document.getElementById('val-music').textContent = Math.round(this.settings.musicVol * 100) + '%';
      document.getElementById('set-camdist').value = this.settings.camDist;
      document.getElementById('val-camdist').textContent = this.settings.camDist + 'm';
      document.getElementById('set-camsens').value = this.settings.camSens;
      document.getElementById('val-camsens').textContent = this.settings.camSens.toFixed(1);
      document.getElementById('set-ctrlsens').value = this.settings.ctrlSens;
      document.getElementById('val-ctrlsens').textContent = this.settings.ctrlSens.toFixed(1);
      document.getElementById('set-touch').value = this.settings.touchMode;
      document.getElementById('set-fps').checked = this.settings.showFps;
      document.getElementById('set-autofull').checked = this.settings.autoFull;

      // Network advanced
      const n = this.settings.net;
      document.getElementById('net-use-custom').checked = n.useCustomServer;
      document.getElementById('net-host').value = n.host;
      document.getElementById('net-port').value = n.port;
      document.getElementById('net-path').value = n.path;
      document.getElementById('net-secure').checked = n.secure;
      document.getElementById('net-turn-url').value = n.turnUrl;
      document.getElementById('net-turn-user').value = n.turnUser;
      document.getElementById('net-turn-pass').value = n.turnPass;
    }

    _bindUI() {
      const click = (id, fn) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('click', () => { window.IDAudio.init(); window.IDAudio.playUIClick(true); fn(); });
      };

      // Mode pills
      document.querySelectorAll('.mode-pill').forEach((p) => {
        p.addEventListener('click', () => {
          window.IDAudio.init();
          window.IDAudio.playUIClick(false);
          document.querySelectorAll('.mode-pill').forEach((x) => x.classList.remove('active'));
          p.classList.add('active');
          this.mode = p.dataset.mode;
        });
      });

      // Utility buttons
      click('btn-fullscreen', () => this._toggleFullscreen());
      click('btn-audio-toggle', () => {
        const muted = this.settings.sfxVol > 0;
        this.settings.sfxVol = muted ? 0 : 0.78;
        this.settings.musicVol = muted ? 0 : 0.35;
        window.IDAudio.setVolumes(this.settings.sfxVol, this.settings.musicVol);
        document.getElementById('audio-wave').style.opacity = muted ? '0.18' : '1';
      });

      // Main menu navigation
      click('btn-play', () => this._startSoloMatch());
      click('btn-multiplayer', () => {
        this._setState('MULTIPLAYER_LOBBY');
        document.getElementById('mp-mode').value = (this.mode === 'PRACTICE') ? 'FREE_COMBAT' : this.mode;
      });
      click('btn-garage', () => this._setState('VEHICLE_SELECTION'));
      click('btn-settings', () => {
        this._prevStateBeforeModal = this.state;
        this.dom.settings.classList.remove('hidden');
      });
      click('btn-howto', () => {
        this.dom.howto.classList.remove('hidden');
      });

      // Garage
      click('btn-garage-back', () => this._setState('MAIN_MENU'));
      click('btn-garage-select', () => { this._refreshGarageInfo(); this._setState('MAIN_MENU'); });

      // Settings live bindings
      const bindRange = (id, labelId, suffix, fn) => {
        const el = document.getElementById(id);
        el.addEventListener('input', () => {
          document.getElementById(labelId).textContent = el.value + suffix;
          fn(parseFloat(el.value));
        });
      };
      bindRange('set-sfx', 'val-sfx', '%', (v) => { this.settings.sfxVol = v / 100; window.IDAudio.setVolumes(this.settings.sfxVol, this.settings.musicVol); });
      bindRange('set-music', 'val-music', '%', (v) => { this.settings.musicVol = v / 100; window.IDAudio.setVolumes(this.settings.sfxVol, this.settings.musicVol); });
      bindRange('set-camdist', 'val-camdist', 'm', (v) => { this.settings.camDist = v; });
      bindRange('set-camsens', 'val-camsens', '', (v) => { this.settings.camSens = v; });
      bindRange('set-ctrlsens', 'val-ctrlsens', '', (v) => { this.settings.ctrlSens = v; });

      click('btn-settings-close', () => {
        this.settings.callsign = (document.getElementById('set-callsign').value.trim() || 'PILOT').slice(0, 14).toUpperCase();
        document.getElementById('mp-callsign').value = this.settings.callsign;
        this.settings.graphics = document.getElementById('set-graphics').value;
        this.settings.touchMode = document.getElementById('set-touch').value;
        this.settings.showFps = document.getElementById('set-fps').checked;
        this.settings.autoFull = document.getElementById('set-autofull').checked;
        this._saveSettings();
        this._applyGraphicsSettings();
        this._updateTouchVisibility();
        this.dom.settings.classList.add('hidden');
      });

      click('btn-howto-close', () => this.dom.howto.classList.add('hidden'));

      // Pause & Result & Disconnect
      click('btn-hud-pause', () => { if (this.state === 'PLAYING') this._setState('PAUSED'); });
      click('btn-pause-resume', () => this._setState('PLAYING'));
      click('btn-pause-settings', () => this.dom.settings.classList.remove('hidden'));
      click('btn-pause-howto', () => this.dom.howto.classList.remove('hidden'));
      click('btn-pause-leave', () => {
        if (this.isMultiplayer) this.net.leaveGracefully();
        this.isMultiplayer = false;
        this._setState('MAIN_MENU');
      });

      click('btn-rematch', () => {
        if (this.isMultiplayer) {
          this.rematchRequested = true;
          this.net.send({ type: 'REMATCH_REQ' });
          if (this.net.isHost() && this.oppRematchRequested) {
            this._hostTriggerRematch();
          } else {
            this._showToast('WAITING FOR OPPONENT REMATCH...');
          }
        } else {
          this._startSoloMatch();
        }
      });
      click('btn-result-menu', () => {
        if (this.isMultiplayer) this.net.leaveGracefully();
        this.isMultiplayer = false;
        this._setState('MAIN_MENU');
      });
      click('btn-disc-lobby', () => this._setState('MULTIPLAYER_LOBBY'));
      click('btn-disc-menu', () => this._setState('MAIN_MENU'));

      // Rotate hint buttons
      click('btn-rotate-fullscreen', () => this._requestAutoFullscreen());
      click('btn-rotate-dismiss', () => { this.dismissedRotate = true; this.dom.rotateHint.classList.add('hidden'); });

      // Weapon slot click switching
      document.querySelectorAll('.weapon-slot').forEach((btn) => {
        btn.addEventListener('click', () => this._selectWeapon(btn.dataset.weapon));
      });

      // Multiplayer Lobby 6-digit OTP Controls
      click('btn-mp-back', () => {
        if (!this.isMultiplayer) {
          this.net.cleanup();
          this.dom.hostCodeBox.classList.add('hidden');
          document.getElementById('btn-create-room').classList.remove('hidden');
          this._setMpStatus('Ready to host or join a match', 'idle');
        }
        this._setState('MAIN_MENU');
      });

      click('btn-create-room', () => {
        this.settings.callsign = (document.getElementById('mp-callsign').value.trim() || this.settings.callsign).slice(0, 14).toUpperCase();
        this._saveSettings();
        this.mode = document.getElementById('mp-mode').value;
        this._requestAutoFullscreen();
        this.net.createRoom();
      });

      click('btn-host-cancel', () => {
        this.net.cleanup();
        this.dom.hostCodeBox.classList.add('hidden');
        document.getElementById('btn-create-room').classList.remove('hidden');
        this._setMpStatus('Room cancelled', 'idle');
      });

      click('btn-copy-code', () => {
        const code = this.net.roomCode;
        if (!code) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(code).then(() => {
            this._setMpStatus(`Copied 6-digit code: ${code}`, 'waiting');
          }).catch(() => {});
        }
        document.getElementById('btn-copy-code').textContent = 'COPIED!';
        setTimeout(() => { document.getElementById('btn-copy-code').textContent = 'COPY CODE'; }, 1400);
      });

      // OTP 6-box auto-advance, numeric filter, backspace & paste!
      const otpBoxes = Array.from(document.querySelectorAll('.otp-box'));
      const getOtpValue = () => otpBoxes.map((b) => b.value.replace(/\D/g, '')).join('');
      otpBoxes.forEach((box, idx) => {
        box.addEventListener('input', () => {
          const digits = box.value.replace(/\D/g, '');
          if (digits.length > 1) {
            for (let i = 0; i < 6; i++) otpBoxes[i].value = digits[i] || '';
            otpBoxes[Math.min(5, digits.length - 1)].focus();
            return;
          }
          box.value = digits;
          if (digits && idx < 5) otpBoxes[idx + 1].focus();
        });
        box.addEventListener('keydown', (e) => {
          if (e.key === 'Backspace' && !box.value && idx > 0) otpBoxes[idx - 1].focus();
          if (e.key === 'Enter') document.getElementById('btn-join-room').click();
        });
        box.addEventListener('paste', (e) => {
          e.preventDefault();
          const pasted = (e.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '').slice(0, 6);
          for (let i = 0; i < 6; i++) otpBoxes[i].value = pasted[i] || '';
          otpBoxes[Math.min(5, Math.max(0, pasted.length - 1))].focus();
        });
      });

      click('btn-join-room', () => {
        this.settings.callsign = (document.getElementById('mp-callsign').value.trim() || this.settings.callsign).slice(0, 14).toUpperCase();
        this._saveSettings();
        const code = getOtpValue();
        if (code.length !== 6) {
          this._setMpStatus('Please enter all 6 numeric digits of your friend\'s code.', 'error');
          otpBoxes[Math.min(5, code.length)].focus();
          return;
        }
        this._requestAutoFullscreen();
        this.net.joinRoom(code);
      });

      click('btn-save-net', () => {
        this.settings.net = {
          useCustomServer: document.getElementById('net-use-custom').checked,
          host: document.getElementById('net-host').value.trim(),
          port: Number(document.getElementById('net-port').value) || 9000,
          path: document.getElementById('net-path').value.trim() || '/',
          secure: document.getElementById('net-secure').checked,
          turnUrl: document.getElementById('net-turn-url').value.trim(),
          turnUser: document.getElementById('net-turn-user').value.trim(),
          turnPass: document.getElementById('net-turn-pass').value.trim()
        };
        this.net.setConfig(this.settings.net);
        this._saveSettings();
        this._setMpStatus('Network / TURN settings saved!', 'connected');
      });
    }

    _bindInputs() {
      window.addEventListener('keydown', (e) => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
        this.keys[e.code] = true;
        if (e.code === 'Space' && this.state === 'PLAYING') e.preventDefault();

        if (e.code === 'Escape') {
          if (!this.dom.settings.classList.contains('hidden')) { this.dom.settings.classList.add('hidden'); return; }
          if (!this.dom.howto.classList.contains('hidden')) { this.dom.howto.classList.add('hidden'); return; }
          if (this.state === 'PLAYING') this._setState('PAUSED');
          else if (this.state === 'PAUSED') this._setState('PLAYING');
        }
        if (this.state !== 'PLAYING') return;
        if (e.code === 'Digit1') this._selectWeapon('mg');
        if (e.code === 'Digit2') this._selectWeapon('rocket');
        if (e.code === 'Digit3') this._selectWeapon('energy');
        if (e.code === 'Digit4') this._selectWeapon('mine');
        if (e.code === 'KeyQ' && this.localCar) {
          const order = ['mg', 'rocket', 'energy', 'mine'];
          const next = order[(order.indexOf(this.localCar.weapon) + 1) % order.length];
          this._selectWeapon(next);
        }
        if (e.code === 'KeyR') this._startReload();
        if (e.code === 'KeyE') this._triggerSpecial();
      });

      window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });

      // Smooth Mouse Aim (works both unlocked AND with optional pointer lock!)
      window.addEventListener('mousemove', (e) => {
        if (this.state !== 'PLAYING') return;
        if (this.usingPointerLock) {
          this.aimYawOffset -= e.movementX * 0.003 * this.settings.camSens;
          this.mouseNdcY = clamp(this.mouseNdcY - e.movementY * 0.003 * this.settings.camSens, -0.7, 0.7);
        } else {
          this.mouseNdcX = (e.clientX / window.innerWidth) * 2 - 1;
          this.mouseNdcY = -((e.clientY / window.innerHeight) * 2 - 1);
          this.aimYawOffset = 0;
        }
      });

      this.dom.canvas.addEventListener('mousedown', (e) => {
        if (this.state !== 'PLAYING') return;
        window.IDAudio.init();
        if (e.button === 0) this.mouseDown = true;
      });
      window.addEventListener('mouseup', (e) => {
        if (e.button === 0) this.mouseDown = false;
      });
      this.dom.canvas.addEventListener('wheel', (e) => {
        if (this.state !== 'PLAYING' || !this.localCar) return;
        const order = ['mg', 'rocket', 'energy', 'mine'];
        const dir = e.deltaY > 0 ? 1 : -1;
        this._selectWeapon(order[(order.indexOf(this.localCar.weapon) + dir + order.length) % order.length]);
      }, { passive: true });

      // Multi-touch Joystick (isolated pointerId)
      const joyZone = document.getElementById('joy-zone');
      const joyThumb = document.getElementById('joy-thumb');
      let joyPid = null;
      const maxR = 42;
      const updateJoy = (cx, cy) => {
        const rect = joyZone.getBoundingClientRect();
        const dx = cx - (rect.left + rect.width / 2);
        const dy = cy - (rect.top + rect.height / 2);
        const dist = Math.hypot(dx, dy);
        const cl = Math.min(dist, maxR);
        const ang = Math.atan2(dy, dx);
        const ox = Math.cos(ang) * cl;
        const oy = Math.sin(ang) * cl;
        joyThumb.style.transform = `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))`;
        this.touchInput.steer = ox / maxR;
      };
      joyZone.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        window.IDAudio.init();
        joyPid = e.pointerId;
        joyZone.setPointerCapture(joyPid);
        updateJoy(e.clientX, e.clientY);
      });
      joyZone.addEventListener('pointermove', (e) => {
        if (e.pointerId === joyPid) { e.preventDefault(); updateJoy(e.clientX, e.clientY); }
      });
      const releaseJoy = (e) => {
        if (e.pointerId === joyPid) {
          joyPid = null;
          joyThumb.style.transform = 'translate(-50%, -50%)';
          this.touchInput.steer = 0;
        }
      };
      joyZone.addEventListener('pointerup', releaseJoy);
      joyZone.addEventListener('pointercancel', releaseJoy);

      // Right-side Touch Aim Drag Pad
      const aimPad = document.getElementById('touch-aim-pad');
      let aimPid = null, lastAx = 0, lastAy = 0;
      aimPad.addEventListener('pointerdown', (e) => { aimPid = e.pointerId; lastAx = e.clientX; lastAy = e.clientY; aimPad.setPointerCapture(aimPid); });
      aimPad.addEventListener('pointermove', (e) => {
        if (e.pointerId !== aimPid) return;
        const dx = e.clientX - lastAx;
        const dy = e.clientY - lastAy;
        lastAx = e.clientX; lastAy = e.clientY;
        this.mouseNdcX = clamp(this.mouseNdcX + dx * 0.005 * this.settings.camSens, -1, 1);
        this.mouseNdcY = clamp(this.mouseNdcY - dy * 0.004 * this.settings.camSens, -0.5, 0.5);
      });
      const releaseAim = (e) => { if (e.pointerId === aimPid) aimPid = null; };
      aimPad.addEventListener('pointerup', releaseAim);
      aimPad.addEventListener('pointercancel', releaseAim);

      // Independent Multi-Touch Action Buttons
      const bindHoldBtn = (id, key) => {
        const el = document.getElementById(id);
        let pid = null;
        el.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          window.IDAudio.init();
          pid = e.pointerId;
          el.setPointerCapture(pid);
          el.classList.add('active-touch');
          this.touchInput[key] = true;
        });
        const up = (e) => {
          if (e.pointerId === pid) {
            pid = null;
            el.classList.remove('active-touch');
            this.touchInput[key] = false;
          }
        };
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      };
      bindHoldBtn('btn-touch-gas', 'gas');
      bindHoldBtn('btn-touch-rev', 'rev');
      bindHoldBtn('btn-touch-drift', 'drift');
      bindHoldBtn('btn-touch-boost', 'boost');
      bindHoldBtn('btn-touch-fire', 'fire');
      document.getElementById('btn-touch-special').addEventListener('pointerdown', (e) => {
        e.preventDefault();
        window.IDAudio.init();
        this.touchInput.special = true;
      });
      document.getElementById('btn-touch-reload').addEventListener('pointerdown', (e) => {
        e.preventDefault();
        window.IDAudio.init();
        this._startReload();
      });
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.IDGame = new IronDominionGame();
  });
})();
