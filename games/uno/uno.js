import { uno } from "./components/uno.comp.js";

const LOCAL = (location.hostname === "localhost" || location.hostname === "127.0.0.1");
const ROOM_CODE_RE = /^[A-HJ-NP-Z2-9]{4}$/i;
const NAME_RE      = /^[\p{L}\p{M}\p{N}\p{Extended_Pictographic}\p{Emoji_Component}_\- ]{1,20}$/u;

function wsUrl(room){
    return LOCAL
        ? "ws://localhost:8787/room/" + room
        : "wss://jerryyuan19.pages.dev/uno-ws?room=" + room;
}

window.chosen   = -1;
window.lastTOId = -1;
window.myturn   = 0;

function esc(s){
    return String(s).replace(/[&<>"']/g, (c)=>({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
}

/* ---------------- 入口 ---------------- */

function ol(){
    const params = new URLSearchParams(location.search);
    const room   = (params.get("room") || "").toUpperCase();
    const name   = (params.get("name") || "").trim();
    if(!ROOM_CODE_RE.test(room) || !NAME_RE.test(name)){
        location.href = "/games/uno/index.html";
        return;
    }
    window.room      = room;
    window.myName    = name;
    window.KEY_ID    = "uno.playerId." + room;
    window.KEY_TOKEN = "uno.token."    + room;
    const box = document.querySelector(".roomcode");
    if(box) box.textContent = room;
    renderEmpty();
    connect();
}

const ROOM_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // 去掉 I O 0 1

function randomRoomCode(){
    let code = "";
    for(let i=0; i<4; i++){
        code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
    }
    return code;
}

function joinRoom(){
    let   room = (document.querySelector("#room").value || "").trim().toUpperCase();
    const name = (document.querySelector("#usn").value  || "").trim();
    if(!room) room = randomRoomCode();
    if(!ROOM_CODE_RE.test(room)) return alert("Room code must be 4 chars (no I, O, 0, 1).");
    if(!NAME_RE.test(name)) return alert("Name must be 1-20 chars: letters, numbers, emoji, spaces, _ or -.");
    location.href = "/games/uno/play.html?room=" + room + "&name=" + encodeURIComponent(name);
}

/* ---------------- 房间号 ---------------- */

function copyRoom(){
    const code = window.room || "";
    if(!code) return;
    if(navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(code).then(flashCopied).catch(()=>fallbackCopy(code));
    }else{
        fallbackCopy(code);
    }
}

function fallbackCopy(text){
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style["position"] = "fixed";
    ta.style["opacity"]  = "0";
    document.body.appendChild(ta);
    ta.select();
    try{ document.execCommand("copy"); }catch{}
    document.body.removeChild(ta);
    flashCopied();
}

let copyTO = -1;
function flashCopied(){
    const el = document.querySelector(".roomcode");
    if(!el) return;
    el.classList.add("copied");
    if(copyTO !== -1) clearTimeout(copyTO);
    copyTO = setTimeout(()=>{ el.classList.remove("copied"); }, 800);
}

/* ---------------- 连接 ---------------- */

function connect(){
    const ws = new WebSocket(wsUrl(window.room));
    ws.onopen = ()=>{
        setStatus("Connected. Joining...");
        ws.send(JSON.stringify({
            type: "join",
            name: window.myName,
            playerId: sessionStorage.getItem(window.KEY_ID)    || undefined,
            token:    sessionStorage.getItem(window.KEY_TOKEN) || undefined
        }));
        queryState();
    };
    ws.onmessage = parseMsg;
    ws.onerror   = ()=>{ setStatus("Connection error."); };
    ws.onclose   = ()=>{
        setStatus("Disconnected. Refresh to rejoin.");
        setMyTurn(0);
    };
    window.ws = ws;
}

function sendMsg(type, payload){
    if(!window.ws || window.ws.readyState !== 1) return;
    window.ws.send(JSON.stringify({ type: type, ...payload }));
}

function queryState(){
    sendMsg("query", { queryType: "state" });
}

function parseMsg(event){
    let data;
    try{ data = JSON.parse(event.data); }catch{ return; }
    switch(data.type){
        case "joined":        onJoined(data);              break;
        case "state":         render(data.state);          break;
        case "phase":         window.phase = data.phase;   break;
        case "error":         flashError(data.message);    break;
        case "queryResponse": if(data.queryType==="state") render(data.state); break;
    }
}

function onJoined(data){
    sessionStorage.setItem(window.KEY_ID,    data.playerId);
    sessionStorage.setItem(window.KEY_TOKEN, data.token);
    window.myId = data.playerId;
    setStatus("Room " + window.room + ". Waiting...");
}

/* ---------------- 渲染 ---------------- */

function renderEmpty(){
    render({
        players: [],
        discardTop: null,
        currentColor: null,
        currentPlayer: null,
        direction: 1,
        drawCount: 0,
        request: null,
        winner: null,
        phase: "waiting",
        you: null
    });
}

function render(state){
    window.state = state;
    window.myId  = state.you;

    const me     = state.players.find(p=>p.id === state.you);
    const myTurn = state.phase === "started" && state.currentPlayer === state.you;

    const playarea = document.querySelector(".playarea");
    playarea.innerHTML = state.discardTop
        ? makeCard(state.discardTop.color, state.discardTop.sign)
        : "";
    if(state.discardTop && state.discardTop.color === "black" && state.currentColor){
        const card = playarea.querySelector("unocard");
        if(card) card.style["background-image"] =
            "linear-gradient(-135deg, transparent -20%, var(--" + state.currentColor + ") 120%)";
    }

    renderHand((me && me.hand) ? me.hand : []);
    renderPlayers(state);
    renderStatus(state);
    updateDrawBtn(state);
    setMyTurn(myTurn ? 1 : 0);
    updateButtons(state);

    const start = document.querySelector(".startbtn");
    if(start){
        const show = (state.phase === "waiting" || state.phase === "ended");
        start.style["display"] = show ? "block" : "none";
        start.innerHTML = (state.phase === "ended") ? "Restart" : "Start";
        start.onclick   = (state.phase === "ended") ? restartGame : startGame;
    }
}

function renderHand(hand){
    clr();
    const box = document.querySelector(".mycards");
    box.innerHTML = "";
    box.style["display"] = hand.length ? "flex" : "none";
    hand.forEach((card, i)=>{
        const node = makeCardN([card.color, card.sign]);
        node.dataset.index = i;
        box.appendChild(node);
    });
    sortMyCards();
}

function renderPlayers(state){
    const box = document.querySelector(".players");
    box.innerHTML = "";
    state.players.forEach((p)=>{
        const div = document.createElement("div");
        div.className = "player";
        if(p.id === state.currentPlayer) div.classList.add("active");
        if(p.id === state.you)           div.classList.add("me");
        if(!p.connected)                 div.classList.add("offline");
        const vul = (p.cardCount === 1 && !p.uno && p.id !== state.you);
        if(vul) div.classList.add("vulnerable");
        div.innerHTML = `<span class="pname">${esc(p.name)}</span>`
            + (p.uno ? `<span class="unobadge">UNO</span>` : "")
            + (vul ? `<button class="reportbtn" onclick="reportUno('${p.id}')">Report</button>` : "")
            + `<span class="pcount">${p.cardCount}</span>`;
        box.appendChild(div);
    });
}

function renderStatus(state){
    if(state.phase === "waiting"){
        return setStatus("Room " + window.room + " — " + state.players.length + " player(s). Anyone can start.");
    }
    if(state.phase === "ended"){
        const win = state.players.find(p=>p.id === state.winner);
        if(!win) return setStatus("Game over.");
        return setStatus(win.id === state.you ? "You win!" : win.name + " wins!");
    }
    const cur = state.players.find(p=>p.id === state.currentPlayer);
    let text  = cur ? (cur.id === state.you ? "Your turn" : cur.name + "'s turn") : "Waiting...";
    if(state.request) text += " — must play " + state.request + " or draw " + state.drawCount;
    text += "<br>Current color: " + (state.currentColor || "Error");
    text += "<br>Current direction: " + ({"-1":"↑", "1":"↓"}[state.direction.toString()] || "Error");
    setStatus(text);
}

function setStatus(text){
    const el = document.querySelector(".status");
    if(el) el.innerHTML = `<div style="text-align: center;">${text}</div>`;
}

let errTO = -1;
function flashError(msg){
    const el = document.querySelector(".status");
    if(!el) return;
    el.textContent = msg;
    el.classList.add("err");
    if(errTO !== -1) clearTimeout(errTO);
    errTO = setTimeout(()=>{
        el.classList.remove("err");
        if(window.state) renderStatus(window.state);
    }, 2000);
}

/* ---------------- 牌 ---------------- */

function makeCard(color, sign){
    return new uno().make({ "color": color, "sign": sign, "nohash": "" });
}

function makeCardN(x){
    const node = document.createElement("uno");
    node.setAttribute("color", x[0]);
    node.setAttribute("sign",  x[1]);
    node.innerHTML = new uno().make({ "color": x[0], "sign": x[1] });
    return node;
}

function getElem(x){
    return Array.from(document.querySelectorAll(".mycards unocard")).filter((e)=>{
        if(!e.attributes.hasOwnProperty("hash")) return false;
        return (e.attributes["hash"]["value"]) === x;
    })[0]?.parentElement;
}

function getCard(x){
    const card = getElem(x);
    return [card.attributes["color"].value, card.attributes["sign"].value];
}

function playable(color, sign){
    const s = window.state;
    if(!s) return false;
    if(s.request) return sign === s.request;
    if(color === "black") return true;
    return color === s.currentColor || (s.discardTop && sign === s.discardTop.sign);
}

/* ---------------- 交互 ---------------- */

function clr(){
    document.querySelectorAll(".mycards unocard").forEach((e)=>{ e.className = ""; });
    const colors = document.querySelector(".colors");
    if(colors) colors.style["display"] = "none";
    window.chosen = -1;
    if(window.lastTOId !== -1){
        clearTimeout(window.lastTOId);
        window.lastTOId = -1;
    }
}

function choose(x){
    if(x === window.chosen){
        play(x);
        return;
    }
    window.chosen = x;
    document.querySelectorAll(".mycards unocard").forEach((e)=>{
        const hit = e.attributes.hasOwnProperty("hash") && e.attributes["hash"].value === x;
        e.className = hit ? "chosen" : "";
    });
    document.querySelector(".colors").style["display"] = (getCard(x)[0] === "black") ? "block" : "none";
    if(window.lastTOId !== -1) clearTimeout(window.lastTOId);
    window.lastTOId = setTimeout(clr, 3000);
}

function play(x, chosenColor){
    if(!window.myturn) return;
    const node = getElem(x);
    if(!node) return;
    const card = getCard(x);
    if(card[0] === "black" && !chosenColor){
        document.querySelector(".colors").style["display"] = "block";
        return;
    }
    if(!playable(card[0], card[1]) && !(card[0] === "black" && chosenColor)) return;
    sendMsg("play", {
        index: Number(node.dataset.index),
        card:  { color: card[0], sign: card[1], chosenColor: chosenColor }
    });
    clr();
}

function chosenCol(col){
    if(!window.myturn) return;
    if(window.chosen === -1) return;
    play(window.chosen, col);
}

function drawCardUser(){
    if(!window.myturn) return;
    sendMsg("draw", {});
    clr();
}

function sayUno(){
    sendMsg("uno", {});
    const btn = document.querySelector(".funcbtn.uno");
    if(btn) btn.disabled = true;
}

function startGame(){
    sendMsg("start", {});
}

function restartGame(){
    sendMsg("restart", {});
}

function sortMyCards(){
    const container = document.querySelector(".mycards");
    const cards = Array.from(container.querySelectorAll(":scope > uno"));
    cards.sort((a, b)=>{
        const ca = a.getAttribute("color") || "";
        const cb = b.getAttribute("color") || "";
        const colorOrder = { red: 0, green: 1, blue: 2, yellow: 3, black: 4 };
        const co = (colorOrder[ca] ?? 99) - (colorOrder[cb] ?? 99);
        if(co !== 0) return co;
        return signOrder(a.getAttribute("sign") || "") - signOrder(b.getAttribute("sign") || "");
    });
    cards.forEach(el => container.appendChild(el));
}

function signOrder(sign){
    if(/^\d+$/.test(sign)) return Number(sign);
    const special = { "ban": 10, "rev": 11, "+2": 12, "any": 13, "+4": 14 };
    return special[sign] ?? 99;
}

function setMyTurn(x){
    window.myturn = x;
    const draw = document.querySelector(".draw");
    if(draw) draw.disabled = !x;
    const box = document.querySelector(".mycards");
    if(box) box.style["opacity"] = (x * 0.7 + 0.3).toString();
}

function vulnerablePlayer(state){
    if(!state || state.phase !== "started") return undefined;
    return state.players.find(p => p.id !== state.you && p.connected && p.cardCount === 1 && !p.uno);
}

function updateButtons(state){
    const me = state.players.find(p => p.id === state.you);
    const unoBtn = document.querySelector(".funcbtn.uno");
    if(unoBtn){
        const n = (me && me.hand) ? me.hand.length : 0;
        unoBtn.disabled = !(state.phase === "started" && n === 1 && !me.uno);
    }
}

function reportUno(id){
    const state = window.state;
    if(!state) return;
    const target = id ? state.players.find(p => p.id === id) : vulnerablePlayer(state);
    if(!target) return;
    sendMsg("report", { target: target.id });
}

function updateDrawBtn(state){
    const draw = document.querySelector(".draw");
    if(!draw) return;
    const n = state.drawCount > 0 ? state.drawCount : 1;
    draw.innerHTML = "Draw " + n + " card" + (n > 1 ? "s" : "");
}

/* ---------------- 绑定 ---------------- */

window.choose       = choose;
window.chosenCol    = chosenCol;
window.drawCardUser = drawCardUser;
window.sayUno       = sayUno;
window.reportUno    = reportUno;
window.startGame    = startGame;
window.restartGame  = restartGame;
window.sortMyCards  = sortMyCards;
window.setMyTurn    = setMyTurn;
window.joinRoom     = joinRoom;
window.copyRoom     = copyRoom;

window.onload = ()=>{
    if(document.querySelector(".joinbtn")){
        const room = document.querySelector("#room");
        if(room) room.focus();
    }else{
        ol();
    }
};
