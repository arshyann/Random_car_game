/* ============================================================================
 * IRON DOMINION — Detailed 3D Vehicle Models & Specifications
 * Five distinct sculpted combat vehicles with extruded beveled bodies,
 * metallic paint with flake bump, reflective windows, treaded wheels,
 * alloy rims, brake calipers, headlights/taillights, exhausts, boost jets,
 * and articulated roof combat weapon turrets.
 * ============================================================================ */

(function (global) {
  'use strict';

  const PAINT_SWATCHES = [
    { id: 'amber', name: 'Hazard Amber', hex: '#d97706' },
    { id: 'crimson', name: 'Iron Crimson', hex: '#b91c1c' },
    { id: 'gunmetal', name: 'Gunmetal Steel', hex: '#475569' },
    { id: 'olive', name: 'Tactical Olive', hex: '#4d6140' },
    { id: 'cobalt', name: 'Marine Cobalt', hex: '#1d4ed8' },
    { id: 'arctic', name: 'Arctic Titanium', hex: '#cbd5e1' },
    { id: 'obsidian', name: 'Carbon Obsidian', hex: '#1e2024' }
  ];

  const SPECS = {
    muscle: {
      id: 'muscle',
      name: 'VIPER-X',
      classLabel: 'MUSCLE INTERCEPTOR',
      desc: 'Balanced speed, brute drift torque, and reinforced front ram bar.',
      defaultPaint: '#b91c1c',
      defaultWeapon: 'mg',
      specialName: 'OVERDRIVE SURGE',
      specialDesc: 'Instant nitro burst + 4s fire rate boost',
      stats: {
        maxSpeed: 54,
        reverseSpeed: 22,
        accel: 34,
        brake: 42,
        handling: 2.85,
        grip: 7.4,
        driftGrip: 2.3,
        maxHp: 1000,
        weight: 1.55,
        boostPower: 1.55
      },
      ui: { speed: 74, accel: 76, handling: 72, armor: 72 },
      halfWidth: 1.12,
      halfLength: 2.48,
      hitRadius: 1.95
    },
    sports: {
      id: 'sports',
      name: 'APEX GT',
      classLabel: 'SPORTS COUPE',
      desc: 'Razor-sharp cornering, rapid acceleration, and low aerodynamic profile.',
      defaultPaint: '#1d4ed8',
      defaultWeapon: 'mg',
      specialName: 'SHOCK MINE DROP',
      specialDesc: 'Deploys twin high-blast proximity mines behind you',
      stats: {
        maxSpeed: 62,
        reverseSpeed: 24,
        accel: 42,
        brake: 48,
        handling: 3.3,
        grip: 8.8,
        driftGrip: 2.6,
        maxHp: 850,
        weight: 1.25,
        boostPower: 1.62
      },
      ui: { speed: 88, accel: 88, handling: 92, armor: 52 },
      halfWidth: 1.08,
      halfLength: 2.35,
      hitRadius: 1.85
    },
    tank: {
      id: 'tank',
      name: 'BASTION',
      classLabel: 'HEAVY COMBAT RIG',
      desc: 'Sloped reactive armor hull, massive durability, devastating rocket pod.',
      defaultPaint: '#4d6140',
      defaultWeapon: 'rocket',
      specialName: 'AEGIS ARMOR',
      specialDesc: 'Activates 5s heavy damage-absorbing barrier',
      stats: {
        maxSpeed: 42,
        reverseSpeed: 18,
        accel: 24,
        brake: 36,
        handling: 2.15,
        grip: 8.2,
        driftGrip: 3.1,
        maxHp: 1450,
        weight: 2.8,
        boostPower: 1.42
      },
      ui: { speed: 50, accel: 48, handling: 52, armor: 100 },
      halfWidth: 1.38,
      halfLength: 2.75,
      hitRadius: 2.25
    },
    suv: {
      id: 'suv',
      name: 'NOMAD 4X4',
      classLabel: 'TACTICAL OFF-ROADER',
      desc: 'High-clearance suspension, supreme ramp stability, tough frame.',
      defaultPaint: '#d97706',
      defaultWeapon: 'energy',
      specialName: 'FIELD REPAIR',
      specialDesc: 'Restores 320 HP nanite patch over instant burst',
      stats: {
        maxSpeed: 49,
        reverseSpeed: 21,
        accel: 30,
        brake: 39,
        handling: 2.95,
        grip: 8.4,
        driftGrip: 2.5,
        maxHp: 1200,
        weight: 1.95,
        boostPower: 1.5
      },
      ui: { speed: 66, accel: 64, handling: 82, armor: 85 },
      halfWidth: 1.22,
      halfLength: 2.55,
      hitRadius: 2.08
    },
    supercar: {
      id: 'supercar',
      name: 'SPECTRE',
      classLabel: 'HYPER INTERCEPTOR',
      desc: 'Extreme top speed & boost surge. Light carbon chassis demands evasion.',
      defaultPaint: '#cbd5e1',
      defaultWeapon: 'energy',
      specialName: 'PHASE OVERCLOCK',
      specialDesc: 'Massive speed surge + rapid weapon charge',
      stats: {
        maxSpeed: 70,
        reverseSpeed: 25,
        accel: 48,
        brake: 54,
        handling: 3.45,
        grip: 9.2,
        driftGrip: 2.4,
        maxHp: 740,
        weight: 1.15,
        boostPower: 1.72
      },
      ui: { speed: 100, accel: 98, handling: 95, armor: 40 },
      halfWidth: 1.14,
      halfLength: 2.46,
      hitRadius: 1.9
    }
  };

  function makeExtrudedProfile(points, width, bevel = 0.08) {
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) {
      shape.lineTo(points[i][0], points[i][1]);
    }
    shape.closePath();
    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2
    });
    // Center along Z, then rotate so profile X becomes vehicle Z (+Z forward)
    geom.translate(0, 0, -width / 2);
    geom.rotateY(-Math.PI / 2);
    geom.computeVertexNormals();
    return geom;
  }

  function createWheelMesh(radius, width, textures, rimColor = 0xcfd6de, spokeCount = 5) {
    const group = new THREE.Group();
    const spinGroup = new THREE.Group();
    group.add(spinGroup);

    // Outer treaded rubber tire
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.tireTread.map,
      bumpMap: textures.tireTread.bumpMap,
      bumpScale: 0.04,
      roughness: 0.88,
      metalness: 0.06
    });
    const tireGeom = new THREE.CylinderGeometry(radius, radius, width, 24, 1);
    tireGeom.rotateZ(Math.PI / 2);
    const tire = new THREE.Mesh(tireGeom, tireMat);
    tire.castShadow = true;
    tire.receiveShadow = true;
    spinGroup.add(tire);

    // Sidewall rings for realistic profile
    const sidewallMat = new THREE.MeshStandardMaterial({ color: 0x1a1d21, roughness: 0.82, metalness: 0.08 });
    const rimRadius = radius * 0.63;
    [-1, 1].forEach((side) => {
      const wall = new THREE.Mesh(
        new THREE.RingGeometry(rimRadius - 0.01, radius * 0.99, 24),
        sidewallMat
      );
      wall.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      wall.position.x = side * (width / 2 + 0.004);
      spinGroup.add(wall);
    });

    // Metallic deep-dish alloy rim barrel
    const rimMat = new THREE.MeshStandardMaterial({
      color: rimColor,
      metalness: 0.88,
      roughness: 0.24
    });
    const innerRim = new THREE.Mesh(
      new THREE.CylinderGeometry(rimRadius, rimRadius, width * 0.86, 20),
      rimMat
    );
    innerRim.rotation.z = Math.PI / 2;
    spinGroup.add(innerRim);

    // Brake disc rotor inside wheel
    const discMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, metalness: 0.85, roughness: 0.35 });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(rimRadius * 0.72, rimRadius * 0.72, width * 0.2, 16), discMat);
    disc.rotation.z = Math.PI / 2;
    spinGroup.add(disc);

    // Spokes on outer face
    const spokeGeom = new THREE.BoxGeometry(width * 0.14, rimRadius * 1.82, 0.055);
    const hubMat = new THREE.MeshStandardMaterial({ color: 0x20242a, metalness: 0.9, roughness: 0.28 });
    [-1, 1].forEach((side) => {
      for (let i = 0; i < spokeCount; i++) {
        const spoke = new THREE.Mesh(spokeGeom, rimMat);
        spoke.rotation.x = (i / spokeCount) * Math.PI;
        spoke.position.x = side * (width * 0.43);
        spinGroup.add(spoke);
      }
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(rimRadius * 0.24, rimRadius * 0.28, 0.08, 12), hubMat);
      cap.rotation.z = Math.PI / 2;
      cap.position.x = side * (width * 0.46);
      spinGroup.add(cap);
    });

    // Red brake caliper mounted to non-spinning knuckle
    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, radius * 0.36, radius * 0.26),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.45 })
    );
    caliper.position.set(0, 0.05, -rimRadius * 0.48);
    group.add(caliper);

    return { group, spinGroup, radius };
  }

  function createWeaponTurret(type, gunMetalMat, accentMat) {
    const turret = new THREE.Group();
    const barrelGroup = new THREE.Group();
    turret.add(barrelGroup);

    // Turret armored ring base
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.16, 14), gunMetalMat);
    base.castShadow = true;
    turret.add(base);

    const cradle = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.44), gunMetalMat);
    cradle.position.set(0, 0.18, 0);
    cradle.castShadow = true;
    barrelGroup.add(cradle);

    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.4,
      roughness: 0.2
    });
    const muzzleOffset = new THREE.Object3D();

    if (type === 'rocket') {
      // Heavy 4-tube rocket pod
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.44, 0.96), gunMetalMat);
      pod.position.set(0, 0.24, 0.08);
      pod.castShadow = true;
      barrelGroup.add(pod);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.16), accentMat);
      stripe.position.set(0, 0.28, 0.35);
      barrelGroup.add(stripe);

      const tubeHoleMat = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.9 });
      [[-0.17, 0.14], [0.17, 0.14], [-0.17, 0.34], [0.17, 0.34]].forEach(([tx, ty]) => {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.12, 10), tubeHoleMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(tx, ty, 0.56);
        barrelGroup.add(ring);
      });
      muzzleOffset.position.set(0, 0.24, 0.72);
    } else if (type === 'energy') {
      // Railgun / plasma energy cannon
      const railMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 1.8,
        roughness: 0.15,
        metalness: 0.5
      });
      [-0.13, 0.13].forEach((rx) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.14, 1.38), gunMetalMat);
        rail.position.set(rx, 0.22, 0.52);
        rail.castShadow = true;
        barrelGroup.add(rail);
      });
      const core = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 1.24), railMat);
      core.position.set(0, 0.22, 0.48);
      barrelGroup.add(core);
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.22), accentMat);
      collar.position.set(0, 0.22, 0.15);
      barrelGroup.add(collar);
      muzzleOffset.position.set(0, 0.22, 1.28);
    } else {
      // Twin high-caliber gatling / autocannon
      [-0.14, 0.14].forEach((bx) => {
        const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.42, 10), gunMetalMat);
        shroud.rotation.x = Math.PI / 2;
        shroud.position.set(bx, 0.21, 0.34);
        barrelGroup.add(shroud);

        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.96, 10), gunMetalMat);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(bx, 0.21, 0.72);
        barrel.castShadow = true;
        barrelGroup.add(barrel);

        const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.052, 0.12, 10), glowMat);
        tip.rotation.x = Math.PI / 2;
        tip.position.set(bx, 0.21, 1.18);
        barrelGroup.add(tip);
      });
      // Side ammo box
      const ammo = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.32), accentMat);
      ammo.position.set(0.32, 0.2, -0.02);
      barrelGroup.add(ammo);
      muzzleOffset.position.set(0, 0.21, 1.28);
    }

    barrelGroup.add(muzzleOffset);
    return { turret, barrelGroup, muzzleOffset };
  }

  function addLightCluster(parent, { frontY, frontZ, frontX, rearY, rearZ, rearX, headW = 0.36, tailW = 0.42 }) {
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff1cc,
      emissiveIntensity: 2.2,
      roughness: 0.1
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0x6b0b0b,
      emissive: 0xdc2626,
      emissiveIntensity: 1.0,
      roughness: 0.2
    });
    const headlights = [];
    const brakeLights = [];

    // Headlights + subtle volumetric glare cone
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xfff2d0,
      transparent: true,
      opacity: 0.07,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    const coneGeom = new THREE.ConeGeometry(1.15, 7.5, 12, 1, true);
    coneGeom.translate(0, -3.75, 0);
    coneGeom.rotateX(-Math.PI / 2);

    [-frontX, frontX].forEach((x) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(headW, 0.13, 0.08), headMat);
      hl.position.set(x, frontY, frontZ);
      parent.add(hl);
      headlights.push(hl);

      const beam = new THREE.Mesh(coneGeom, coneMat);
      beam.position.set(x, frontY, frontZ + 0.08);
      parent.add(beam);
    });

    [-rearX, rearX].forEach((x) => {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(tailW, 0.12, 0.08), tailMat.clone());
      tl.position.set(x, rearY, rearZ);
      parent.add(tl);
      brakeLights.push(tl);
    });

    return { headlights, brakeLights };
  }

  function addExhaustAndBoost(parent, positions) {
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x808791, metalness: 0.9, roughness: 0.28 });
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const coreFlameMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    const boostFlames = [];
    const exhaustPoints = [];
    positions.forEach(([x, y, z]) => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.078, 0.26, 10), pipeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(x, y, z);
      parent.add(pipe);

      const ep = new THREE.Object3D();
      ep.position.set(x, y, z - 0.14);
      parent.add(ep);
      exhaustPoints.push(ep);

      const fGroup = new THREE.Group();
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.11, 1.05, 8), flameMat);
      outer.rotation.x = -Math.PI / 2;
      outer.position.z = -0.52;
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.58, 8), coreFlameMat);
      inner.rotation.x = -Math.PI / 2;
      inner.position.z = -0.28;
      fGroup.add(outer, inner);
      fGroup.position.set(x, y, z - 0.1);
      fGroup.visible = false;
      parent.add(fGroup);
      boostFlames.push(fGroup);
    });
    return { exhaustPoints, boostFlames };
  }

  function buildVehicle(typeId, paintHex, textures, opts = {}) {
    const spec = SPECS[typeId] || SPECS.muscle;
    const color = paintHex || spec.defaultPaint;

    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    // Metallic automotive clearcoat-like paint with subtle micro-flake bump
    const chassisMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      metalness: 0.72,
      roughness: 0.24,
      bumpMap: textures.paintFlakeBump,
      bumpScale: 0.008,
      envMapIntensity: 1.35
    });

    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xf5a623,
      metalness: 0.45,
      roughness: 0.38
    });

    const carbonMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.carbon,
      metalness: 0.35,
      roughness: 0.42
    });

    const gunMetalMat = new THREE.MeshStandardMaterial({
      color: 0x2c323b,
      metalness: 0.82,
      roughness: 0.34
    });

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x0f1a24,
      metalness: 0.95,
      roughness: 0.08,
      envMapIntensity: 1.85
    });

    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x181b20,
      metalness: 0.3,
      roughness: 0.72
    });

    let wheelRadius = 0.42;
    let wheelWidth = 0.34;
    let wheelPositions = [];
    let turretY = 1.48;
    let turretZ = -0.1;
    let lightsInfo;
    let exhaustInfo;
    let engineSmokeZ = 1.85;
    let engineSmokeY = 0.95;

    if (typeId === 'muscle') {
      wheelRadius = 0.42;
      wheelWidth = 0.36;
      wheelPositions = [
        [-1.08, wheelRadius, 1.42, true],
        [1.08, wheelRadius, 1.42, true],
        [-1.12, wheelRadius, -1.42, false],
        [1.12, wheelRadius, -1.42, false]
      ];
      // Aggressive fastback sculpted profile (+X is front before rotateY)
      const hull = new THREE.Mesh(
        makeExtrudedProfile([
          [-2.35, 0.38], [2.36, 0.38], [2.46, 0.62], [2.34, 0.92],
          [1.05, 0.98], [0.58, 1.44], [-0.95, 1.46], [-1.95, 1.02], [-2.42, 0.96], [-2.46, 0.56]
        ], 1.86, 0.09),
        chassisMat
      );
      hull.castShadow = true;
      hull.receiveShadow = true;
      bodyPivot.add(hull);

      // Dark lower skirt + splitter + diffuser
      const chassisBase = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.24, 4.92), trimMat);
      chassisBase.position.set(0, 0.34, 0);
      chassisBase.castShadow = true;
      bodyPivot.add(chassisBase);

      // Flared muscle wheel arches
      wheelPositions.forEach(([wx, , wz]) => {
        const arch = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.46, 1.1), trimMat);
        arch.position.set(wx > 0 ? 0.96 : -0.96, 0.62, wz);
        bodyPivot.add(arch);
      });

      // Dual racing stripes
      [-0.24, 0.24].forEach((sx) => {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 4.65), carbonMat);
        stripe.position.set(sx, 1.005, 0.02);
        bodyPivot.add(stripe);
      });

      // Supercharger blower hood scoop
      const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.26, 0.78), gunMetalMat);
      scoop.position.set(0, 1.14, 1.32);
      scoop.castShadow = true;
      bodyPivot.add(scoop);
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.08), accentMat);
      intake.position.set(0, 1.16, 1.72);
      bodyPivot.add(intake);

      // Front armored ram bullbar
      const ram = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.28, 0.2), gunMetalMat);
      ram.position.set(0, 0.56, 2.52);
      bodyPivot.add(ram);
      [-0.65, 0.65].forEach((px) => {
        const prong = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.22), accentMat);
        prong.position.set(px, 0.66, 2.58);
        bodyPivot.add(prong);
      });

      // Reflective windshield & rear glass & side windows
      const wind = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 0.68), glassMat);
      wind.position.set(0, 1.24, 0.86);
      wind.rotation.x = -0.82;
      bodyPivot.add(wind);
      const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.64, 0.92), glassMat);
      rearGlass.position.set(0, 1.24, -1.48);
      rearGlass.rotation.set(1.16, 0, 0);
      bodyPivot.add(rearGlass);
      [-0.99, 0.99].forEach((sx) => {
        const sideWin = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.36), glassMat);
        sideWin.position.set(sx, 1.26, -0.18);
        sideWin.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
        bodyPivot.add(sideWin);
      });

      // Ducktail rear spoiler
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.08, 0.36), carbonMat);
      wing.position.set(0, 1.18, -2.26);
      wing.rotation.x = 0.25;
      bodyPivot.add(wing);

      lightsInfo = addLightCluster(bodyPivot, { frontY: 0.72, frontZ: 2.47, frontX: 0.68, rearY: 0.76, rearZ: -2.51, rearX: 0.66 });
      exhaustInfo = addExhaustAndBoost(bodyPivot, [[-0.62, 0.34, -2.48], [-0.4, 0.34, -2.48], [0.4, 0.34, -2.48], [0.62, 0.34, -2.48]]);
      turretY = 1.54;
      turretZ = -0.22;
      engineSmokeZ = 1.95;

    } else if (typeId === 'sports') {
      wheelRadius = 0.39;
      wheelWidth = 0.34;
      wheelPositions = [
        [-1.06, wheelRadius, 1.38, true],
        [1.06, wheelRadius, 1.38, true],
        [-1.1, wheelRadius, -1.36, false],
        [1.1, wheelRadius, -1.36, false]
      ];
      const hull = new THREE.Mesh(
        makeExtrudedProfile([
          [-2.24, 0.32], [2.26, 0.32], [2.42, 0.5], [2.1, 0.76],
          [0.95, 0.86], [0.42, 1.24], [-0.72, 1.26], [-1.52, 0.94], [-2.28, 0.86], [-2.36, 0.44]
        ], 1.84, 0.09),
        chassisMat
      );
      hull.castShadow = true;
      hull.receiveShadow = true;
      bodyPivot.add(hull);

      const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.09, 4.78), carbonMat);
      splitter.position.set(0, 0.28, 0.04);
      bodyPivot.add(splitter);

      // GT Rear Wing with twin struts
      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.07, 0.46), carbonMat);
      wing.position.set(0, 1.28, -2.14);
      wing.rotation.x = 0.14;
      wing.castShadow = true;
      bodyPivot.add(wing);
      [-0.64, 0.64].forEach((sx) => {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.4, 0.24), gunMetalMat);
        strut.position.set(sx, 1.06, -2.06);
        bodyPivot.add(strut);
      });

      const wind = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 0.66), glassMat);
      wind.position.set(0, 1.07, 0.72);
      wind.rotation.x = -0.96;
      bodyPivot.add(wind);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.3, 1.18), glassMat);
      canopy.position.set(0, 1.13, -0.15);
      bodyPivot.add(canopy);

      // Side mirrors
      [-1.08, 1.08].forEach((sx) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.18), carbonMat);
        m.position.set(sx, 0.92, 0.56);
        bodyPivot.add(m);
      });

      lightsInfo = addLightCluster(bodyPivot, { frontY: 0.58, frontZ: 2.38, frontX: 0.7, rearY: 0.68, rearZ: -2.4, rearX: 0.68, headW: 0.42 });
      exhaustInfo = addExhaustAndBoost(bodyPivot, [[-0.24, 0.34, -2.38], [0.24, 0.34, -2.38]]);
      turretY = 1.35;
      turretZ = -0.2;
      engineSmokeZ = 1.75;

    } else if (typeId === 'tank') {
      wheelRadius = 0.56;
      wheelWidth = 0.52;
      wheelPositions = [
        [-1.34, wheelRadius, 1.62, true],
        [1.34, wheelRadius, 1.62, true],
        [-1.34, wheelRadius, -1.56, false],
        [1.34, wheelRadius, -1.56, false]
      ];
      // Armored APC / Tank-like combat chassis
      const lower = new THREE.Mesh(
        makeExtrudedProfile([
          [-2.62, 0.56], [2.62, 0.56], [2.8, 0.92], [2.52, 1.34],
          [1.35, 1.44], [0.95, 1.98], [-1.72, 1.98], [-2.52, 1.48], [-2.74, 0.92]
        ], 2.16, 0.1),
        chassisMat
      );
      lower.castShadow = true;
      lower.receiveShadow = true;
      bodyPivot.add(lower);

      // Sloped steel side skirt armor plates
      [-1.22, 1.22].forEach((sx) => {
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.68, 2.2), gunMetalMat);
        plate.position.set(sx, 0.96, 0.04);
        plate.castShadow = true;
        bodyPivot.add(plate);
        const era = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 1.6), accentMat);
        era.position.set(sx, 1.12, 0.04);
        bodyPivot.add(era);
      });

      // Heavy front plow / dozer ram
      const plow = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.58, 0.26), gunMetalMat);
      plow.position.set(0, 0.68, 2.86);
      plow.rotation.x = 0.25;
      plow.castShadow = true;
      bodyPivot.add(plow);

      // Armored slit windshield
      const slit = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.28, 0.1), glassMat);
      slit.position.set(0, 1.68, 1.18);
      slit.rotation.x = -0.5;
      bodyPivot.add(slit);

      // Armored rear hatch door, reinforced bumper, jerry cans, hazard chevron strip, antenna & tow shackles
      const rearDoor = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.92, 0.14), gunMetalMat);
      rearDoor.position.set(0, 1.38, -2.52);
      bodyPivot.add(rearDoor);
      const rearWindow = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.28, 0.08), glassMat);
      rearWindow.position.set(0, 1.62, -2.58);
      bodyPivot.add(rearWindow);
      const doorSeam = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, 0.08), trimMat);
      doorSeam.position.set(0, 1.38, -2.57);
      bodyPivot.add(doorSeam);
      const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.34, 0.28), gunMetalMat);
      rearBumper.position.set(0, 0.64, -2.74);
      bodyPivot.add(rearBumper);
      const hazardRear = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.16, 0.08), new THREE.MeshStandardMaterial({ map: textures.barrier, roughness: 0.7 }));
      hazardRear.position.set(0, 0.86, -2.68);
      bodyPivot.add(hazardRear);
      [-0.78, 0.78].forEach((sx) => {
        const shackle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.18), accentMat);
        shackle.position.set(sx, 0.62, -2.88);
        bodyPivot.add(shackle);
        const vent = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.09), trimMat);
        vent.position.set(sx * 1.18, 1.36, -2.48);
        bodyPivot.add(vent);
      });
      // Spare jerry fuel rack & roof whip antenna
      const jerry = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.46, 0.22), new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.55, metalness: 0.35 }));
      jerry.position.set(-0.56, 1.38, -2.64);
      bodyPivot.add(jerry);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 1.3, 6), gunMetalMat);
      ant.position.set(0.88, 2.58, -1.62);
      bodyPivot.add(ant);
      const mudFlapL = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.38, 0.08), trimMat);
      mudFlapL.position.set(-1.34, 0.36, -2.26);
      const mudFlapR = mudFlapL.clone();
      mudFlapR.position.x = 1.34;
      bodyPivot.add(mudFlapL, mudFlapR);

      // Roof light bar
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.18), trimMat);
      bar.position.set(0, 2.08, 0.92);
      bodyPivot.add(bar);
      const led = new THREE.Mesh(
        new THREE.BoxGeometry(1.36, 0.08, 0.06),
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe4a0, emissiveIntensity: 2.2 })
      );
      led.position.set(0, 2.08, 1.02);
      bodyPivot.add(led);

      lightsInfo = addLightCluster(bodyPivot, { frontY: 1.08, frontZ: 2.75, frontX: 0.78, rearY: 1.15, rearZ: -2.74, rearX: 0.82 });
      exhaustInfo = addExhaustAndBoost(bodyPivot, [[-0.86, 1.72, -1.86], [0.86, 1.72, -1.86], [-0.6, 0.72, -2.72], [0.6, 0.72, -2.72]]);
      turretY = 2.08;
      turretZ = -0.45;
      engineSmokeZ = 2.1;
      engineSmokeY = 1.38;

    } else if (typeId === 'suv') {
      wheelRadius = 0.5;
      wheelWidth = 0.42;
      wheelPositions = [
        [-1.18, wheelRadius, 1.5, true],
        [1.18, wheelRadius, 1.5, true],
        [-1.18, wheelRadius, -1.48, false],
        [1.18, wheelRadius, -1.48, false]
      ];
      const hull = new THREE.Mesh(
        makeExtrudedProfile([
          [-2.38, 0.48], [2.42, 0.48], [2.52, 0.78], [2.36, 1.18],
          [0.98, 1.24], [0.62, 1.88], [-2.12, 1.88], [-2.42, 1.2], [-2.48, 0.78]
        ], 1.98, 0.08),
        chassisMat
      );
      hull.castShadow = true;
      hull.receiveShadow = true;
      bodyPivot.add(hull);

      // Lifted steel skid plate & bull bar
      const skid = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 4.92), trimMat);
      skid.position.set(0, 0.48, 0);
      bodyPivot.add(skid);
      const bull = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.42, 0.18), gunMetalMat);
      bull.position.set(0, 0.88, 2.58);
      bodyPivot.add(bull);

      // Roof rack + spare rear wheel
      const rack = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.12, 1.85), trimMat);
      rack.position.set(0, 1.98, -0.78);
      bodyPivot.add(rack);
      const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 16), new THREE.MeshStandardMaterial({ color: 0x1a1d21, roughness: 0.9 }));
      spare.rotation.x = Math.PI / 2;
      spare.position.set(0, 1.18, -2.56);
      bodyPivot.add(spare);

      // Glass windows
      const wind = new THREE.Mesh(new THREE.PlaneGeometry(1.74, 0.72), glassMat);
      wind.position.set(0, 1.56, 0.84);
      wind.rotation.x = -0.5;
      bodyPivot.add(wind);
      [-1.08, 1.08].forEach((sx) => {
        const sw = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.48), glassMat);
        sw.position.set(sx, 1.56, -0.68);
        sw.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
        bodyPivot.add(sw);
      });

      lightsInfo = addLightCluster(bodyPivot, { frontY: 0.96, frontZ: 2.54, frontX: 0.74, rearY: 1.02, rearZ: -2.52, rearX: 0.78 });
      exhaustInfo = addExhaustAndBoost(bodyPivot, [[-0.64, 0.54, -2.48], [0.64, 0.54, -2.48]]);
      turretY = 2.02;
      turretZ = 0.05;
      engineSmokeZ = 1.95;
      engineSmokeY = 1.25;

    } else {
      // SPECTRE Supercar
      wheelRadius = 0.4;
      wheelWidth = 0.36;
      wheelPositions = [
        [-1.12, wheelRadius, 1.44, true],
        [1.12, wheelRadius, 1.44, true],
        [-1.16, wheelRadius, -1.44, false],
        [1.16, wheelRadius, -1.44, false]
      ];
      const hull = new THREE.Mesh(
        makeExtrudedProfile([
          [-2.36, 0.28], [2.25, 0.28], [2.52, 0.42], [2.05, 0.68],
          [0.98, 0.82], [0.35, 1.18], [-0.95, 1.18], [-1.72, 0.84], [-2.42, 0.76], [-2.48, 0.4]
        ], 1.94, 0.08),
        chassisMat
      );
      hull.castShadow = true;
      hull.receiveShadow = true;
      bodyPivot.add(hull);

      // Carbon aero splitter & side intake blades
      const aero = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.08, 4.96), carbonMat);
      aero.position.set(0, 0.24, 0.04);
      bodyPivot.add(aero);

      // Sleek fighter-jet glass canopy
      const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.84, 18, 12), glassMat);
      canopy.scale.set(0.95, 0.46, 1.55);
      canopy.position.set(0, 0.96, 0.05);
      bodyPivot.add(canopy);

      // Swan-neck hyper wing
      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.07, 0.52), carbonMat);
      wing.position.set(0, 1.24, -2.26);
      wing.rotation.x = 0.16;
      bodyPivot.add(wing);
      [-0.42, 0.42].forEach((sx) => {
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.28), accentMat);
        s.position.set(sx, 1.0, -2.18);
        bodyPivot.add(s);
      });

      // Signature LED blade lightbar accents
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(1.76, 0.05, 0.08),
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x38bdf8, emissiveIntensity: 2.0 })
      );
      blade.position.set(0, 0.56, 2.48);
      bodyPivot.add(blade);

      lightsInfo = addLightCluster(bodyPivot, { frontY: 0.48, frontZ: 2.5, frontX: 0.72, rearY: 0.62, rearZ: -2.48, rearX: 0.74, headW: 0.45 });
      exhaustInfo = addExhaustAndBoost(bodyPivot, [[-0.2, 0.48, -2.46], [0, 0.48, -2.46], [0.2, 0.48, -2.46]]);
      turretY = 1.32;
      turretZ = -0.58;
      engineSmokeZ = -1.6;
      engineSmokeY = 0.88;
    }

    // Add 4 high-detail wheel assemblies
    const wheels = wheelPositions.map(([wx, wy, wz, isFront]) => {
      const w = createWheelMesh(wheelRadius, wheelWidth, textures, typeId === 'tank' ? 0x3f474f : 0xd6dce4, typeId === 'tank' ? 6 : 5);
      w.group.position.set(wx, wy, wz);
      w.isFront = isFront;
      w.baseY = wy;
      w.localX = wx;
      w.localZ = wz;
      root.add(w.group);
      return w;
    });

    // Articulated combat weapon turret
    const weaponMounts = {
      mg: createWeaponTurret('mg', gunMetalMat, accentMat),
      rocket: createWeaponTurret('rocket', gunMetalMat, accentMat),
      energy: createWeaponTurret('energy', gunMetalMat, accentMat)
    };
    const turretPivot = new THREE.Group();
    turretPivot.position.set(0, turretY, turretZ);
    Object.entries(weaponMounts).forEach(([k, m]) => {
      m.turret.visible = (k === (opts.weapon || spec.defaultWeapon));
      turretPivot.add(m.turret);
    });
    bodyPivot.add(turretPivot);

    // Energy Shield bubble overlay (active during Shield power-up or Bastion Special)
    const shieldMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(Math.max(spec.halfLength, 2.55) * 1.08, 2),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        wireframe: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    shieldMesh.scale.set(0.75, 0.56, 1.08);
    shieldMesh.position.y = 1.05;
    shieldMesh.visible = false;
    bodyPivot.add(shieldMesh);

    const shieldWire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(Math.max(spec.halfLength, 2.55) * 1.1, 1),
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.28,
        wireframe: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    shieldMesh.add(shieldWire);

    // Ground contact shadow blob (extra crisp grounding under car even on LOW graphics)
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 64;
    shadowCanvas.height = 64;
    const sctx = shadowCanvas.getContext('2d');
    const sg = sctx.createRadialGradient(32, 32, 4, 32, 32, 31);
    sg.addColorStop(0, 'rgba(0,0,0,0.65)');
    sg.addColorStop(0.65, 'rgba(0,0,0,0.32)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 64, 64);
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(spec.halfWidth * 2.7, spec.halfLength * 2.55),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.04;
    root.add(contactShadow);

    const activeWeaponKey = opts.weapon || spec.defaultWeapon;

    return {
      typeId,
      spec,
      root,
      bodyPivot,
      wheels,
      turretPivot,
      weaponMounts,
      activeWeaponKey,
      setActiveWeapon(key) {
        const mapped = key === 'mine' ? this.activeWeaponKey : key;
        if (!weaponMounts[mapped]) return;
        this.activeWeaponKey = mapped;
        Object.entries(weaponMounts).forEach(([k, m]) => {
          m.turret.visible = (k === mapped);
        });
      },
      getMuzzleWorldPos(out) {
        const mount = weaponMounts[this.activeWeaponKey] || weaponMounts.mg;
        mount.muzzleOffset.updateWorldMatrix(true, false);
        return mount.muzzleOffset.getWorldPosition(out);
      },
      recoilBarrel(amount) {
        const mount = weaponMounts[this.activeWeaponKey] || weaponMounts.mg;
        mount.barrelGroup.position.z = -amount;
      },
      setPaint(hex) {
        chassisMat.color.set(hex);
      },
      chassisMat,
      brakeLights: lightsInfo.brakeLights,
      headlights: lightsInfo.headlights,
      exhaustPoints: exhaustInfo.exhaustPoints,
      boostFlames: exhaustInfo.boostFlames,
      shieldMesh,
      contactShadow,
      engineSmokeLocal: new THREE.Vector3(0, engineSmokeY, engineSmokeZ)
    };
  }

  global.IDVehicles = { SPECS, PAINT_SWATCHES, buildVehicle };
})(window);
