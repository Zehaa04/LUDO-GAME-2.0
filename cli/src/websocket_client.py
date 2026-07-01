import json
import threading
import time
import urllib.request
from typing import Optional, Callable, Dict, Any
import websocket


class SocketIOClient:
    """
    Socket.IO v4 protocol implementation for real-time game updates.
    
    Supports:
    - Initial HTTP polling handshake
    - Upgrade to WebSocket
    - Ping/pong keepalive
    - Event subscription and callbacks
    """
    
    def __init__(self, base_url: str):
        self.base_url = base_url.replace("http://", "ws://").replace("https://", "wss://")
        self.socket_id: Optional[str] = None
        self._ws: Optional[websocket.WebSocketApp] = None
        self._running = False
        self._state_callback: Optional[Callable[[Dict[str, Any]], None]] = None
        self._event_callback: Optional[Callable[[Dict[str, Any]], None]] = None
        self._last_state: Optional[Dict[str, Any]] = None
        self._ping_interval = 25
        self._thread: Optional[threading.Thread] = None

    def connect(self, timeout: int = 10) -> bool:
        try:
            handshake_url = f"{self.base_url}/socket.io/?EIO=4&transport=polling"
            
            req = urllib.request.Request(handshake_url)
            with urllib.request.urlopen(req, timeout=timeout) as response:
                data = response.read().decode("utf-8")
                if not data.startswith("0"):
                    print(f"[INFO] Handshake failed: {data}")
                    return False
                
                payload = json.loads(data[1:])
                self.socket_id = payload.get("sid")
                print(f"[INFO] Socket.IO connected (sid: {self.socket_id[:8]}...)")
                
                self._start_websocket()
                return True
                
        except Exception:
            # Silently fail - will use REST polling fallback
            return False

    def _start_websocket(self):
        if not self.socket_id:
            return
            
        ws_url = f"{self.base_url}/socket.io/?EIO=4&transport=websocket&sid={self.socket_id}"
        
        self._ws = websocket.WebSocketApp(
            ws_url,
            on_open=self._on_open,
            on_message=self._on_message,
            on_error=self._on_error,
            on_close=self._on_close,
        )
        
        self._running = True
        self._thread = threading.Thread(target=self._ws.run_forever, daemon=True)
        self._thread.start()

    def _on_open(self, ws):
        print("[INFO] WebSocket connection established")
        self._ws.send("2")

    def _on_message(self, ws, message):
        if message == "2":
            self._ws.send("3")
        elif message.startswith("40"):
            pass
        elif message.startswith("42"):
            try:
                event_data = json.loads(message[2:])
                if len(event_data) >= 2:
                    event_name = event_data[0]
                    event_payload = event_data[1]
                    
                    if event_name == "game-state" and self._state_callback:
                        self._state_callback(event_payload)
                        self._last_state = event_payload
                    
                    if self._event_callback:
                        self._event_callback({"event": event_name, "data": event_payload})
                        
            except json.JSONDecodeError:
                pass

    def _on_error(self, ws, error):
        print(f"[ERROR] WebSocket: {error}")

    def _on_close(self, ws, close_status_code, close_msg):
        print(f"[INFO] WebSocket disconnected")
        self._running = False

    def disconnect(self):
        self._running = False
        if self._ws:
            self._ws.close()
        if self._thread:
            self._thread.join(timeout=2)

    def set_state_callback(self, callback: Callable[[Dict[str, Any]], None]):
        self._state_callback = callback

    def set_event_callback(self, callback: Callable[[Dict[str, Any]], None]):
        self._event_callback = callback

    def get_last_state(self) -> Optional[Dict[str, Any]]:
        return self._last_state

    def join_game(self, game_id: str, player_name: str = "Player") -> Optional[Dict[str, Any]]:
        if not self._ws or not self._running:
            return None
        
        message = ["join-game", {"gameId": game_id, "playerName": player_name}]
        self._ws.send(f"42{json.dumps(message)}")
        return None

    def leave_game(self, game_id: str):
        if not self._ws or not self._running:
            return
        
        message = ["leave-game", {"gameId": game_id}]
        self._ws.send(f"42{json.dumps(message)}")

    def request_state(self, game_id: str) -> Optional[Dict[str, Any]]:
        if not self._ws or not self._running:
            return None
        
        message = ["request-state", {"gameId": game_id}]
        self._ws.send(f"42{json.dumps(message)}")
        return self._last_state
