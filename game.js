(() => {
  'use strict';

  // ---------- MORSE DATA ----------
  const MORSE = {
    A:".-",B:"-...",C:"-.-.",D:"-..",E:".",F:"..-.",G:"--.",H:"....",I:"..",
    J:".---",K:"-.-",L:".-..",M:"--",N:"-.",O:"---",P:".--.",Q:"--.-",R:".-.",
    S:"...",T:"-",U:"..-",V:"...-",W:".--",X:"-..-",Y:"-.--",Z:"--.."
  };

  // ---------- LEVEL DESIGN ----------
  const LEVELS = [
    { time: 10.0, pool: ["E","T","A","I","N","M","S","O"] },
    { time: 9.0,  pool: ["R","K","D","G","U","W","B","V"] },
    { time: 8.5,  pool: ["F","L","H","J","P","Q","X","Y","Z","C"] },
    { time: 8.0,  pool: ["AT","IN","TO","ON","NO","IT","ME","SO"] },
    { time: 7.0,  pool: ["SOS","RUN","HID","ICE","SUN","SEA","AIR"] },
    { time: 6.5,  pool: ["SOS","HELP".slice(0,3),"MAP","DAM","FOG","DRY"] },
    { time: 6.0,  pool: ["SOS","WAR","GUN","CUT","LOW","FAR","DIG"] },
    { time: 5.5,  pool: ["SOS","FIRE".slice(0,3),"COLD".slice(0,3),"WET","BAD","END"] },
    { time: 4.8,  pool: ["SOS","HALT".slice(0,3),"KEY","FOX","JET","ZIP"] },
    { time: 4.0,  pool: ["SOS","SOS","MAYDAY".slice(0,3),"FLY","SKY","QUIT".slice(0,3)] }
  ];

  const TOTAL_LIVES = 3;

  // ---------- STATE ----------
  let state = {
    level: 0, score: 0, lives: TOTAL_LIVES,
    target: "",
    targetMorse: [],
    input: "",
    timer: 0, timerMax: 0,
    running: false, accepting: false,
    rafId: null, lastTs: 0, playToken: 0
  };

  // ---------- AUDIO ----------
  let audioCtx = null;

  function ac() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }

  function beep(freq, start, dur, vol = 0.18, type = "sine") {
    const ctx = ac();
    const t = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    osc.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.setValueAtTime(vol, t + dur - 0.02);
    g.gain.linearRampToValueAtTime(0, t + dur);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  function sndCorrect() {
    beep(523.25, 0, 0.12, 0.16, "triangle");
    beep(659.25, 0.10, 0.12, 0.16, "triangle");
    beep(783.99, 0.20, 0.20, 0.18, "triangle");
  }
  function sndWrong() {
    beep(160, 0, 0.18, 0.20, "sawtooth");
    beep(110, 0.10, 0.28, 0.20, "sawtooth");
  }
  function sndTap(sym) {
    beep(sym === "." ? 660 : 440, 0, sym === "." ? 0.06 : 0.12, 0.12, "square");
  }
  function sndGameOver() {
    beep(330, 0, 0.2, 0.18, "sawtooth");
    beep(247, 0.18, 0.25, 0.18, "sawtooth");
    beep(165, 0.40, 0.5, 0.18, "sawtooth");
  }
  function sndWin() {
    [523,659,784,1047].forEach((f,i) => beep(f, i*0.12, 0.18, 0.18, "triangle"));
  }

  // ---------- DOM ----------
  const $ = id => document.getElementById(id);
  const el = {
    score: $("score"), lives: $("lives"), level: $("level"),
    timerFill: $("timerFill"), timerNum: $("timerNum"),
    lamp: $("lamp"), signalDisplay: $("signalDisplay"),
    signalStatus: $("signalStatus"), signalMorse: $("signalMorse"),
    replayBtn: $("replayBtn"), yourInput: $("yourInput"),
    feedback: $("feedback"), chartGrid: $("chartGrid"),
    startScreen: $("startScreen"), endScreen: $("endScreen"),
    endTitle: $("endTitle"), endMsg: $("endMsg"), endScore: $("endScore"),
    gapBtn: $("gapBtn"), delBtn: $("delBtn"), sendBtn: $("sendBtn"),
    startBtn: $("startBtn"), retryBtn: $("retryBtn")
  };

  // ---------- BUILD CHART ----------
  function buildChart() {
    el.chartGrid.innerHTML = "";
    Object.keys(MORSE).forEach(letter => {
      const cell = document.createElement("div");
      cell.className = "chart-cell";
      const code = MORSE[letter].replace(/\./g, "·").replace(/-/g, "−");
      cell.innerHTML = `<span class="c-letter">${letter}</span><span class="c-code">${code}</span>`;
      el.chartGrid.appendChild(cell);
    });
  }

  // ---------- RENDER ----------
  function renderStats() {
    el.score.textContent = state.score;
    el.level.textContent = `LEVEL ${state.level + 1} / ${LEVELS.length}`;
    el.lives.innerHTML = "";
    for (let i = 0; i < TOTAL_LIVES; i++) {
      const d = document.createElement("div");
      d.className = "life" + (i < state.lives ? "" : " lost");
      el.lives.appendChild(d);
    }
  }

  function renderInput() {
    if (!state.input) {
      el.yourInput.innerHTML = `<span class="ph">TAP YOUR REPLY BELOW</span>`;
      return;
    }
    const pretty = state.input.replace(/\./g, "·").replace(/-/g, "−").replace(/ /g, "  /  ");
    el.yourInput.textContent = pretty;
  }

  function setFeedback(msg, cls = "") {
    el.feedback.textContent = msg;
    el.feedback.className = "feedback" + (cls ? " " + cls : "");
  }

  // ---------- SIGNAL PLAYBACK ----------
  function targetToMorseArray(word) {
    return word.split("").map(ch => MORSE[ch]);
  }

  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  async function playSignal() {
    const token = ++state.playToken;
    state.accepting = false;
    el.signalDisplay.classList.add("pulsing");
    el.signalStatus.textContent = "DECODING TRANSMISSION...";
    el.signalMorse.textContent = "";
    el.replayBtn.style.visibility = "hidden";

    const unit = 230;
    const letters = state.targetMorse;

    await sleep(400);
    if (token !== state.playToken) return;

    for (let li = 0; li < letters.length; li++) {
      const code = letters[li];
      for (let si = 0; si < code.length; si++) {
        if (token !== state.playToken) return;
        const sym = code[si];
        const on = sym === "." ? unit : unit * 3;
        el.lamp.classList.add("on");
        beep(620, 0, on / 1000, 0.16, "sine");
        el.signalMorse.textContent += (sym === "." ? "·" : "−");
        await sleep(on);
        if (token !== state.playToken) return;
        el.lamp.classList.remove("on");
        await sleep(unit);
      }
      if (li < letters.length - 1) {
        el.signalMorse.textContent += "  /  ";
        await sleep(unit * 2);
      }
    }

    if (token !== state.playToken) return;
    el.signalDisplay.classList.remove("pulsing");
    el.signalStatus.textContent = "AWAITING YOUR REPLY";
    el.replayBtn.style.visibility = "visible";
    state.accepting = true;
    startTimer();
  }

  // ---------- TIMER ----------
  function startTimer() {
    state.timer = state.timerMax;
    state.lastTs = performance.now();
    cancelAnimationFrame(state.rafId);
    const tick = (ts) => {
      const dt = (ts - state.lastTs) / 1000;
      state.lastTs = ts;
      state.timer -= dt;
      if (state.timer <= 0) {
        state.timer = 0;
        updateTimerUI();
        timeOut();
        return;
      }
      updateTimerUI();
      state.rafId = requestAnimationFrame(tick);
    };
    state.rafId = requestAnimationFrame(tick);
  }

  function stopTimer() { cancelAnimationFrame(state.rafId); }

  function updateTimerUI() {
    const pct = (state.timer / state.timerMax) * 100;
    el.timerFill.style.width = pct + "%";
    el.timerNum.textContent = state.timer.toFixed(1);
    el.timerFill.classList.toggle("low", pct < 35);
  }

  function timeOut() {
    if (!state.accepting) return;
    state.accepting = false;
    loseLife("TOO SLOW — SIGNAL LOST!");
  }

  // ---------- ROUND FLOW ----------
  function loadLevel() {
    const lv = LEVELS[state.level];
    state.timerMax = lv.time;
    state.timer = lv.time;
    state.target = lv.pool[Math.floor(Math.random() * lv.pool.length)];
    state.targetMorse = targetToMorseArray(state.target);
    state.input = "";
    renderInput();
    renderStats();
    updateTimerUI();
    setFeedback("");
    el.timerFill.classList.remove("low");
    playSignal();
  }

  function checkAnswer() {
    if (!state.accepting) return;
    if (!state.input.trim()) { setFeedback("...transmit something first", "bad"); return; }
    state.accepting = false;
    stopTimer();

    const correct = state.targetMorse.join(" ");
    const given = state.input.trim().replace(/\s+/g, " ");

    if (given === correct) {
      const gain = 50 + state.level * 25;
      state.score += gain;
      renderStats();
      setFeedback(`✓ DECODED "${state.target}"  +${gain} km`, "good");
      sndCorrect();
      flashLamp(2);
      state.level++;
      if (state.level >= LEVELS.length) {
        setTimeout(() => endGame(true), 900);
      } else {
        setTimeout(loadLevel, 1100);
      }
    } else {
      loseLife(`✗ WRONG — signal was "${state.target}" (${decodeMorseLabel(correct)})`);
    }
  }

  function decodeMorseLabel(morse) {
    return morse.replace(/\./g, "·").replace(/-/g, "−");
  }

  function loseLife(msg) {
    stopTimer();
    state.accepting = false;
    state.lives--;
    renderStats();
    setFeedback(msg, "bad");
    sndWrong();
    el.signalDisplay.classList.remove("pulsing");
    if (state.lives <= 0) {
      setTimeout(() => endGame(false), 1100);
    } else {
      setTimeout(loadLevel, 1500);
    }
  }

  function flashLamp(times) {
    let n = 0;
    const iv = setInterval(() => {
      el.lamp.classList.toggle("on");
      n++;
      if (n >= times * 2) { clearInterval(iv); el.lamp.classList.remove("on"); }
    }, 120);
  }

  // ---------- GAME LIFECYCLE ----------
  function startGame() {
    ac();
    state.level = 0; state.score = 0; state.lives = TOTAL_LIVES;
    state.running = true;
    el.startScreen.classList.add("hidden");
    el.endScreen.classList.add("hidden");
    renderStats();
    loadLevel();
  }

  function endGame(won) {
    state.running = false;
    stopTimer();
    state.playToken++;
    el.signalDisplay.classList.remove("pulsing");
    el.lamp.classList.remove("on");

    if (won) {
      el.endTitle.textContent = "RESCUED";
      el.endTitle.className = "";
      el.endMsg.textContent = "You decoded every signal. A ship saw your reply and is inbound. You made it home.";
      sndWin();
    } else {
      el.endTitle.textContent = "SIGNAL LOST";
      el.endTitle.className = "dead";
      el.endMsg.textContent = "The transmissions faded into static. No one is coming. You reached level " +
        (state.level + 1) + " of " + LEVELS.length + ".";
      sndGameOver();
    }
    el.endScore.textContent = "DISTANCE RESCUED: " + state.score + " km";
    el.endScreen.classList.remove("hidden");
  }

  // ---------- INPUT HANDLERS ----------
  function addSym(sym) {
    if (!state.accepting) return;
    state.input += sym;
    renderInput();
    sndTap(sym);
  }
  function addGap() {
    if (!state.accepting) return;
    if (!state.input || state.input.endsWith(" ")) return;
    state.input += " ";
    renderInput();
    beep(330, 0, 0.05, 0.08, "square");
  }
  function delLast() {
    if (!state.accepting || !state.input) return;
    state.input = state.input.slice(0, -1);
    renderInput();
  }

  document.querySelectorAll(".key.dot, .key.dash").forEach(btn => {
    btn.addEventListener("click", () => addSym(btn.dataset.sym));
  });
  el.gapBtn.addEventListener("click", addGap);
  el.delBtn.addEventListener("click", delLast);
  el.sendBtn.addEventListener("click", checkAnswer);
  el.replayBtn.addEventListener("click", () => { if (state.running) { stopTimer(); playSignal(); } });
  el.startBtn.addEventListener("click", startGame);
  el.retryBtn.addEventListener("click", startGame);

  document.addEventListener("keydown", e => {
    if (!state.running) {
      if (e.key === "Enter") { startGame(); }
      return;
    }
    switch (e.key) {
      case ".": case "z": case "Z": addSym("."); break;
      case "-": case "x": case "X": addSym("-"); break;
      case " ": e.preventDefault(); addGap(); break;
      case "Backspace": delLast(); break;
      case "Enter": checkAnswer(); break;
      case "r": case "R": if (state.running) { stopTimer(); playSignal(); } break;
    }
  });

  // ---------- INIT ----------
  buildChart();
  renderStats();
  updateTimerUI();
})();
