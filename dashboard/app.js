// ===== MPU6050 Dashboard - Web Serial API + Kalman Filter =====

// ---- State ----
let port = null;
let reader = null;
let readableStreamClosed = null;
let isConnected = false;
let isPaused = false;
let lineBuffer = '';
let dataCount = 0;
let lastCountTime = Date.now();
let dataRate = 0;

// Chart data buffers (last 200 points)
const MAX_POINTS = 200;
const accelData = { x: [], y: [], z: [] };
const gyroData = { x: [], y: [], z: [] };
const pitchData = { raw: [], filtered: [] };
const rollData = { raw: [], filtered: [] };

// ---- DOM Elements ----
const connectBtn = document.getElementById('connectBtn');
const statusIndicator = document.getElementById('statusIndicator');
const statusText = document.getElementById('statusText');
const clearLogBtn = document.getElementById('clearLogBtn');
const pauseLogBtn = document.getElementById('pauseLogBtn');
const logContainer = document.getElementById('logContainer');
const dataRateEl = document.getElementById('dataRate');

// Value displays
const accelXEl = document.getElementById('accelX');
const accelYEl = document.getElementById('accelY');
const accelZEl = document.getElementById('accelZ');
const gyroXEl = document.getElementById('gyroX');
const gyroYEl = document.getElementById('gyroY');
const gyroZEl = document.getElementById('gyroZ');
const tempValueEl = document.getElementById('tempValue');

// Kalman displays
const rawPitchEl = document.getElementById('rawPitch');
const filteredPitchEl = document.getElementById('filteredPitch');
const rawRollEl = document.getElementById('rawRoll');
const filteredRollEl = document.getElementById('filteredRoll');

// Bars
const barAX = document.getElementById('barAX');
const barAY = document.getElementById('barAY');
const barAZ = document.getElementById('barAZ');
const barGX = document.getElementById('barGX');
const barGY = document.getElementById('barGY');
const barGZ = document.getElementById('barGZ');
const tempGauge = document.getElementById('tempGauge');

// Kalman meter bars
const rawPitchBar = document.getElementById('rawPitchBar');
const filteredPitchBar = document.getElementById('filteredPitchBar');
const rawRollBar = document.getElementById('rawRollBar');
const filteredRollBar = document.getElementById('filteredRollBar');

// Canvases
const accelCanvas = document.getElementById('accelChart');
const gyroCanvas = document.getElementById('gyroChart');
const pitchCanvas = document.getElementById('pitchChart');
const rollCanvas = document.getElementById('rollChart');

// Flight Indicators
const flightAltEl = document.getElementById('flightAlt');
const flightVelEl = document.getElementById('flightVel');
const flightPhaseEl = document.getElementById('flightPhase');
const resetFlightBtn = document.getElementById('resetFlightBtn');

// Three.js Container
const airplaneContainer = document.getElementById('airplaneContainer');

// Rocket Physics State
let rocketState = {
    alt: 0.0,
    vel: 0.0,
    mass: 25.0,
    phase: 'BEKLEME'
};
let lastPhysicsTime = 0;

// ---- Check Web Serial API support ----
if (!('serial' in navigator)) {
    const warning = document.createElement('div');
    warning.className = 'no-serial-warning';
    warning.innerHTML = `
        <div class="warning-box">
            <h2>⚠️ Web Serial API Desteklenmiyor</h2>
            <p>Bu dashboard Web Serial API kullanır. Lütfen <strong>Google Chrome</strong> veya <strong>Microsoft Edge</strong> tarayıcısını kullanın.</p>
            <p>Chrome'da <code>chrome://flags/#enable-experimental-web-platform-features</code> adresini kontrol edin.</p>
        </div>
    `;
    document.body.appendChild(warning);
}

// ---- Serial Connection ----
connectBtn.addEventListener('click', async () => {
    if (isConnected) {
        await disconnectSerial();
    } else {
        await connectSerial();
    }
});

async function connectSerial() {
    try {
        port = await navigator.serial.requestPort();
        await port.open({ baudRate: 115200 });

        isConnected = true;
        updateConnectionUI(true);

        const decoder = new TextDecoderStream();
        readableStreamClosed = port.readable.pipeTo(decoder.writable);
        reader = decoder.readable.getReader();

        readLoop();
    } catch (err) {
        console.error('Bağlantı hatası:', err);
        if (err.name !== 'NotFoundError') {
            alert('Bağlantı hatası: ' + err.message);
        }
    }
}

async function disconnectSerial() {
    try {
        if (reader) {
            await reader.cancel();
            await readableStreamClosed.catch(() => {});
            reader = null;
        }
        if (port) {
            await port.close();
            port = null;
        }
    } catch (err) {
        console.error('Bağlantı kesme hatası:', err);
    }
    isConnected = false;
    updateConnectionUI(false);
}

async function readLoop() {
    try {
        while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value) {
                lineBuffer += value;
                const lines = lineBuffer.split('\n');
                lineBuffer = lines.pop();

                for (const line of lines) {
                    processLine(line.trim());
                }
            }
        }
    } catch (err) {
        if (err.name !== 'TypeError' && err.name !== 'NetworkError') {
            console.error('Okuma hatası:', err);
        }
    }
    isConnected = false;
    updateConnectionUI(false);
}

function updateConnectionUI(connected) {
    if (connected) {
        statusIndicator.className = 'status-indicator connected';
        statusText.textContent = 'Bağlı';
        connectBtn.querySelector('span').textContent = 'Bağlantıyı Kes';
        connectBtn.classList.add('connected-btn');
    } else {
        statusIndicator.className = 'status-indicator disconnected';
        statusText.textContent = 'Bağlantı Yok';
        connectBtn.querySelector('span').textContent = 'Bağlan';
        connectBtn.classList.remove('connected-btn');
    }
}

// ---- Data Processing ----
function processLine(line) {
    if (!line.startsWith('{')) return;

    try {
        const data = JSON.parse(line);

        dataCount++;
        const now = Date.now();
        if (now - lastCountTime >= 1000) {
            dataRate = dataCount;
            dataCount = 0;
            lastCountTime = now;
            dataRateEl.textContent = `${dataRate} veri/sn`;
        }

        updateValues(data);
        updateBars(data);
        updateKalmanDisplay(data);
        updateChartData(data);
        updateRocketPhysics(data);
        updateLog(data);
    } catch (err) {
        // Skip malformed JSON
    }
}

function updateValues(data) {
    animateValue(accelXEl, data.ax, 3);
    animateValue(accelYEl, data.ay, 3);
    animateValue(accelZEl, data.az, 3);
    animateValue(gyroXEl, data.gx, 2);
    animateValue(gyroYEl, data.gy, 2);
    animateValue(gyroZEl, data.gz, 2);
    tempValueEl.textContent = data.temp.toFixed(1);
}

function animateValue(el, val, decimals) {
    el.textContent = val.toFixed(decimals);
    el.classList.add('updated');
    setTimeout(() => el.classList.remove('updated'), 150);
}

function updateBars(data) {
    barAX.style.width = mapToPercent(data.ax, -2, 2) + '%';
    barAY.style.width = mapToPercent(data.ay, -2, 2) + '%';
    barAZ.style.width = mapToPercent(data.az, -2, 2) + '%';

    barGX.style.width = mapToPercent(data.gx, -250, 250) + '%';
    barGY.style.width = mapToPercent(data.gy, -250, 250) + '%';
    barGZ.style.width = mapToPercent(data.gz, -250, 250) + '%';

    tempGauge.style.width = mapToPercent(data.temp, -10, 85) + '%';
}

function updateKalmanDisplay(data) {
    if (data.pitch === undefined) return;

    // Update text values
    rawPitchEl.textContent = data.rawPitch.toFixed(2) + '°';
    filteredPitchEl.textContent = data.pitch.toFixed(2) + '°';
    rawRollEl.textContent = data.rawRoll.toFixed(2) + '°';
    filteredRollEl.textContent = data.roll.toFixed(2) + '°';

    // Update meter bars (-90° to +90° mapped to position)
    const meterWidth = 4; // % width of the indicator
    const rawPitchPos = mapToPercent(data.rawPitch, -90, 90);
    const filtPitchPos = mapToPercent(data.pitch, -90, 90);
    const rawRollPos = mapToPercent(data.rawRoll, -90, 90);
    const filtRollPos = mapToPercent(data.roll, -90, 90);

    rawPitchBar.style.left = Math.max(0, rawPitchPos - meterWidth / 2) + '%';
    rawPitchBar.style.width = meterWidth + '%';
    filteredPitchBar.style.left = Math.max(0, filtPitchPos - meterWidth / 2) + '%';
    filteredPitchBar.style.width = meterWidth + '%';

    rawRollBar.style.left = Math.max(0, rawRollPos - meterWidth / 2) + '%';
    rawRollBar.style.width = meterWidth + '%';
    filteredRollBar.style.left = Math.max(0, filtRollPos - meterWidth / 2) + '%';
    filteredRollBar.style.width = meterWidth + '%';
}

function mapToPercent(val, min, max) {
    return Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
}

function updateChartData(data) {
    accelData.x.push(data.ax);
    accelData.y.push(data.ay);
    accelData.z.push(data.az);
    gyroData.x.push(data.gx);
    gyroData.y.push(data.gy);
    gyroData.z.push(data.gz);

    if (data.pitch !== undefined) {
        pitchData.raw.push(data.rawPitch);
        pitchData.filtered.push(data.pitch);
        rollData.raw.push(data.rawRoll);
        rollData.filtered.push(data.roll);
    }

    // Trim to MAX_POINTS
    for (const axis of ['x', 'y', 'z']) {
        if (accelData[axis].length > MAX_POINTS) accelData[axis].shift();
        if (gyroData[axis].length > MAX_POINTS) gyroData[axis].shift();
    }
    for (const key of ['raw', 'filtered']) {
        if (pitchData[key].length > MAX_POINTS) pitchData[key].shift();
        if (rollData[key].length > MAX_POINTS) rollData[key].shift();
    }
}

// ---- Mechanical Transformation & Integration ----
function updateRocketPhysics(data) {
    if (data.laz === undefined) return;

    const now = Date.now();
    if (lastPhysicsTime === 0) {
        lastPhysicsTime = now;
        return;
    }
    
    // Time delta in seconds
    let dt = (now - lastPhysicsTime) / 1000.0;
    if (dt > 0.1) dt = 0.02; // prevent huge jumps if paused
    lastPhysicsTime = now;

    // We assume the rocket points along its Z-axis. 
    // lax, lay, laz are linear accelerations (gravity removed) in g's.
    // So thrust acceleration = data.laz * 9.81 m/s^2
    let thrustAcc = data.laz * 9.81;

    // Deadband to ignore small noise
    if (Math.abs(thrustAcc) < 0.3) thrustAcc = 0;

    // State Machine
    if (thrustAcc > 2.0 && rocketState.phase === 'BEKLEME') {
        rocketState.phase = 'ATEŞLEME';
    } else if (rocketState.vel > 0 && thrustAcc <= 0.5 && rocketState.phase === 'ATEŞLEME') {
        rocketState.phase = 'SÜZÜLME';
    } else if (rocketState.vel < 0 && rocketState.alt > 5 && rocketState.phase === 'SÜZÜLME') {
        rocketState.phase = 'DÜŞÜŞ';
    }

    if (rocketState.phase !== 'BEKLEME') {
        // Aerodynamic Drag: F_d = 0.5 * rho * v^2 * Cd * A
        const rho = 1.225;
        const Cd = 0.45;
        const Area = 0.05; // m^2
        const dragForce = 0.5 * rho * (rocketState.vel * rocketState.vel) * Cd * Area;
        const dragAcc = dragForce / rocketState.mass;

        // Net Acceleration
        let netAcc = thrustAcc - (dragAcc * Math.sign(rocketState.vel));
        
        // If falling, we'd normally re-add gravity if we were tracking absolute world pos, 
        // but since our sensor removed 1g, laz *is* the net acceleration relative to earth!
        // So we just integrate it directly.

        // Integration (Euler method)
        rocketState.vel += netAcc * dt;
        rocketState.alt += rocketState.vel * dt;

        // Mass simulation (burn fuel)
        if (rocketState.phase === 'ATEŞLEME' && rocketState.mass > 10.0) {
            rocketState.mass -= 0.5 * dt; 
        }

        // Ground collision
        if (rocketState.alt <= 0) {
            rocketState.alt = 0;
            rocketState.vel = 0;
            if (rocketState.phase === 'DÜŞÜŞ') {
                rocketState.phase = 'BEKLEME';
                rocketState.mass = 25.0; // Reset for next launch
            }
        }
    }

    // Update UI
    flightAltEl.textContent = rocketState.alt.toFixed(1);
    flightVelEl.textContent = rocketState.vel.toFixed(1);
    flightPhaseEl.textContent = rocketState.phase;
    
    if (rocketState.phase === 'ATEŞLEME') {
        flightPhaseEl.style.color = 'var(--accent-red)';
    } else if (rocketState.phase === 'SÜZÜLME') {
        flightPhaseEl.style.color = 'var(--accent-cyan)';
    } else {
        flightPhaseEl.style.color = 'var(--accent-orange)';
    }
}

// ---- Log ----
let logEntryCount = 0;
const MAX_LOG_ENTRIES = 100;

function updateLog(data) {
    if (isPaused) return;

    if (logEntryCount === 0) {
        logContainer.innerHTML = '';
    }

    const entry = document.createElement('div');
    entry.className = 'log-entry';

    const time = new Date().toLocaleTimeString('tr-TR', { hour12: false });

    const pitchInfo = data.pitch !== undefined
        ? ` P:${data.pitch.toFixed(1)}° R:${data.roll.toFixed(1)}°`
        : '';

    entry.innerHTML = `<span class="timestamp">${time}</span>` +
        `<span class="data-ax">A(${data.ax.toFixed(2)}, ${data.ay.toFixed(2)}, ${data.az.toFixed(2)})</span> ` +
        `<span class="data-gy">G(${data.gx.toFixed(1)}, ${data.gy.toFixed(1)}, ${data.gz.toFixed(1)})</span>` +
        `<span style="color:#a855f7">${pitchInfo}</span> ` +
        `${data.temp.toFixed(1)}°C`;

    logContainer.appendChild(entry);
    logEntryCount++;

    while (logContainer.children.length > MAX_LOG_ENTRIES) {
        logContainer.removeChild(logContainer.firstChild);
    }

    logContainer.scrollTop = logContainer.scrollHeight;
}

resetFlightBtn.addEventListener('click', () => {
    rocketState = { alt: 0.0, vel: 0.0, mass: 25.0, phase: 'BEKLEME' };
    flightAltEl.textContent = '0.0';
    flightVelEl.textContent = '0.0';
    flightPhaseEl.textContent = 'BEKLEME';
    flightPhaseEl.style.color = 'var(--accent-orange)';
});

clearLogBtn.addEventListener('click', () => {
    logContainer.innerHTML = '<p class="log-placeholder">Veriler buraya gelecek...</p>';
    logEntryCount = 0;
});

pauseLogBtn.addEventListener('click', () => {
    isPaused = !isPaused;
    pauseLogBtn.textContent = isPaused ? 'Devam' : 'Duraklat';
});

// ---- Chart Drawing ----
function drawChart(canvas, data, minVal, maxVal, label, lineConfigs) {
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();

    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;

    ctx.clearRect(0, 0, w, h);

    // Background
    ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 8);
    ctx.fill();

    const padding = { top: 20, bottom: 25, left: 45, right: 15 };
    const chartW = w - padding.left - padding.right;
    const chartH = h - padding.top - padding.bottom;

    // Grid lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    const gridLines = 5;
    for (let i = 0; i <= gridLines; i++) {
        const y = padding.top + (i / gridLines) * chartH;
        ctx.beginPath();
        ctx.moveTo(padding.left, y);
        ctx.lineTo(w - padding.right, y);
        ctx.stroke();

        const val = maxVal - (i / gridLines) * (maxVal - minVal);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
        ctx.font = '10px "JetBrains Mono"';
        ctx.textAlign = 'right';
        ctx.fillText(val.toFixed(1), padding.left - 6, y + 3);
    }

    // Zero line
    const zeroY = padding.top + ((maxVal - 0) / (maxVal - minVal)) * chartH;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padding.left, zeroY);
    ctx.lineTo(w - padding.right, zeroY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw data lines
    for (const config of lineConfigs) {
        const points = config.data;
        if (!points || points.length < 2) continue;

        ctx.strokeStyle = config.color;
        ctx.lineWidth = config.width || 1.5;
        ctx.lineJoin = 'round';

        if (config.dash) {
            ctx.setLineDash(config.dash);
        } else {
            ctx.setLineDash([]);
        }

        ctx.beginPath();
        for (let i = 0; i < points.length; i++) {
            const x = padding.left + (i / (MAX_POINTS - 1)) * chartW;
            const y = padding.top + ((maxVal - points[i]) / (maxVal - minVal)) * chartH;
            const clampedY = Math.max(padding.top, Math.min(padding.top + chartH, y));
            if (i === 0) ctx.moveTo(x, clampedY);
            else ctx.lineTo(x, clampedY);
        }
        ctx.stroke();

        // Fill area (only for non-dashed lines)
        if (!config.dash && config.fill) {
            ctx.fillStyle = config.fill;
            ctx.lineTo(padding.left + ((points.length - 1) / (MAX_POINTS - 1)) * chartW, padding.top + chartH);
            ctx.lineTo(padding.left, padding.top + chartH);
            ctx.closePath();
            ctx.fill();
        }

        ctx.setLineDash([]);
    }

    // Legend
    ctx.font = '10px "Inter"';
    const legendStartX = w - padding.right - (lineConfigs.length * 70);
    const legendY = padding.top + 5;
    for (let i = 0; i < lineConfigs.length; i++) {
        const config = lineConfigs[i];
        const lx = legendStartX + i * 70;

        if (config.dash) {
            ctx.setLineDash(config.dash);
            ctx.strokeStyle = config.color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(lx, legendY);
            ctx.lineTo(lx + 14, legendY);
            ctx.stroke();
            ctx.setLineDash([]);
        } else {
            ctx.fillStyle = config.color;
            ctx.fillRect(lx, legendY - 1, 14, 3);
        }

        ctx.fillStyle = 'rgba(148, 163, 184, 0.7)';
        ctx.textAlign = 'left';
        ctx.fillText(config.label, lx + 18, legendY + 3);
    }
}

// ---- 3D Rocket with Three.js ----
let scene, camera, renderer, rocket, particles;

function init3D() {
    if (!airplaneContainer) return;

    scene = new THREE.Scene();

    const width = airplaneContainer.clientWidth;
    const height = airplaneContainer.clientHeight;
    camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 1000);
    camera.position.set(0, 8, 18);
    camera.lookAt(0, 2, 0);

    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(window.devicePixelRatio);
    airplaneContainer.appendChild(renderer.domElement);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);

    const dirLight1 = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight1.position.set(10, 10, 10);
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0x22d3ee, 0.5);
    dirLight2.position.set(-10, -10, -10);
    scene.add(dirLight2);

    const gridHelper = new THREE.GridHelper(30, 30, 0x22d3ee, 0xffffff);
    gridHelper.material.opacity = 0.1;
    gridHelper.material.transparent = true;
    gridHelper.position.y = -5;
    scene.add(gridHelper);

    rocket = new THREE.Group();

    const bodyMat = new THREE.MeshPhongMaterial({ color: 0xe2e8f0, shininess: 80 });
    const tipMat = new THREE.MeshPhongMaterial({ color: 0xef4444, shininess: 50 });
    const finMat = new THREE.MeshPhongMaterial({ color: 0xef4444, shininess: 50 });
    const darkMat = new THREE.MeshPhongMaterial({ color: 0x1e293b, shininess: 30 });

    // Main Body
    const fuselageGeo = new THREE.CylinderGeometry(1, 1, 8, 32);
    const fuselage = new THREE.Mesh(fuselageGeo, bodyMat);
    fuselage.position.y = 0;
    rocket.add(fuselage);

    // Nose Cone
    const noseGeo = new THREE.ConeGeometry(1, 3, 32);
    const nose = new THREE.Mesh(noseGeo, tipMat);
    nose.position.y = 5.5;
    rocket.add(nose);

    // Fins
    for (let i = 0; i < 4; i++) {
        const finGeo = new THREE.BoxGeometry(0.2, 2.5, 2.5);
        const fin = new THREE.Mesh(finGeo, finMat);
        fin.position.y = -3;
        fin.position.z = 1.25;
        
        const pivot = new THREE.Group();
        pivot.rotation.y = i * (Math.PI / 2);
        pivot.add(fin);
        rocket.add(pivot);
    }

    // Engine Nozzle
    const nozzleGeo = new THREE.CylinderGeometry(0.8, 1.2, 1, 32);
    const nozzle = new THREE.Mesh(nozzleGeo, darkMat);
    nozzle.position.y = -4.5;
    rocket.add(nozzle);

    scene.add(rocket);

    // Particles for exhaust
    const particleGeo = new THREE.BufferGeometry();
    const particleCount = 150;
    const posArray = new Float32Array(particleCount * 3);
    const velocities = [];

    for(let i=0; i<particleCount * 3; i++) {
        posArray[i] = (Math.random() - 0.5) * 1.5;
    }

    for(let i=0; i<particleCount; i++) {
        velocities.push({
            y: -Math.random() * 0.5 - 0.2,
            x: (Math.random() - 0.5) * 0.2,
            z: (Math.random() - 0.5) * 0.2
        });
    }

    particleGeo.setAttribute('position', new THREE.BufferAttribute(posArray, 3));
    const particleMat = new THREE.PointsMaterial({
        size: 0.6,
        color: 0xf97316,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending
    });

    particles = new THREE.Points(particleGeo, particleMat);
    particles.userData = { velocities: velocities };
    particles.position.y = -5;
    rocket.add(particles);

    window.addEventListener('resize', () => {
        if (!airplaneContainer) return;
        const w = airplaneContainer.clientWidth;
        const h = airplaneContainer.clientHeight;
        renderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    });
}

init3D();

function updateRocket() {
    if (!rocket) return;

    // Pitch & Roll from Kalman
    const pitchDeg = pitchData.filtered.length > 0 ? pitchData.filtered[pitchData.filtered.length - 1] : 0;
    const rollDeg = rollData.filtered.length > 0 ? rollData.filtered[rollData.filtered.length - 1] : 0;

    const pitch = pitchDeg * (Math.PI / 180);
    const roll = rollDeg * (Math.PI / 180);

    // Apply rotation
    // MPU6050 axes to Rocket axes (Rocket stands up on Y axis)
    rocket.rotation.x = pitch;
    rocket.rotation.z = -roll;

    // Rocket altitude translation (visual only)
    let visAlt = rocketState.alt * 0.1; 
    if (visAlt > 10) visAlt = 10; // clamp visual height
    rocket.position.y = visAlt;

    // Particle Animation
    const positions = particles.geometry.attributes.position.array;
    const vels = particles.userData.velocities;
    
    // Check if thrusting
    const isThrusting = (rocketState.phase === 'ATEŞLEME');
    particles.visible = isThrusting;

    if (isThrusting && !isPaused) {
        for(let i=0; i<vels.length; i++) {
            positions[i*3 + 1] += vels[i].y; // y
            positions[i*3] += vels[i].x;     // x
            positions[i*3 + 2] += vels[i].z; // z

            // Reset particle if it goes too far down
            if (positions[i*3 + 1] < -6) {
                positions[i*3 + 1] = 0;
                positions[i*3] = (Math.random() - 0.5) * 1.0;
                positions[i*3 + 2] = (Math.random() - 0.5) * 1.0;
            }
        }
        particles.geometry.attributes.position.needsUpdate = true;
    }

    renderer.render(scene, camera);
}

// ---- Animation Loop ----
function renderLoop() {
    // Raw data charts
    drawChart(accelCanvas, accelData, -2.5, 2.5, 'Accel', [
        { data: accelData.x, color: '#f87171', fill: 'rgba(248, 113, 113, 0.08)', label: 'X' },
        { data: accelData.y, color: '#34d399', fill: 'rgba(52, 211, 153, 0.08)', label: 'Y' },
        { data: accelData.z, color: '#60a5fa', fill: 'rgba(96, 165, 250, 0.08)', label: 'Z' },
    ]);

    drawChart(gyroCanvas, gyroData, -300, 300, 'Gyro', [
        { data: gyroData.x, color: '#f87171', fill: 'rgba(248, 113, 113, 0.08)', label: 'X' },
        { data: gyroData.y, color: '#34d399', fill: 'rgba(52, 211, 153, 0.08)', label: 'Y' },
        { data: gyroData.z, color: '#60a5fa', fill: 'rgba(96, 165, 250, 0.08)', label: 'Z' },
    ]);

    // Kalman comparison charts
    drawChart(pitchCanvas, pitchData, -90, 90, 'Pitch', [
        { data: pitchData.raw, color: 'rgba(239, 68, 68, 0.5)', dash: [4, 3], width: 1, label: 'Ham' },
        { data: pitchData.filtered, color: '#34d399', width: 2, fill: 'rgba(52, 211, 153, 0.06)', label: 'Kalman' },
    ]);

    drawChart(rollCanvas, rollData, -90, 90, 'Roll', [
        { data: rollData.raw, color: 'rgba(239, 68, 68, 0.5)', dash: [4, 3], width: 1, label: 'Ham' },
        { data: rollData.filtered, color: '#22d3ee', width: 2, fill: 'rgba(34, 211, 238, 0.06)', label: 'Kalman' },
    ]);

    updateRocket();
    requestAnimationFrame(renderLoop);
}

renderLoop();
