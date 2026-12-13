// functions/uno-ws.js
// Pages Function：把浏览器的 WebSocket 请求转发给 myblog-server 里的 UnoRoom
// 线上地址：wss://jerryyuan19.pages.dev/uno-ws?room=AB2C
//
// 走这条路是为了绕开 workers.dev 在国内的 SNI 阻断，
// 同时避免再给前端配一个跨域域名。

const ROOM_CODE_RE = /^[A-HJ-NP-Z2-9]{4}$/i;

const ALLOWED_ORIGINS = [
    "https://yzy619.github.io",
    "https://jerryyuan19.pages.dev"
];

export async function onRequest({ request, env }) {
    if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Expected Upgrade: websocket", { status: 426 });
    }

    const origin = request.headers.get("Origin");
    if (origin && !ALLOWED_ORIGINS.includes(origin)) {
        return new Response("Forbidden Origin", { status: 403 });
    }

    const code = (new URL(request.url).searchParams.get("room") || "").toUpperCase();
    if (!ROOM_CODE_RE.test(code)) {
        return new Response("Invalid Room", { status: 400 });
    }

    const stub = env.UNO_ROOM.get(env.UNO_ROOM.idFromName(code));
    return stub.fetch(request);
}
