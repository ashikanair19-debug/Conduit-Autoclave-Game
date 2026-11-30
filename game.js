
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const levelText = document.getElementById("level");
const scoreText = document.getElementById("score");
const timerText = document.getElementById("timer");
const objectivesText = document.getElementById("objectives");
const message = document.getElementById("gameMessage");
const startBtn = document.getElementById("startBtn");
const restartBtn = document.getElementById("restartBtn");
const soundBtn = document.getElementById("soundBtn");

let currentLevel = 1;
let score = 0;
let timeLeft = 60;
let collected = 0;

let gameRunning = false;
let gameOver = false;
let levelChanging = false;

let animationId;
let timerInterval;
let audioContext;
let masterGain;
let ambientNodes = [];
let soundEnabled = true;
let ambientStarted = false;
let nextFootstepAt = 0;
let nextWallBumpAt = 0;
let hazardGraceUntil = 0;
let lastHazardHitAt = 0;

const player = {
    x: 50,
    y: 200,
    width: 30,
    height: 35,
    speed: 4
};

let keys = {};

let targets = [];
let obstacles = [];
let hazards = [];

let exit = {
    x: 735,
    y: 185,
    width: 40,
    height: 80
};

function updateSoundButton() {
    soundBtn.textContent = soundEnabled ? "SOUND: ON" : "SOUND: OFF";
    soundBtn.setAttribute("aria-pressed", String(soundEnabled));
}

function ensureAudio() {
    if (!soundEnabled) return false;
    if (!audioContext) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) {
            soundEnabled = false;
            updateSoundButton();
            message.textContent = "Audio is not supported by this browser.";
            return false;
        }

        audioContext = new AudioContextClass();
        masterGain = audioContext.createGain();
        masterGain.gain.value = 0.7;
        masterGain.connect(audioContext.destination);
    }

    if (audioContext.state === "suspended") {
        audioContext.resume().catch(function (error) {
            console.warn("Game audio could not be resumed:", error);
        });
    }
    return true;
}

function playTone(frequency, duration, type, volume, endFrequency) {
    if (!ensureAudio()) return;

    const now = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type || "sine";
    oscillator.frequency.setValueAtTime(frequency, now);
    if (endFrequency) {
        oscillator.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume || 0.08, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(masterGain);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
}

function playNoise(duration, volume, cutoff) {
    if (!ensureAudio()) return;

    const sampleCount = Math.ceil(audioContext.sampleRate * duration);
    const buffer = audioContext.createBuffer(1, sampleCount, audioContext.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
        samples[i] = Math.random() * 2 - 1;
    }

    const source = audioContext.createBufferSource();
    const filter = audioContext.createBiquadFilter();
    const gain = audioContext.createGain();
    const now = audioContext.currentTime;
    source.buffer = buffer;
    filter.type = "lowpass";
    filter.frequency.value = cutoff || 900;
    gain.gain.setValueAtTime(volume || 0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    source.start(now);
}

function playSound(name) {
    if (!soundEnabled) return;
    if (name === "pickup") {
        playTone(680, 0.13, "sine", 0.09, 1180);
        setTimeout(function () { playTone(1120, 0.12, "sine", 0.06, 1450); }, 75);
    } else if (name === "step") {
        playNoise(0.045, 0.018, 500);
    } else if (name === "bump") {
        playTone(115, 0.12, "triangle", 0.08, 65);
        playNoise(0.09, 0.035, 380);
    } else if (name === "hazard") {
        playTone(190, 0.32, "sawtooth", 0.12, 72);
        playNoise(0.2, 0.06, 700);
    } else if (name === "level") {
        playTone(440, 0.18, "sine", 0.07, 660);
        setTimeout(function () { playTone(660, 0.25, "sine", 0.07, 880); }, 150);
    } else if (name === "win") {
        playTone(523, 0.32, "sine", 0.08, 784);
        setTimeout(function () { playTone(659, 0.36, "sine", 0.08, 988); }, 180);
        setTimeout(function () { playTone(784, 0.55, "sine", 0.08, 1175); }, 360);
    } else if (name === "lose") {
        playTone(250, 0.55, "triangle", 0.1, 90);
    }
}

function startAmbient() {
    if (!ensureAudio()) return;
    if (!ambientStarted) {
        const hum = audioContext.createOscillator();
        const humGain = audioContext.createGain();
        const hiss = audioContext.createBufferSource();
        const hissFilter = audioContext.createBiquadFilter();
        const hissGain = audioContext.createGain();
        const noiseBuffer = audioContext.createBuffer(1, audioContext.sampleRate, audioContext.sampleRate);
        const noiseSamples = noiseBuffer.getChannelData(0);

        for (let i = 0; i < noiseSamples.length; i++) {
            noiseSamples[i] = Math.random() * 2 - 1;
        }

        hum.type = "triangle";
        hum.frequency.value = 54;
        humGain.gain.value = 0;
        hiss.buffer = noiseBuffer;
        hiss.loop = true;
        hissFilter.type = "lowpass";
        hissFilter.frequency.value = 420;
        hissGain.gain.value = 0;
        hum.connect(humGain);
        humGain.connect(masterGain);
        hiss.connect(hissFilter);
        hissFilter.connect(hissGain);
        hissGain.connect(masterGain);
        hum.start();
        hiss.start();
        ambientNodes = [{ source: hum, gain: humGain }, { source: hiss, gain: hissGain }];
        ambientStarted = true;
    }

    ambientNodes.forEach(function (node, index) {
        node.gain.gain.cancelScheduledValues(audioContext.currentTime);
        node.gain.gain.setTargetAtTime(index === 0 ? 0.035 : 0.012, audioContext.currentTime, 0.35);
    });
}

function stopAmbient() {
    if (!audioContext || !ambientStarted) return;
    ambientNodes.forEach(function (node) {
        node.gain.gain.cancelScheduledValues(audioContext.currentTime);
        node.gain.gain.setTargetAtTime(0, audioContext.currentTime, 0.2);
    });
}

function toggleSound() {
    soundEnabled = !soundEnabled;
    updateSoundButton();
    if (soundEnabled) {
        ensureAudio();
        if (gameRunning) startAmbient();
    } else {
        stopAmbient();
        if (masterGain && audioContext) {
            masterGain.gain.setTargetAtTime(0, audioContext.currentTime, 0.04);
        }
    }
    if (soundEnabled && masterGain && audioContext) {
        masterGain.gain.setTargetAtTime(0.7, audioContext.currentTime, 0.04);
    }
}

// Keyboard controls
document.addEventListener("keydown", function (e) {
    keys[e.key.toLowerCase()] = true;
});

document.addEventListener("keyup", function (e) {
    keys[e.key.toLowerCase()] = false;
});

// Level 1
function setupLevel1() {
    currentLevel = 1;
    player.x = 50;
    player.y = 200;

    collected = 0;
    timeLeft = 60;
    hazardGraceUntil = 0;

    targets = [
        { x: 180, y: 100, size: 20 },
        { x: 390, y: 320, size: 20 },
        { x: 600, y: 100, size: 20 }
    ];

    obstacles = [
        { x: 130, y: 170, width: 100, height: 20 },
        { x: 300, y: 80, width: 20, height: 150 },
        { x: 480, y: 230, width: 120, height: 20 }
    ];

    hazards = [];

    updateHUD();
}

// Level 2
function setupLevel2() {
    currentLevel = 2;
    player.x = 50;
    player.y = 200;

    collected = 0;
    timeLeft = 60;
    hazardGraceUntil = 0;

    targets = [
        { x: 200, y: 80, size: 20 },
        { x: 430, y: 330, size: 20 },
        { x: 650, y: 100, size: 20 }
    ];

    obstacles = [
        { x: 150, y: 170, width: 100, height: 20 },
        { x: 320, y: 70, width: 20, height: 170 },
        { x: 520, y: 220, width: 120, height: 20 }
    ];

    hazards = [
        { x: 280, y: 120, width: 25, height: 25, dx: 2 },
        { x: 480, y: 300, width: 25, height: 25, dx: -2 }
    ];

    updateHUD();
}

// Update score and level information
function updateHUD() {
    levelText.textContent = currentLevel;
    scoreText.textContent = score;
    timerText.textContent = timeLeft;
    objectivesText.textContent = collected + "/3";
}

// Collision detection
function isColliding(a, b) {
    return (
        a.x < b.x + b.width &&
        a.x + a.width > b.x &&
        a.y < b.y + b.height &&
        a.y + a.height > b.y
    );
}

// Player movement
function movePlayer() {
    let oldX = player.x;
    let oldY = player.y;

    if (keys["arrowup"] || keys["w"]) player.y -= player.speed;
    if (keys["arrowdown"] || keys["s"]) player.y += player.speed;
    if (keys["arrowleft"] || keys["a"]) player.x -= player.speed;
    if (keys["arrowright"] || keys["d"]) player.x += player.speed;

    // Keep player inside canvas
    player.x = Math.max(0, Math.min(canvas.width - player.width, player.x));
    player.y = Math.max(0, Math.min(canvas.height - player.height, player.y));

    // Wall collision
    for (let wall of obstacles) {
        if (isColliding(player, wall)) {
            player.x = oldX;
            player.y = oldY;
            if (performance.now() > nextWallBumpAt) {
                playSound("bump");
                nextWallBumpAt = performance.now() + 450;
            }
            break;
        }
    }

    if ((player.x !== oldX || player.y !== oldY) && performance.now() > nextFootstepAt) {
        playSound("step");
        nextFootstepAt = performance.now() + 260;
    }
}

// Move hazards in Level 2
function moveHazards() {
    for (let hazard of hazards) {
        hazard.x += hazard.dx;

        if (hazard.x < 250 || hazard.x > 700) {
            hazard.dx *= -1;
        }

        if (performance.now() > hazardGraceUntil && isColliding(player, hazard)) {
            player.x = 50;
            player.y = 200;

            timeLeft = Math.max(0, timeLeft - 3);
            hazardGraceUntil = performance.now() + 1000;
            lastHazardHitAt = hazardGraceUntil;
            playSound("hazard");
            updateHUD();
        }
    }
}

// Collect targets
function collectTargets() {
    for (let i = targets.length - 1; i >= 0; i--) {
        let target = targets[i];

        let targetBox = {
            x: target.x,
            y: target.y,
            width: target.size,
            height: target.size
        };

        if (isColliding(player, targetBox)) {
            targets.splice(i, 1);
            collected++;
            score += 10;
            playSound("pickup");
            updateHUD();
        }
    }
}

// Check exit
function checkExit() {
    if (!isColliding(player, exit)) return;

    if (collected < 3) {
        if (performance.now() - lastHazardHitAt > 800) {
            message.textContent = "Collect all 3 targets before exiting!";
        }
        return;
    }

    if (currentLevel === 1 && !levelChanging) {
        levelChanging = true;
        gameRunning = false;

        message.textContent = "LEVEL 1 COMPLETED! Loading Level 2...";
        playSound("level");
        stopAmbient();

        cancelAnimationFrame(animationId);
        clearInterval(timerInterval);

        setTimeout(function () {
            setupLevel2();
            message.textContent = "LEVEL 2: Collect all targets and reach the exit!";
            levelChanging = false;
            startAmbient();
            startGameLoop();
        }, 1500);
    }

    else if (currentLevel === 2) {
        winGame();
    }
}

// Industrial background
function drawBackground() {
    const floor = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    floor.addColorStop(0, "#25313a");
    floor.addColorStop(0.55, "#1c2831");
    floor.addColorStop(1, "#27343a");
    ctx.fillStyle = floor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Floor grid
    ctx.strokeStyle = "rgba(142, 165, 172, 0.12)";
    ctx.lineWidth = 1;

    for (let x = 0; x < canvas.width; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
    }

    for (let y = 0; y < canvas.height; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
    }

    // Broad steel floor panels, rivets, and fixed perimeter rails.
    ctx.strokeStyle = "rgba(8, 14, 18, 0.45)";
    ctx.lineWidth = 2;
    for (let x = 160; x < canvas.width; x += 160) {
        ctx.beginPath();
        ctx.moveTo(x, 12);
        ctx.lineTo(x, canvas.height - 12);
        ctx.stroke();
        for (let y = 28; y < canvas.height - 20; y += 80) {
            ctx.fillStyle = "rgba(186, 202, 202, 0.4)";
            ctx.beginPath();
            ctx.arc(x + 7, y, 2, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    const rail = ctx.createLinearGradient(0, 0, 0, 12);
    rail.addColorStop(0, "#68777b");
    rail.addColorStop(0.35, "#344247");
    rail.addColorStop(1, "#121a1d");
    ctx.fillStyle = rail;
    ctx.fillRect(0, 0, 800, 12);
    ctx.fillRect(0, 438, 800, 12);
    ctx.fillRect(0, 0, 12, 450);
    ctx.fillRect(788, 0, 12, 450);

    // Pressure-lock exit with a pulsing status lamp.
    const pulse = 0.65 + Math.sin(performance.now() / 240) * 0.15;
    ctx.save();
    ctx.shadowColor = "#37f3a5";
    ctx.shadowBlur = 12 + pulse * 12;
    const door = ctx.createLinearGradient(exit.x, exit.y, exit.x + exit.width, exit.y);
    door.addColorStop(0, "#123a32");
    door.addColorStop(0.5, "#198c68");
    door.addColorStop(1, "#102e2a");
    ctx.fillStyle = door;
    ctx.fillRect(exit.x, exit.y, exit.width, exit.height);
    ctx.restore();
    ctx.strokeStyle = "#66ffc3";
    ctx.lineWidth = 2;
    ctx.strokeRect(exit.x + 3, exit.y + 3, exit.width - 6, exit.height - 6);
    ctx.fillStyle = "#d9fff0";
    ctx.fillRect(exit.x + 8, exit.y + 17, 24, 2);
    ctx.fillRect(exit.x + 8, exit.y + 24, 24, 2);
    ctx.fillStyle = "rgba(87, 255, 187, " + pulse + ")";
    ctx.beginPath();
    ctx.arc(exit.x + exit.width / 2, exit.y + 10, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c8ffe8";
    ctx.font = "bold 11px Arial";
    ctx.textAlign = "center";
    ctx.fillText("AIRLOCK", exit.x + exit.width / 2, exit.y + 60);
    ctx.textAlign = "left";
}

// Draw walls
function drawObstacles() {
    for (let wall of obstacles) {
        const metal = ctx.createLinearGradient(wall.x, wall.y, wall.x, wall.y + wall.height);
        metal.addColorStop(0, "#a2afb0");
        metal.addColorStop(0.18, "#65777a");
        metal.addColorStop(0.5, "#435356");
        metal.addColorStop(1, "#263337");
        ctx.fillStyle = metal;
        ctx.fillRect(wall.x, wall.y, wall.width, wall.height);
        ctx.fillStyle = "rgba(225, 238, 231, 0.32)";
        ctx.fillRect(wall.x + 3, wall.y + 3, Math.max(0, wall.width - 6), 2);
        ctx.strokeStyle = "#b4c2bd";
        ctx.strokeRect(wall.x, wall.y, wall.width, wall.height);
        const boltPositions = wall.width > wall.height
            ? [[wall.x + 6, wall.y + wall.height / 2], [wall.x + wall.width - 6, wall.y + wall.height / 2]]
            : [[wall.x + wall.width / 2, wall.y + 6], [wall.x + wall.width / 2, wall.y + wall.height - 6]];
        boltPositions.forEach(function (bolt) {
            ctx.fillStyle = "#d4dfd9";
            ctx.beginPath();
            ctx.arc(bolt[0], bolt[1], 2, 0, Math.PI * 2);
            ctx.fill();
        });
    }
}

// Draw moving hazards
function drawHazards() {
    for (let hazard of hazards) {
        ctx.save();
        ctx.shadowColor = "#ff572f";
        ctx.shadowBlur = 14;
        const warning = ctx.createLinearGradient(hazard.x, hazard.y, hazard.x, hazard.y + hazard.height);
        warning.addColorStop(0, "#ffb044");
        warning.addColorStop(1, "#b52d22");
        ctx.fillStyle = warning;
        ctx.fillRect(hazard.x, hazard.y, hazard.width, hazard.height);
        ctx.restore();
        ctx.strokeStyle = "#ffd19a";
        ctx.strokeRect(hazard.x, hazard.y, hazard.width, hazard.height);
        ctx.fillStyle = "#fff1d2";
        ctx.font = "bold 15px Arial";
        ctx.textAlign = "center";
        ctx.fillText("!", hazard.x + hazard.width / 2, hazard.y + 18);
        ctx.textAlign = "left";
    }
}

// Draw targets
function drawTargets() {
    for (let target of targets) {
        ctx.fillStyle = "#ffd700";
        const centerX = target.x + target.size / 2;
        const centerY = target.y + target.size / 2;
        const pulse = 0.8 + Math.sin(performance.now() / 190 + target.x) * 0.2;
        ctx.save();
        ctx.shadowColor = "#ffc94d";
        ctx.shadowBlur = 8 + pulse * 12;
        const core = ctx.createRadialGradient(centerX - 3, centerY - 4, 1, centerX, centerY, target.size / 2);
        core.addColorStop(0, "#fffce0");
        core.addColorStop(0.35, "#ffe477");
        core.addColorStop(1, "#b86b19");
        ctx.fillStyle = core;
        ctx.beginPath();
        ctx.arc(
            centerX,
            centerY,
            target.size / 2,
            0,
            Math.PI * 2
        );
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = "rgba(255, 242, 180, 0.8)";
        ctx.beginPath();
        ctx.arc(centerX, centerY, target.size / 2 + 3, 0, Math.PI * 2);
        ctx.stroke();
    }
}

// Draw robot player
function drawPlayer() {
    const body = ctx.createLinearGradient(player.x, player.y + 10, player.x, player.y + 34);
    body.addColorStop(0, "#73eaff");
    body.addColorStop(0.45, "#149bc0");
    body.addColorStop(1, "#07536f");
    ctx.save();
    ctx.shadowColor = "#20cfff";
    ctx.shadowBlur = 9;
    ctx.fillStyle = body;
    ctx.fillRect(player.x + 3, player.y + 10, 24, 22);

    const helmet = ctx.createLinearGradient(player.x, player.y, player.x, player.y + 17);
    helmet.addColorStop(0, "#f5fff9");
    helmet.addColorStop(0.5, "#aabfc1");
    helmet.addColorStop(1, "#60777c");
    ctx.fillStyle = helmet;
    ctx.fillRect(player.x + 2, player.y, 26, 17);
    ctx.restore();
    ctx.strokeStyle = "#d2e6df";
    ctx.strokeRect(player.x + 2, player.y, 26, 17);
    ctx.fillStyle = "#152238";
    ctx.fillRect(player.x + 7, player.y + 5, 5, 5);
    ctx.fillRect(player.x + 19, player.y + 5, 5, 5);
    ctx.fillStyle = "#6efaff";
    ctx.fillRect(player.x + 8, player.y + 6, 2, 2);
    ctx.fillRect(player.x + 20, player.y + 6, 2, 2);
    ctx.fillStyle = "#d3d9d3";
    ctx.fillRect(player.x + 5, player.y + 32, 7, 3);
    ctx.fillRect(player.x + 18, player.y + 32, 7, 3);

    // Antenna
    ctx.strokeStyle = "#00e5ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(player.x + 15, player.y);
    ctx.lineTo(player.x + 15, player.y - 8);
    ctx.stroke();

    ctx.fillStyle = "#ff4081";
    ctx.beginPath();
    ctx.arc(player.x + 15, player.y - 9, 3, 0, Math.PI * 2);
    ctx.fill();
}

// Fog effect in Level 2
function drawFog() {
    if (currentLevel !== 2) return;

    let centerX = player.x + player.width / 2;
    let centerY = player.y + player.height / 2;

    ctx.save();

    ctx.fillStyle = "rgba(0, 0, 0, 0.75)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.globalCompositeOperation = "destination-out";

    let gradient = ctx.createRadialGradient(
        centerX, centerY, 30,
        centerX, centerY, 130
    );

    gradient.addColorStop(0, "rgba(0,0,0,1)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.restore();
}

// Draw the game
function drawGame() {
    drawBackground();
    drawObstacles();
    drawHazards();
    drawTargets();
    drawFog();
    drawPlayer();
}

// Timer
function updateTimer() {
    if (!gameRunning || gameOver || levelChanging) return;

    timeLeft--;
    updateHUD();

    if (timeLeft <= 0) {
        loseGame();
    }
}

// Mission completed screen
function winGame() {
    if (gameOver) return;

    gameRunning = false;
    gameOver = true;
    levelChanging = false;

    cancelAnimationFrame(animationId);
    clearInterval(timerInterval);

    message.textContent = "CONGRATULATIONS! BOTH LEVELS COMPLETED!";
    playSound("win");
    stopAmbient();

    drawGame();

    // Dark victory panel
    ctx.fillStyle = "rgba(0, 0, 0, 0.92)";
    ctx.fillRect(80, 110, 640, 230);

    ctx.strokeStyle = "#42ffb0";
    ctx.lineWidth = 4;
    ctx.strokeRect(80, 110, 640, 230);

    // Heading
    ctx.textAlign = "center";
    ctx.fillStyle = "#42ffb0";
    ctx.font = "bold 36px Arial";

    ctx.fillText("MISSION COMPLETED!", 400, 175);

    // Final score
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 26px Arial";

    ctx.fillText("Final Score: " + score, 400, 225);

    // Congratulations message
    ctx.fillStyle = "#42dcff";
    ctx.font = "20px Arial";

    ctx.fillText("You completed both levels!", 400, 270);

    ctx.fillStyle = "#ffd700";
    ctx.font = "17px Arial";

    ctx.fillText("Great job, Robot Explorer!", 400, 310);

    ctx.textAlign = "left";
}

// Game over screen
function loseGame() {
    if (gameOver) return;

    gameRunning = false;
    gameOver = true;

    cancelAnimationFrame(animationId);
    clearInterval(timerInterval);

    message.textContent = "TIME UP! Press Restart to try again.";
    playSound("lose");
    stopAmbient();

    drawGame();

    ctx.fillStyle = "rgba(0, 0, 0, 0.90)";
    ctx.fillRect(120, 150, 560, 150);

    ctx.textAlign = "center";
    ctx.fillStyle = "#ff5252";
    ctx.font = "bold 36px Arial";

    ctx.fillText("GAME OVER!", 400, 210);

    ctx.fillStyle = "#ffffff";
    ctx.font = "22px Arial";

    ctx.fillText("Your Score: " + score, 400, 255);

    ctx.textAlign = "left";
}

// Main game loop
function gameLoop() {
    if (!gameRunning || gameOver) return;

    movePlayer();

    if (currentLevel === 2) {
        moveHazards();
    }

    collectTargets();

    drawGame();

    checkExit();

    if (gameRunning && !gameOver) {
        animationId = requestAnimationFrame(gameLoop);
    }
}

// Start game loop and timer
function startGameLoop() {
    if (gameOver) return;

    gameRunning = true;

    cancelAnimationFrame(animationId);

    animationId = requestAnimationFrame(gameLoop);

    clearInterval(timerInterval);
    timerInterval = setInterval(updateTimer, 1000);
}

// Start button
function startGame() {
    if (gameRunning || gameOver) return;

    message.textContent = "Game Started! Collect all 3 targets.";
    ensureAudio();
    startAmbient();

    startGameLoop();
}

// Restart game
function restartGame() {
    cancelAnimationFrame(animationId);
    clearInterval(timerInterval);

    gameRunning = false;
    gameOver = false;
    levelChanging = false;

    score = 0;

    setupLevel1();

    message.textContent = "Press Start to begin your mission.";

    drawGame();
}

// Button events
startBtn.addEventListener("click", startGame);
restartBtn.addEventListener("click", restartGame);
soundBtn.addEventListener("click", toggleSound);

// Initial game setup
setupLevel1();
drawGame();

message.textContent = "Press Start to begin your mission.";
updateSoundButton();
