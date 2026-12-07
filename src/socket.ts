import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientMsg, Role, ServerMsg } from "./shared";

/** Bağlantının durumu: iyi, kötü (yavaş ya da cevap gecikiyor), kopuk */
export type NetQuality = "good" | "bad" | "offline";

const PING_EVERY = 5_000; // bu aralıkla sunucuya "ping" gider (aynı zamanda Cloudflare boşta kalan bağlantıyı kapatmasın)
const SLOW_MS = 1_500; // cevap bundan geç gelirse bağlantı "kötü"
const LATE_MS = 4_000; // cevap bu süre içinde gelmezse bağlantı "kötü"
const DEAD_MS = 12_000; // cevap bu süre içinde hiç gelmezse bağlantı ölü sayılır: kapatılıp yeniden kurulur

/** Sunucuya WebSocket ile bağlanır, koparsa kendiliğinden yeniden bağlanır. Bağlantı kalitesini de ölçer. */
export function useSocket(role: Role, onMessage: (m: ServerMsg) => void) {
  const handler = useRef(onMessage);
  handler.current = onMessage;
  const wsRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [quality, setQuality] = useState<NetQuality>("offline");

  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    const connect = () => {
      const proto = location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${proto}://${location.host}/ws?role=${role}`);
      wsRef.current = ws;
      let ping: ReturnType<typeof setInterval> | undefined;
      let sentAt = 0; // cevabı beklenen son ping'in zamanı (0 = beklenen yok)
      const tick = () => {
        if (ws.readyState !== WebSocket.OPEN) return;
        const now = performance.now();
        if (sentAt) {
          const late = now - sentAt;
          if (late > DEAD_MS) return ws.close(); // ölü bağlantı: onclose yeniden bağlanır
          if (late > LATE_MS) setQuality("bad");
          return; // önceki cevap gelmeden yenisini gönderme
        }
        sentAt = now;
        ws.send("ping");
      };
      ws.onopen = () => {
        setConnected(true);
        setQuality(navigator.onLine === false ? "offline" : "good");
        tick();
        ping = setInterval(tick, 1_000); // her saniye kontrol; ping'in kendisi PING_EVERY'de bir gider
      };
      ws.onmessage = e => {
        if (e.data === "pong") {
          const rtt = performance.now() - sentAt;
          setQuality(rtt > SLOW_MS ? "bad" : "good");
          const next = sentAt + PING_EVERY;
          sentAt = 0;
          // bir sonraki ping'e kadar bekle (tick sentAt = 0 görünce gönderir)
          clearInterval(ping);
          setTimeout(() => {
            if (ws.readyState !== WebSocket.OPEN) return;
            tick();
            ping = setInterval(tick, 1_000);
          }, Math.max(0, next - performance.now()));
          return;
        }
        handler.current(JSON.parse(e.data));
      };
      ws.onclose = () => {
        clearInterval(ping);
        setConnected(false);
        setQuality("offline");
        if (!closed) timer = setTimeout(connect, 1000);
      };
    };
    connect();

    // Telefon/bilgisayar ağdan tamamen düşerse tarayıcı hemen haber verir
    const onOffline = () => setQuality("offline");
    addEventListener("offline", onOffline);
    return () => {
      closed = true;
      clearTimeout(timer);
      removeEventListener("offline", onOffline);
      wsRef.current?.close();
    };
  }, [role]);

  const send = useCallback((m: ClientMsg) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify(m));
  }, []);

  return { send, connected, quality };
}
