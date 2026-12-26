/* ============================================================================
 * IRON DOMINION — Open-World Industrial Combat Arena
 * 320m x 320m abandoned industrial zone featuring:
 *  - Central concrete battlefield + asphalt crossroads
 *  - Drive-through steel warehouse hangar with skylights & warm interior lights
 *  - Weathered corrugated shipping container yard (4 colors)
 *  - Narrow factory corridors, rusting fuel silos, overhead pipe gantries
 *  - Central overpass deck + 4 diamond-plate jump ramps (true airborne physics)
 *  - Concrete jersey barriers, crates, oil drums, wrecked cars, light towers
 *  - Distant industrial skyline & golden-hour sky dome
 *  - 10 holographic rotating power-up pads (5 types)
 *  - Single-source-of-truth collider & ramp definitions for physics parity
 * ============================================================================ */

(function (global) {
  'use strict';

  const ARENA_HALF = 152; // Playable boundary: -152..152 (304m x 304m)

  const POWERUP_DEFS = {
    health: { id: 'health', label: 'REPAIR +350', color: 0x22c55e, hex: '#22c55e', duration: 0, respawn: 18 },
    speed: { id: 'speed', label: 'OVERDRIVE', color: 0xf59e0b, hex: '#f59e0b', duration: 10, respawn: 22 },
    shield: { id: 'shield', label: 'AEGIS SHIELD', color: 0x38bdf8, hex: '#38bdf8', duration: 9, respawn: 24 },
    damage: { id: 'damage', label: 'HEAVY ROUNDS', color: 0xef4444, hex: '#ef4444', duration: 10, respawn: 26 },
    rapid: { id: 'rapid', label: 'RAPID FIRE', color: 0xfacc15, hex: '#facc15', duration: 9, respawn: 24 }
  };

  function buildSkyDome() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0.0, '#131f2e');
    g.addColorStop(0.28, '#28394f');
    g.addColorStop(0.45, '#6d6b6d');
    g.addColorStop(0.51, '#d88f4c');
    g.addColorStop(0.56, '#7c5334');
    g.addColorStop(0.66, '#2b2826');
    g.addColorStop(1.0, '#141518');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);

    // Subtle sunlit clouds
    for (let i = 0; i < 55; i++) {
      const x = (i * 97) % 512;
      const y = 26 + ((i * 53) % 86);
      const r = 34 + (i % 5) * 14;
      const cg = ctx.createRadialGradient(x, y, 2, x, y, r);
      cg.addColorStop(0, y > 82 ? 'rgba(248,186,112,0.22)' : 'rgba(170,192,216,0.14)');
      cg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = cg;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1.9, 0.42);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Glowing low sun disk
    const sun = ctx.createRadialGradient(148, 120, 4, 148, 120, 58);
    sun.addColorStop(0, 'rgba(255,248,225,0.95)');
    sun.addColorStop(0.18, 'rgba(255,192,102,0.72)');
    sun.addColorStop(0.52, 'rgba(232,126,42,0.22)');
    sun.addColorStop(1, 'rgba(232,126,42,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(88, 60, 120, 120);

    const tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    else if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(460, 32, 16),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false })
    );
    return dome;
  }

  function buildPowerUpIcon(type) {
    const def = POWERUP_DEFS[type];
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: def.color,
      emissive: def.color,
      emissiveIntensity: 1.4,
      metalness: 0.45,
      roughness: 0.2
    });

    if (type === 'health') {
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.32, 0.36), mat);
      const h = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.42, 0.36), mat);
      g.add(v, h);
    } else if (type === 'shield') {
      const oct = new THREE.Mesh(new THREE.OctahedronGeometry(0.72, 0), mat);
      oct.scale.set(1, 1.25, 0.52);
      g.add(oct);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.08, 8, 20), mat);
      g.add(ring);
    } else if (type === 'speed') {
      [-0.28, 0.28].forEach((offset) => {
        const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.24), mat);
        c1.position.set(offset, 0.2, 0);
        c1.rotation.z = -0.7;
        const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.24), mat);
        c2.position.set(offset, -0.2, 0);
        c2.rotation.z = 0.7;
        g.add(c1, c2);
      });
    } else if (type === 'damage') {
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.56, 0), mat);
      const tip1 = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.9, 6), mat);
      tip1.position.y = 0.58;
      const tip2 = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.9, 6), mat);
      tip2.rotation.x = Math.PI;
      tip2.position.y = -0.58;
      g.add(core, tip1, tip2);
    } else {
      // Rapid fire triple bolt
      [-0.36, 0, 0.36].forEach((x, i) => {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.05, 8), mat);
        b.position.set(x, (i - 1) * 0.12, 0);
        b.rotation.z = 0.2;
        g.add(b);
      });
    }
    return g;
  }

  function buildArena(scene, textures) {
    const group = new THREE.Group();
    scene.add(group);

    // Sky Dome
    group.add(buildSkyDome());

    const colliders = []; // Axis-aligned boxes: { minX, maxX, minZ, maxZ, height, label }
    const ramps = [];     // Driveable slopes / elevated decks: { cx, cz, halfW, halfL, rotY, yStart, yEnd }
    const targets = [];   // Destructible practice barrels/targets
    const powerups = [];  // Synchronized power-up pads

    function addCollider(cx, cz, sx, sz, height, label = 'solid', minY = 0) {
      colliders.push({
        minX: cx - sx / 2,
        maxX: cx + sx / 2,
        minZ: cz - sz / 2,
        maxZ: cz + sz / 2,
        minY,
        height,
        cx, cz, sx, sz, label
      });
    }

    // Shared materials
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.concrete.map,
      bumpMap: textures.concrete.bumpMap,
      bumpScale: 0.08,
      roughnessMap: textures.concrete.roughnessMap,
      roughness: 0.92,
      metalness: 0.05
    });

    const asphaltMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.asphalt.map,
      bumpMap: textures.asphalt.bumpMap,
      bumpScale: 0.05,
      roughness: 0.88,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });

    const asphaltCrossMat = asphaltMat.clone();
    asphaltCrossMat.map = textures.asphalt.map.clone();
    asphaltCrossMat.map.needsUpdate = true;
    asphaltCrossMat.map.repeat.set(1, 10);

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.warehouseWall.map,
      bumpMap: textures.warehouseWall.bumpMap,
      bumpScale: 0.14,
      roughness: 0.82,
      metalness: 0.24
    });

    const factoryMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.factoryWall.map,
      bumpMap: textures.factoryWall.bumpMap,
      bumpScale: 0.14,
      roughness: 0.84,
      metalness: 0.22
    });

    const rustMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.rustMetal.map,
      bumpMap: textures.rustMetal.bumpMap,
      bumpScale: 0.08,
      roughness: 0.72,
      metalness: 0.56
    });

    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x262b32,
      roughness: 0.48,
      metalness: 0.78
    });

    const barrierMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.barrier,
      roughness: 0.88,
      metalness: 0.08
    });

    const crateMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.crate.map,
      bumpMap: textures.crate.bumpMap,
      bumpScale: 0.06,
      roughness: 0.84,
      metalness: 0.16
    });

    const rampMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.rampPlate.map,
      bumpMap: textures.rampPlate.bumpMap,
      bumpScale: 0.08,
      roughness: 0.62,
      metalness: 0.48
    });

    const containerMats = textures.containers.map((t) => new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: t.map,
      bumpMap: t.bumpMap,
      bumpScale: 0.14,
      roughness: 0.66,
      metalness: 0.42
    }));

    // ---- 1. Ground slab + outer terrain skirt ----
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(340, 340), concreteMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    group.add(ground);

    const outerSkirt = new THREE.Mesh(
      new THREE.RingGeometry(165, 450, 32),
      new THREE.MeshStandardMaterial({ color: 0x252422, roughness: 0.96, metalness: 0.04 })
    );
    outerSkirt.rotation.x = -Math.PI / 2;
    outerSkirt.position.y = -0.1;
    group.add(outerSkirt);

    // ---- 2. Asphalt Crossroads & Perimeter Tactical Loop ----
    const roadNS = new THREE.Mesh(new THREE.PlaneGeometry(24, 298), asphaltMat);
    roadNS.rotation.x = -Math.PI / 2;
    roadNS.position.y = 0.025;
    roadNS.receiveShadow = true;
    group.add(roadNS);

    const roadEW = new THREE.Mesh(new THREE.PlaneGeometry(24, 298), asphaltCrossMat);
    roadEW.rotation.x = -Math.PI / 2;
    roadEW.rotation.z = Math.PI / 2;
    roadEW.position.y = 0.022;
    roadEW.receiveShadow = true;
    group.add(roadEW);

    // Perimeter asphalt lanes
    [[-108, 0, 16, 232, 0], [108, 0, 16, 232, 0], [0, -108, 16, 232, Math.PI / 2], [0, 108, 16, 232, Math.PI / 2]].forEach(([x, z, w, l, rz]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), asphaltMat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = rz;
      m.position.set(x, 0.02, z);
      m.receiveShadow = true;
      group.add(m);
    });

    // Central tactical arena hazard diamond ring
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(19, 21.5, 48),
      new THREE.MeshStandardMaterial({ color: 0xd98a1c, roughness: 0.85, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.032;
    group.add(ring);

    // ---- 3. Perimeter Blast Walls + Guard Towers ----
    const wallH = 11;
    const wallT = 4;
    const span = ARENA_HALF * 2 + wallT;
    [
      [0, -ARENA_HALF - wallT / 2, span, wallT],
      [0, ARENA_HALF + wallT / 2, span, wallT],
      [-ARENA_HALF - wallT / 2, 0, wallT, span],
      [ARENA_HALF + wallT / 2, 0, wallT, span]
    ].forEach(([cx, cz, sx, sz]) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, wallH, sz), wallMat);
      mesh.position.set(cx, wallH / 2, cz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      // Warning coping bar
      const top = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.8, sz), barrierMat);
      top.position.set(cx, wallH + 0.4, cz);
      group.add(top);
    });

    // Guard towers & towering floodlight masts at corners
    const lightFixtureMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffd796,
      emissiveIntensity: 2.0
    });
    [[-142, -142], [142, -142], [-142, 142], [142, 142]].forEach(([tx, tz]) => {
      const tower = new THREE.Group();
      tower.position.set(tx, 0, tz);
      const base = new THREE.Mesh(new THREE.BoxGeometry(10, 22, 10), factoryMat);
      base.position.y = 11;
      base.castShadow = true;
      tower.add(base);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(13, 6, 13), rustMat);
      cab.position.y = 24;
      tower.add(cab);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(8, 1.4, 1.2), lightFixtureMat);
      lamp.position.set(0, 28, 0);
      lamp.lookAt(0, 0, 0);
      tower.add(lamp);
      group.add(tower);
      addCollider(tx, tz, 10.5, 10.5, 28, 'tower');
    });

    // Tall arena stadium light poles
    [[-58, -58], [58, -58], [-58, 58], [58, 58]].forEach(([px, pz]) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.72, 26, 8), darkSteelMat);
      pole.position.set(px, 13, pz);
      pole.castShadow = true;
      group.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.4, 1.6), darkSteelMat);
      head.position.set(px, 26.2, pz);
      head.lookAt(0, 20, 0);
      group.add(head);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.9, 0.4), lightFixtureMat);
      bulb.position.set(0, -0.1, 0.75);
      head.add(bulb);
      addCollider(px, pz, 1.8, 1.8, 26, 'pole');
    });

    // ---- 4. Helper for Shipping Containers ----
    function placeContainer(cx, cz, y, len, wid, h, matIdx, rotY = 0) {
      const sx = rotY ? wid : len;
      const sz = rotY ? len : wid;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, h, wid), containerMats[matIdx % containerMats.length]);
      mesh.position.set(cx, y + h / 2, cz);
      mesh.rotation.y = rotY;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      if (y < 0.2) addCollider(cx, cz, sx, sz, y + h, 'container');
    }

    // ---- 5. Shipping Container Yard (NW Quadrant) ----
    placeContainer(-78, -48, 0, 14, 4.2, 4.2, 0, 0);
    placeContainer(-78, -48, 4.2, 14, 4.2, 4.2, 1, 0);
    placeContainer(-60, -68, 0, 14, 4.2, 4.2, 2, Math.PI / 2);
    placeContainer(-92, -72, 0, 14, 4.2, 4.2, 3, Math.PI / 2);
    placeContainer(-92, -72, 4.2, 14, 4.2, 4.2, 0, Math.PI / 2);
    placeContainer(-52, -88, 0, 14, 4.2, 4.2, 1, 0);
    placeContainer(-78, -94, 0, 14, 4.2, 4.2, 2, 0);
    placeContainer(-126, -64, 0, 14, 4.2, 4.2, 3, Math.PI / 2);

    // East flank containers
    placeContainer(64, 72, 0, 14, 4.2, 4.2, 1, 0);
    placeContainer(64, 72, 4.2, 14, 4.2, 4.2, 3, 0);
    placeContainer(86, 56, 0, 14, 4.2, 4.2, 0, Math.PI / 2);
    placeContainer(112, 82, 0, 14, 4.2, 4.2, 2, 0);
    placeContainer(48, 92, 0, 14, 4.2, 4.2, 3, Math.PI / 2);

    // ---- 6. Drive-Through Abandoned Warehouse (NE Quadrant) ----
    const whX = 76;
    const whZ = -70;
    const whW = 46;
    const whL = 38;
    const whH = 14;
    // Left & Right thick solid walls (open front & back on X axis so cars can blast straight through!)
    [-whL / 2, whL / 2].forEach((dz) => {
      const wMesh = new THREE.Mesh(new THREE.BoxGeometry(whW, whH, 3.2), wallMat);
      wMesh.position.set(whX, whH / 2, whZ + dz);
      wMesh.castShadow = true;
      wMesh.receiveShadow = true;
      group.add(wMesh);
      addCollider(whX, whZ + dz, whW, 3.2, whH, 'warehouse_wall');
    });
    // Steel roof trusses & partially open skylight roof
    const roof = new THREE.Mesh(new THREE.BoxGeometry(whW + 2, 1.4, whL + 3), darkSteelMat);
    roof.position.set(whX, whH + 0.7, whZ);
    roof.castShadow = true;
    group.add(roof);
    for (let rx = -18; rx <= 18; rx += 12) {
      const truss = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.6, whL), rustMat);
      truss.position.set(whX + rx, whH - 0.8, whZ);
      group.add(truss);
    }
    // Interior concrete pillars
    [[-10, -8], [10, 8]].forEach(([px, pz]) => {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(2.8, whH, 2.8), barrierMat);
      pil.position.set(whX + px, whH / 2, whZ + pz);
      pil.castShadow = true;
      group.add(pil);
      addCollider(whX + px, whZ + pz, 2.8, 2.8, whH, 'pillar');
    });
    // Warm overhead warehouse bay glow
    const whGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(whW - 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffc670, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
    );
    whGlow.rotation.x = Math.PI / 2;
    whGlow.position.set(whX, whH - 0.1, whZ);
    group.add(whGlow);

    // ---- 7. Industrial Factory & Narrow Corridors + Silos (SW Quadrant) ----
    const fb1 = new THREE.Mesh(new THREE.BoxGeometry(26, 18, 24), factoryMat);
    fb1.position.set(-76, 9, 64);
    fb1.castShadow = true;
    fb1.receiveShadow = true;
    group.add(fb1);
    addCollider(-76, 64, 26, 24, 18, 'factory');

    const fb2 = new THREE.Mesh(new THREE.BoxGeometry(22, 13, 18), wallMat);
    fb2.position.set(-46, 6.5, 86);
    fb2.castShadow = true;
    fb2.receiveShadow = true;
    group.add(fb2);
    addCollider(-46, 86, 22, 18, 13, 'factory');

    // Overhead industrial pipe gantry linking factory blocks across corridor
    for (let i = 0; i < 3; i++) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 36, 12), rustMat);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(-54, 9.5 + i * 1.9, 66);
      pipe.castShadow = true;
      group.add(pipe);
    }

    // Smokestacks on factory roof
    [[-82, 58], [-70, 58]].forEach(([sx, sz]) => {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.5, 24, 14), rustMat);
      stack.position.set(sx, 28, sz);
      stack.castShadow = true;
      group.add(stack);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.08, 3.2, 14), barrierMat);
      band.position.set(sx, 36, sz);
      group.add(band);
    });

    // Large Fuel Silos (NW edge & SE edge)
    [[118, -32, 7.5, 18], [118, -14, 7.5, 18], [-118, 38, 6.8, 16], [-118, 22, 6.8, 16]].forEach(([sx, sz, r, h]) => {
      const silo = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20), rustMat);
      silo.position.set(sx, h / 2, sz);
      silo.castShadow = true;
      silo.receiveShadow = true;
      group.add(silo);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, 1.4, 20), darkSteelMat);
      cap.position.set(sx, h + 0.7, sz);
      group.add(cap);
      addCollider(sx, sz, r * 1.85, r * 1.85, h + 1.4, 'silo');
    });

    // ---- 8. Driveable Steel Diamond-Plate Jump Ramps & Central Overpass Deck ----
    function addRamp({ cx, cz, width, length, height, dirZ = 1, flatTop = 0 }) {
      // Builds a solid sloped wedge aligned along Z (if rotY=0 rises from -Z to +Z when dirZ=1)
      // For simplicity in collision & rendering, we store local basis via rotationY
      const rotY = dirZ === 0 ? Math.PI / 2 : (dirZ > 0 ? 0 : Math.PI);
      const rampGroup = new THREE.Group();
      rampGroup.position.set(cx, 0, cz);
      rampGroup.rotation.y = rotY;

      const slopeLen = Math.hypot(length, height);
      const pitch = Math.atan2(height, length);

      // Sloped steel driving deck
      const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 0.36, slopeLen), rampMat);
      deck.position.set(0, height / 2 - 0.14, 0);
      deck.rotation.x = -pitch;
      deck.castShadow = true;
      deck.receiveShadow = true;
      rampGroup.add(deck);

      // Solid steel side truss walls
      const sideShape = new THREE.Shape();
      sideShape.moveTo(-length / 2, 0);
      sideShape.lineTo(length / 2, 0);
      sideShape.lineTo(length / 2, height);
      sideShape.closePath();
      const sideGeom = new THREE.ExtrudeGeometry(sideShape, { depth: 0.45, bevelEnabled: false });
      sideGeom.translate(0, 0, -0.225);
      sideGeom.rotateY(-Math.PI / 2);
      [-width / 2 + 0.22, width / 2 - 0.22].forEach((sx) => {
        const sMesh = new THREE.Mesh(sideGeom, darkSteelMat);
        sMesh.position.set(sx, 0, 0);
        sMesh.castShadow = true;
        rampGroup.add(sMesh);
      });

      group.add(rampGroup);

      ramps.push({
        type: 'slope',
        cx, cz,
        halfW: width / 2,
        halfL: length / 2,
        cosR: Math.cos(-rotY),
        sinR: Math.sin(-rotY),
        height,
        pitch,
        rotY
      });
    }

    // 4 Dramatic Arena Jump Ramps around the central battlefield
    addRamp({ cx: 0, cz: -34, width: 11, length: 14, height: 3.6, dirZ: 1 });   // Launches South -> Center
    addRamp({ cx: 0, cz: 34, width: 11, length: 14, height: 3.6, dirZ: -1 });   // Launches North -> Center
    addRamp({ cx: -34, cz: 0, width: 10, length: 13, height: 3.2, dirZ: 0 });   // Launches East
    addRamp({ cx: 34, cz: 0, width: 10, length: 13, height: 3.2, dirZ: 0 });    // Extra angled flank
    // Warehouse approach kicker + perimeter stunts
    addRamp({ cx: 34, cz: -70, width: 9.5, length: 12, height: 3.0, dirZ: 0 });
    addRamp({ cx: -90, cz: -24, width: 10, length: 14, height: 3.8, dirZ: 1 });
    addRamp({ cx: 92, cz: 22, width: 10, length: 14, height: 3.8, dirZ: -1 });

    // Central raised steel battle platform (approachable from ramps or jump over!)
    const platH = 3.2;
    const plat = new THREE.Mesh(new THREE.BoxGeometry(16, platH, 16), rampMat);
    plat.position.set(0, platH / 2, 0);
    plat.castShadow = true;
    plat.receiveShadow = true;
    // Wait: let's keep center flat open arena combat and put elevated combat platform off-side so players don't slam into a center cube!
    // Replace with twin side-platform flank bridges near NE/SW & leave center open for awesome drifting duels!
    plat.position.set(0, 0, 0);
    plat.visible = false;

    // Twin elevated concrete sniper decks with low ramp edges on North/South sides
    [[-34, -34], [34, 34]].forEach(([px, pz]) => {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(12, 1.2, 12), concreteMat);
      deck.position.set(px, 0.6, pz);
      deck.receiveShadow = true;
      deck.castShadow = true;
      group.add(deck);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.35, 12.2), barrierMat);
      edge.position.set(px, 1.25, pz);
      group.add(edge);
      ramps.push({
        type: 'deck',
        cx: px, cz: pz,
        halfW: 6, halfL: 6,
        cosR: 1, sinR: 0,
        height: 1.2
      });
    });

    // ---- 9. Concrete Jersey Barriers, Crates, Oil Drums, Wrecks ----
    function placeBarrier(x, z, len = 6.5, rotY = 0) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, 1.35, 1.1), barrierMat);
      m.position.set(x, 0.675, z);
      m.rotation.y = rotY;
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      const sx = Math.abs(Math.cos(rotY)) > 0.5 ? len : 1.1;
      const sz = Math.abs(Math.cos(rotY)) > 0.5 ? 1.1 : len;
      addCollider(x, z, sx, sz, 1.35, 'barrier');
    }

    [
      [-22, -16, 7, 0.35], [22, -16, 7, -0.35],
      [-22, 16, 7, -0.35], [22, 16, 7, 0.35],
      [-64, -12, 8, 0], [64, 12, 8, 0],
      [16, 62, 7.5, Math.PI / 2], [-16, -62, 7.5, Math.PI / 2],
      [126, 48, 8, 0], [-126, -24, 8, Math.PI / 2]
    ].forEach(([x, z, l, r]) => placeBarrier(x, z, l, r));

    // Supply Crate clusters
    [
      [-46, -26], [-43.5, -26], [-44.8, -23.6],
      [44, 48], [46.5, 48], [45.2, 45.6],
      [74, -56], [76.5, -56],
      [-28, 56], [-25.5, 56],
      [104, -58], [106.5, -58],
      [-104, 88], [-101.5, 88]
    ].forEach(([x, z], idx) => {
      const s = 2.1;
      const c = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), crateMat);
      c.position.set(x, s / 2, z);
      c.rotation.y = (idx % 3) * 0.14;
      c.castShadow = true;
      c.receiveShadow = true;
      group.add(c);
      addCollider(x, z, s, s, s, 'crate');
    });

    // Broken / Wrecked rusted cars as atmospheric cover props
    function placeWreck(x, z, rotY) {
      const wg = new THREE.Group();
      wg.position.set(x, 0, z);
      wg.rotation.y = rotY;
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.9, 4.4), rustMat);
      body.position.y = 0.65;
      body.rotation.z = 0.08;
      body.castShadow = true;
      wg.add(body);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.62, 2.0), darkSteelMat);
      cabin.position.set(0, 1.32, -0.2);
      cabin.rotation.z = 0.08;
      wg.add(cabin);
      [[-1.05, 1.3], [1.05, 1.3], [-1.05, -1.3], [1.05, -1.3]].forEach(([wx, wz]) => {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 12), darkSteelMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, 0.38, wz);
        wg.add(wheel);
      });
      group.add(wg);
      const sx = Math.abs(Math.sin(rotY)) > 0.5 ? 4.4 : 2.3;
      const sz = Math.abs(Math.sin(rotY)) > 0.5 ? 2.3 : 4.4;
      addCollider(x, z, sx, sz, 1.6, 'wreck');
    }
    placeWreck(-28, -86, 0.65);
    placeWreck(54, -22, -0.5);
    placeWreck(-88, 12, 1.2);
    placeWreck(22, 108, 0.3);

    // ---- 10. Distant Industrial Skyline Silhouettes outside Blast Wall ----
    const skylineMat = new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.95, metalness: 0.2 });
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const winBandMat = new THREE.MeshBasicMaterial({ color: 0xf5a623, transparent: true, opacity: 0.45 });
    for (let i = 0; i < 36; i++) {
      const ang = (i / 36) * Math.PI * 2;
      const dist = 215 + (i % 4) * 28;
      const bw = 18 + (i % 5) * 8;
      const bh = 28 + (i % 7) * 14;
      const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 18), skylineMat);
      b.position.set(Math.cos(ang) * dist, bh / 2 - 2, Math.sin(ang) * dist);
      b.lookAt(0, bh / 2 - 2, 0);
      group.add(b);
      if (i % 2 === 0) {
        const wband = new THREE.Mesh(new THREE.PlaneGeometry(bw * 0.65, 1.8), winBandMat);
        wband.position.set(0, bh * 0.25, 9.2);
        b.add(wband);
        const wband2 = new THREE.Mesh(new THREE.PlaneGeometry(bw * 0.45, 1.4), winBandMat);
        wband2.position.set(0, bh * 0.1, 9.2);
        b.add(wband2);
      }
      if (i % 4 === 0) {
        const ch = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.2, bh + 32, 10), skylineMat);
        ch.position.set(Math.cos(ang) * (dist + 8), (bh + 32) / 2, Math.sin(ang) * (dist + 8));
        group.add(ch);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.95, 8, 8), beaconMat);
        beacon.position.set(Math.cos(ang) * (dist + 8), bh + 32.6, Math.sin(ang) * (dist + 8));
        group.add(beacon);
      }
    }

    // ---- 11. Destructible Explosive Practice Drums / Targets (for Practice Mode & Arena spice) ----
    const drumMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.48,
      metalness: 0.45,
      emissive: 0x3b0707,
      emissiveIntensity: 0.35
    });
    const drumBandMat = new THREE.MeshStandardMaterial({ color: 0xf5a623, roughness: 0.6, metalness: 0.2 });
    [
      [0, -14], [14, -22], [-14, -22], [18, 18], [-18, 18],
      [76, -70], [-56, -64], [-40, 42], [62, -18], [0, 74]
    ].forEach(([dx, dz], idx) => {
      const dg = new THREE.Group();
      dg.position.set(dx, 0, dz);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 1.85, 14), drumMat);
      body.position.y = 0.925;
      body.castShadow = true;
      dg.add(body);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.34, 14), drumBandMat);
      stripe.position.y = 1.1;
      dg.add(stripe);
      group.add(dg);
      targets.push({
        id: idx,
        mesh: dg,
        x: dx, z: dz,
        radius: 1.1,
        hp: 100,
        maxHp: 100,
        alive: true,
        respawnTimer: 0
      });
    });

    // ---- 12. 10 Collectible Glowing Power-Up Pads ----
    const padSpots = [
      { type: 'health', x: 0, z: 0 },
      { type: 'damage', x: 76, z: -70 },
      { type: 'shield', x: -78, z: -70 },
      { type: 'speed', x: 0, z: -98 },
      { type: 'rapid', x: 0, z: 98 },
      { type: 'health', x: -108, z: 0 },
      { type: 'speed', x: 108, z: 0 },
      { type: 'shield', x: -64, z: 42 },
      { type: 'damage', x: 56, z: 54 },
      { type: 'rapid', x: 44, z: -42 }
    ];

    padSpots.forEach((p, idx) => {
      const def = POWERUP_DEFS[p.type];
      const padGroup = new THREE.Group();
      padGroup.position.set(p.x, 0.05, p.z);

      const baseRing = new THREE.Mesh(
        new THREE.PlaneGeometry(5.2, 5.2),
        new THREE.MeshBasicMaterial({
          map: textures.padTextures[p.type],
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2
        })
      );
      baseRing.rotation.x = -Math.PI / 2;
      padGroup.add(baseRing);

      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(1.5, 1.85, 5.5, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: def.color,
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      beam.position.y = 2.75;
      padGroup.add(beam);

      const icon = buildPowerUpIcon(p.type);
      icon.position.y = 2.0;
      padGroup.add(icon);

      group.add(padGroup);
      powerups.push({
        id: idx,
        type: p.type,
        def,
        x: p.x,
        z: p.z,
        y: 0,
        active: true,
        respawnTimer: 0,
        icon,
        beam,
        baseRing
      });
    });

    // Helper: sample exact ground elevation & slope pitch beneath any (x,z)
    function sampleGround(x, z, headingY = 0) {
      let bestY = 0;
      let pitch = 0;
      let roll = 0;
      let onRamp = false;

      for (let i = 0; i < ramps.length; i++) {
        const r = ramps[i];
        const dx = x - r.cx;
        const dz = z - r.cz;
        const lx = dx * r.cosR - dz * r.sinR;
        const lz = dx * r.sinR + dz * r.cosR;
        if (Math.abs(lx) <= r.halfW && Math.abs(lz) <= r.halfL) {
          if (r.type === 'slope') {
            const t = (lz + r.halfL) / (r.halfL * 2); // 0 at bottom, 1 at crest
            const hy = Math.max(0, t * r.height);
            if (hy >= bestY) {
              bestY = hy;
              // Compute pitch/roll relative to vehicle heading
              const slopeDirX = Math.sin(r.rotY);
              const slopeDirZ = Math.cos(r.rotY);
              const carFwdX = Math.sin(headingY);
              const carFwdZ = Math.cos(headingY);
              const carRightX = Math.cos(headingY);
              const carRightZ = -Math.sin(headingY);
              const alignFwd = slopeDirX * carFwdX + slopeDirZ * carFwdZ;
              const alignRight = slopeDirX * carRightX + slopeDirZ * carRightZ;
              pitch = -r.pitch * alignFwd;
              roll = r.pitch * alignRight;
              onRamp = true;
            }
          } else if (r.type === 'deck' && r.height > bestY) {
            bestY = r.height;
          }
        }
      }
      return { y: bestY, pitch, roll, onRamp };
    }

    // Spawn points with clear sightlines and safe clearance
    const spawnPoints = [
      { x: 0, z: 74, yaw: Math.PI },
      { x: 0, z: -74, yaw: 0 },
      { x: -72, z: -26, yaw: Math.PI * 0.5 },
      { x: 72, z: 26, yaw: -Math.PI * 0.5 }
    ];

    return {
      group,
      halfSize: ARENA_HALF,
      colliders,
      ramps,
      targets,
      powerups,
      spawnPoints,
      sampleGround
    };
  }

  global.IDArena = { ARENA_HALF, POWERUP_DEFS, buildArena };
})(window);
