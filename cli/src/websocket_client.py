import threading
from typing import Optional, Callable, Dict, Any
import socketio


class SocketIOClient:
    """
    Official python-socketio client for real-time game updates.
    
    Supports:
    - Proper Socket.IO handshake (HTTP polling + WebSocket upgrade)
    - Automatic reconnection
    - Event subscription and callbacks
    - Room joining/leaving
    """
    
    def __init__(self, base_url: str):
        self.http_base_url = base_url.replace("ws://", "http://").replace("wss://", "https://")
        self.sio = socketio.Client()
        self._running = False
        self._state_callback: Optional[Callable[[Dict[str, Any]], None]] = None
        self._event_callback: Optional[Callable[[Dict[str, Any]], None]] = None
        self._last_state: Optional[Dict[str, Any]] = None
        self._thread: Optional[threading.Thread] = None
        
        self._setup_event_handlers()
    
    def _setup_event_handlers(self):
        @self.sio.event
        def connect():
            print("[INFO] Socket.IO connected")
            self._running = True
        
        @self.sio.event
        def disconnect():
            print("[INFO] Socket.IO disconnected")
            self._running = False
        
        @self.sio.event
        def connect_error(data):
            print(f"[DEBUG] Socket.IO connection error: {data}")
            self._running = False
        
        @self.sio.on("game:state")
        def on_game_state(data):
            if self._state_callback:
                # Backend sends: { ok: true, gameId, game: {...} }
                game_data = data.get("game") if isinstance(data, dict) else data
                self._state_callback(game_data or data)
                self._last_state = game_data or data
        
        @self.sio.on("game:updated")
        def on_game_updated(data):
            if self._state_callback:
                self._state_callback(data)
                self._last_state = data
        
        @self.sio.on("game:update")
        def on_game_update(data):
            if self._state_callback:
                self._state_callback(data)
                self._last_state = data
        
        @self.sio.on("game:event")
        def on_game_event(data):
            if self._event_callback:
                self._event_callback(data)
        
        @self.sio.on("game:error")
        def on_game_error(data):
            print(f"[ERROR] Game event error: {data}")
        
        @self.sio.on("game:joined")
        def on_game_joined(data):
            # Backend sends join confirmation with game state
            if self._state_callback and isinstance(data, dict):
                game_data = data.get("game")
                if game_data:
                    self._state_callback(game_data)
                    self._last_state = game_data
    
    def connect(self, timeout: int = 5) -> bool:
        try:
            self.sio.connect(
                self.http_base_url,
                wait_timeout=timeout,
                wait=True
            )
            
            import time as time_module
            time_module.sleep(0.3)
            
            return self._running
        except Exception as e:
            print(f"[DEBUG] Socket.IO connection error: {type(e).__name__}: {e}")
            self._running = False
            return False
    
    def disconnect(self):
        self._running = False
        if self.sio.connected:
            self.sio.disconnect()
    
    def set_state_callback(self, callback: Callable[[Dict[str, Any]], None]):
        self._state_callback = callback
    
    def set_event_callback(self, callback: Callable[[Dict[str, Any]], None]):
        self._event_callback = callback
    
    def get_last_state(self) -> Optional[Dict[str, Any]]:
        return self._last_state
    
    def join_game(self, game_id: str, player_name: str = "Player") -> Optional[Dict[str, Any]]:
        if not self.sio.connected:
            return None
        
        self.sio.emit("game:join", {"gameId": game_id, "playerName": player_name})
        return None
    
    def leave_game(self, game_id: str):
        if not self.sio.connected:
            return
        
        self.sio.emit("game:leave", {"gameId": game_id})
    
    def request_state(self, game_id: str) -> Optional[Dict[str, Any]]:
        if not self.sio.connected:
            return None
        
        self.sio.emit("request-state", {"gameId": game_id})
        return self._last_state
