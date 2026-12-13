// functions/ws-test.js
// 临时验证：Pages Functions 能否把 WebSocket 升级透传到 Durable Object
// 访问 https://jerryyuan19.pages.dev/ws-test 返回一段文字 = 函数已生效
// 用 wscat -c wss://jerryyuan19.pages.dev/ws-test 能连上 = 101 透传成功

export async function onRequest({ request, env }) {
    if (request.headers.get("Upgrade") !== "websocket") {
        return new Response(
            "Pages Functions OK. Now connect with a WebSocket client to test the 101 upgrade.\n",
            { status: 200, headers: { "content-type": "text/plain; charset=utf-8" } }
        );
    }

    const id   = env.UNO_ROOM.idFromName("TEST01");
    const stub = env.UNO_ROOM.get(id);

    // 直接把原始请求转给 Durable Object：它只检查 Upgrade 头，不看 URL
    return stub.fetch(request);
}
