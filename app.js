function fatal(msg) {
  const canvasWrap = document.getElementById("canvas");
  if (canvasWrap) {
    canvasWrap.innerHTML = `<div style="padding:16px;color:#ffcc7f;font-size:14px;">${msg}</div>`;
  }
  console.error(msg);
}

if (typeof THREE === "undefined") {
  fatal("Three.js failed to load. If you opened the file directly, try a local server or allow remote scripts.");
}

const inputs = {
  wingspan: document.getElementById("wingspan"),
  rootChord: document.getElementById("rootChord"),
  tipChord: document.getElementById("tipChord"),
  sweep: document.getElementById("sweep"),
  mass: document.getElementById("mass"),
  batteryWh: document.getElementById("batteryWh"),
  motorEff: document.getElementById("motorEff"),
  propEff: document.getElementById("propEff"),
  solarCoverage: document.getElementById("solarCoverage"),
  solarEff: document.getElementById("solarEff"),
  irradiance: document.getElementById("irradiance"),
  cd0: document.getElementById("cd0"),
  k: document.getElementById("k"),
  clMax: document.getElementById("clMax"),
  rho: document.getElementById("rho"),
  cruiseV: document.getElementById("cruiseV"),
};

const resultsEl = document.getElementById("results");

const scene = new THREE.Scene();
scene.background = new THREE.Color("#0c1118");

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 2000);
camera.position.set(6, 3.5, 8);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);

const canvasWrap = document.getElementById("canvas");
if (!canvasWrap) fatal("Canvas container not found.");
canvasWrap.appendChild(renderer.domElement);

if (!THREE.OrbitControls) {
  fatal("OrbitControls failed to load. Check network access to unpkg.");
}
const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const light = new THREE.DirectionalLight("#dbe7ff", 1.1);
light.position.set(8, 10, 6);
scene.add(light);
scene.add(new THREE.AmbientLight("#5d6b7f", 0.4));

const grid = new THREE.GridHelper(20, 20, "#1e2a3b", "#151f2d");
grid.position.y = -0.4;
scene.add(grid);

let wingMesh;

function createWingGeometry({ wingspan, rootChord, tipChord, sweepDeg, thickness = 0.06 }) {
  const halfSpan = wingspan / 2;
  const sweep = THREE.MathUtils.degToRad(sweepDeg);
  const sweepOffset = Math.tan(sweep) * halfSpan;

  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0, rootChord);
  shape.lineTo(halfSpan, sweepOffset + tipChord);
  shape.lineTo(halfSpan, sweepOffset);
  shape.lineTo(0, 0);

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
  });
  extrude.rotateX(Math.PI / 2);
  extrude.translate(0, thickness * -0.5, 0);

  const material = new THREE.MeshStandardMaterial({
    color: "#7ff0c3",
    metalness: 0.1,
    roughness: 0.35,
    transparent: true,
    opacity: 0.85,
  });

  const half = new THREE.Mesh(extrude, material);
  const mirror = half.clone();
  mirror.scale.x = -1;

  const group = new THREE.Group();
  group.add(half, mirror);
  return group;
}

function rebuildWing() {
  if (wingMesh) {
    scene.remove(wingMesh);
    wingMesh.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
  }

  const wingspan = Number(inputs.wingspan.value);
  const rootChord = Number(inputs.rootChord.value);
  const tipChord = Number(inputs.tipChord.value);
  const sweep = Number(inputs.sweep.value);

  wingMesh = createWingGeometry({ wingspan, rootChord, tipChord, sweepDeg: sweep });
  wingMesh.position.y = 0.4;
  scene.add(wingMesh);
}

function fmt(value, unit = "") {
  if (!Number.isFinite(value)) return "—";
  return `${value.toFixed(2)}${unit}`;
}

function updateResults() {
  const wingspan = Number(inputs.wingspan.value);
  const rootChord = Number(inputs.rootChord.value);
  const tipChord = Number(inputs.tipChord.value);
  const sweep = Number(inputs.sweep.value);
  const mass = Number(inputs.mass.value);
  const batteryWh = Number(inputs.batteryWh.value);
  const motorEff = Number(inputs.motorEff.value);
  const propEff = Number(inputs.propEff.value);
  const solarCoverage = Number(inputs.solarCoverage.value);
  const solarEff = Number(inputs.solarEff.value);
  const irradiance = Number(inputs.irradiance.value);
  const cd0 = Number(inputs.cd0.value);
  const k = Number(inputs.k.value);
  const clMax = Number(inputs.clMax.value);
  const rho = Number(inputs.rho.value);
  const cruiseV = Number(inputs.cruiseV.value);

  const wingArea = wingspan * (rootChord + tipChord) / 2;
  const aspectRatio = wingspan ** 2 / wingArea;
  const weight = mass * 9.81;
  const wingLoading = weight / wingArea;

  const cl = (2 * weight) / (rho * cruiseV ** 2 * wingArea);
  const cd = cd0 + k * cl ** 2;
  const drag = 0.5 * rho * cruiseV ** 2 * wingArea * cd;

  const shaftPower = drag * cruiseV / Math.max(propEff, 0.01);
  const electricalPower = shaftPower / Math.max(motorEff, 0.01);

  const solarArea = wingArea * solarCoverage;
  const solarPower = irradiance * solarArea * solarEff;
  const netPower = Math.max(electricalPower - solarPower, 0);

  const batteryJ = batteryWh * 3600;
  const endurance = netPower > 1 ? batteryJ / netPower : Infinity;
  const range = endurance * cruiseV;

  const clStar = Math.sqrt(cd0 / k);
  const ldMax = 1 / (2 * Math.sqrt(cd0 * k));
  const vLdMax = Math.sqrt((2 * weight) / (rho * wingArea * clStar));
  const clMinP = Math.sqrt((3 * cd0) / k);
  const vMinP = Math.sqrt((2 * weight) / (rho * wingArea * clMinP));

  const stallV = Math.sqrt((2 * weight) / (rho * wingArea * clMax));

  resultsEl.innerHTML = `
    <div><span>Planform area</span><span class="mono">${fmt(wingArea, " m²")}</span></div>
    <div><span>Aspect ratio</span><span class="mono">${fmt(aspectRatio, "")}</span></div>
    <div><span>Wing loading</span><span class="mono">${fmt(wingLoading, " N/m²")}</span></div>
    <div><span>Stall speed</span><span class="mono">${fmt(stallV, " m/s")}</span></div>
    <div><span>CL at cruise</span><span class="mono">${fmt(cl, "")}</span></div>
    <div><span>CD at cruise</span><span class="mono">${fmt(cd, "")}</span></div>
    <div><span>Drag at cruise</span><span class="mono">${fmt(drag, " N")}</span></div>
    <div><span>Electrical power</span><span class="mono">${fmt(electricalPower, " W")}</span></div>
    <div><span>Solar power</span><span class="mono">${fmt(solarPower, " W")}</span></div>
    <div><span>Net power</span><span class="mono">${fmt(netPower, " W")}</span></div>
    <div><span>Endurance</span><span class="mono">${fmt(endurance / 3600, " h")}</span></div>
    <div><span>Range</span><span class="mono">${fmt(range / 1000, " km")}</span></div>
    <div><span>Max L/D</span><span class="mono">${fmt(ldMax, "")}</span></div>
    <div><span>V @ max L/D</span><span class="mono">${fmt(vLdMax, " m/s")}</span></div>
    <div><span>V @ min power</span><span class="mono">${fmt(vMinP, " m/s")}</span></div>
    <div><span>Sweep (deg)</span><span class="mono">${fmt(sweep, "°")}</span></div>
  `;
}

function onResize() {
  const { clientWidth, clientHeight } = canvasWrap;
  if (clientWidth === 0 || clientHeight === 0) {
    console.warn("Canvas size is zero; layout may not have loaded yet.");
  }
  renderer.setSize(Math.max(clientWidth, 1), Math.max(clientHeight, 1), false);
  camera.aspect = clientWidth / clientHeight;
  camera.updateProjectionMatrix();
}

function animate() {
  requestAnimationFrame(animate);
  if (wingMesh) wingMesh.rotation.y += 0.0015;
  controls.update();
  renderer.render(scene, camera);
}

Object.values(inputs).forEach((input) => {
  input.addEventListener("input", () => {
    rebuildWing();
    updateResults();
  });
});

window.addEventListener("resize", onResize);

rebuildWing();
updateResults();
onResize();
animate();
