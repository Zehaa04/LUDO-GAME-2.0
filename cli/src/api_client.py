import json
import urllib.request
import urllib.error
from typing import Optional, Dict, Any


class APIError(Exception):
    def __init__(self, message: str, status_code: Optional[int] = None):
        super().__init__(message)
        self.status_code = status_code


class LudoAPIClient:
    def __init__(self, base_url: str, token: Optional[str] = None):
        self.base_url = base_url.rstrip("/")
        self.token = token

    def _request(
        self,
        method: str,
        path: str,
        data: Optional[Dict[str, Any]] = None,
        require_auth: bool = False,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}{path}"
        headers = {"Content-Type": "application/json"}

        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"

        body = json.dumps(data).encode("utf-8") if data else None

        req = urllib.request.Request(url, data=body, headers=headers, method=method)

        try:
            with urllib.request.urlopen(req) as response:
                if response.status == 204:
                    return {}
                return json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            error_body = e.read().decode("utf-8") if e.fp else ""
            try:
                error_data = json.loads(error_body)
                message = error_data.get("error", error_body)
            except json.JSONDecodeError:
                message = error_body or f"HTTP {e.code}"
            raise APIError(message, e.code)
        except urllib.error.URLError as e:
            raise APIError(f"Connection failed: {e.reason}")

    def set_token(self, token: str):
        self.token = token

    def create_lobby(self, host_name: str, level: int = 0) -> Dict[str, Any]:
        return self._request("POST", "/api/lobby", {"hostName": host_name, "level": level})

    def get_lobby(self, code: str) -> Dict[str, Any]:
        return self._request("GET", f"/api/lobby/{code}", require_auth=False)

    def join_lobby(self, code: str, player_name: str) -> Dict[str, Any]:
        return self._request("POST", f"/api/lobby/{code}/join", {"playerName": player_name})

    def start_lobby(self, lobby_id: str, admin_id: str) -> Dict[str, Any]:
        return self._request("POST", f"/api/lobby/{lobby_id}/start", {"adminId": admin_id})

    def add_bot(self, lobby_id: str, player_name: str) -> Dict[str, Any]:
        """Add AI bot to lobby (host only)"""
        return self._request("POST", f"/api/lobby/{lobby_id}/add-bot", {"playerName": player_name})

    def remove_player(self, lobby_id: str, player_name: str, admin_id: str) -> Dict[str, Any]:
        """Remove player/bot from lobby (host only)"""
        return self._request(
            "DELETE",
            f"/api/lobby/{lobby_id}/player/{player_name}",
            {"adminId": admin_id}
        )

    def get_game(self, game_id: str) -> Dict[str, Any]:
        return self._request("GET", f"/api/games/{game_id}")

    def roll_dice(self, game_id: str, player_name: str) -> Dict[str, Any]:
        return self._request("POST", f"/api/games/{game_id}/roll", {"playerName": player_name})

    def move_piece(self, game_id: str, player_name: str, piece_id: int, dice_value: int) -> Dict[str, Any]:
        return self._request(
            "POST",
            f"/api/games/{game_id}/move",
            {"playerName": player_name, "pieceId": piece_id, "diceValue": dice_value},
        )

    def skip_turn(self, game_id: str, player_name: str) -> Dict[str, Any]:
        return self._request("POST", f"/api/games/{game_id}/skip", {"playerName": player_name})

    def activate_game(self, game_id: str) -> Dict[str, Any]:
        """Activate a game from database into memory"""
        return self._request("POST", f"/api/games/{game_id}/activate")

    def get_history(self, game_id: str) -> list:
        return self._request("GET", f"/api/games/{game_id}/history")

    def get_text_state(self, game_id: str) -> str:
        url = f"{self.base_url}/api/games/{game_id}/text-state"
        headers = {"Content-Type": "application/json"}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"

        req = urllib.request.Request(url, headers=headers, method="GET")

        try:
            with urllib.request.urlopen(req) as response:
                return response.read().decode("utf-8")
        except urllib.error.HTTPError as e:
            error_body = e.read().decode("utf-8") if e.fp else ""
            raise APIError(error_body or f"HTTP {e.code}", e.code)
        except urllib.error.URLError as e:
            raise APIError(f"Connection failed: {e.reason}")

    def trigger_three_sixes(self, game_id: str, player_name: str) -> Dict[str, Any]:
        """Debug endpoint to trigger three consecutive sixes penalty"""
        return self._request(
            "POST",
            f"/api/games/{game_id}/debug/three-sixes",
            {"playerName": player_name}
        )
