#!/usr/bin/env python3
import sys
import os
import re
import time
import threading
import base64
import json
from typing import Dict, Any, Optional
from dataclasses import dataclass, field

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "src"))

from src.config import BACKEND_URL, TOKEN_PATH, get_session_path


def is_valid_jwt_format(token: str) -> bool:
    if not token or not isinstance(token, str):
        return False
    parts = token.split('.')
    if len(parts) != 3:
        return False
    base64url_pattern = re.compile(r'^[A-Za-z0-9_-]*={0,2}$')
    return all(base64url_pattern.match(part) for part in parts)


def decode_jwt_claims(token: str) -> dict | None:
    """Decode JWT payload to extract claims (username, etc.)."""
    try:
        parts = token.split('.')
        if len(parts) != 3:
            return None
        payload = parts[1]
        # Add padding for base64 decoding
        padded = payload + '=' * (4 - len(payload) % 4)
        decoded = base64.urlsafe_b64decode(padded)
        return json.loads(decoded)
    except Exception:
        return None


def extract_username_from_token(token: str) -> str:
    """Extract username from JWT token claims.
    
    Priority:
    1. preferred_username (Keycloak standard)
    2. name (full name)
    3. given_name (first name)
    4. "Player" (fallback)
    """
    claims = decode_jwt_claims(token)
    if claims:
        return (
            claims.get('preferred_username') or
            claims.get('name') or
            claims.get('given_name') or
            "Player"
        )
    return "Player"
from src.api_client import LudoAPIClient, APIError
from src.websocket_client import SocketIOClient


@dataclass
class SessionState:
    token: str | None = None
    logged_in: bool = False
    is_guest: bool = False
    player_name: str | None = None
    lobby_code: str | None = None
    lobby_id: str | None = None
    admin_id: str | None = None
    game_id: str | None = None
    current_turn: str | None = None
    dice_value: int | None = None
    has_rolled: bool = False
    hint_shown: bool = False
    is_host: bool = False
    host_player_name: str | None = None
    websocket_connected: bool = False
    pieces_on_board: set = field(default_factory=set)


class LudoCLI:
    def __init__(self):
        self.state = SessionState()
        self.api: LudoAPIClient | None = None
        self.ws: Optional[SocketIOClient] = None
        self._polling_active = False
        self._poll_thread: Optional[threading.Thread] = None
        self._last_turn_notification_time = 0
        self._pieces_on_board_cache: dict[str, set] = {}
        self._previous_players: list = []
        self._last_history_id: int = -1
        self._websocket_available: bool = False
        self._last_action_time = 0
        self._turn_notification_timer: Optional[threading.Timer] = None

    def load_token(self) -> bool:
        if TOKEN_PATH.exists():
            token = TOKEN_PATH.read_text().strip()
            if token and is_valid_jwt_format(token):
                self.state.token = token
                self.api = LudoAPIClient(BACKEND_URL, self.state.token)
                self.state.logged_in = True
                return True
            else:
                TOKEN_PATH.unlink()
                print("[INFO] Removed invalid saved token")
        return False

    def load_session(self):
        session_path = get_session_path(self.state.player_name)
        if session_path.exists():
            try:
                session_data = json.loads(session_path.read_text())
                self.state.lobby_code = session_data.get("lobby_code")
                self.state.lobby_id = session_data.get("lobby_id")
                self.state.admin_id = session_data.get("admin_id")
                self.state.is_host = session_data.get("is_host", False)
                self.state.host_player_name = session_data.get("host_player_name")
                self.state.game_id = session_data.get("game_id")
                self.state.current_turn = session_data.get("current_turn")
                self.state.dice_value = session_data.get("dice_value")
                self.state.has_rolled = session_data.get("has_rolled", False)
                
                if self.state.lobby_code and not self.state.is_host:
                    self._refresh_lobby_status()
                elif self.state.lobby_code and self.state.is_host:
                    self._refresh_lobby_status_for_host()
                
                if self.api and self.state.token:
                    self.api.set_token(self.state.token)
            except (json.JSONDecodeError, KeyError):
                session_path.unlink(missing_ok=True)

    def _refresh_lobby_status(self):
        if not self.state.lobby_code or not self.api:
            return
        try:
            result = self.api.get_lobby(self.state.lobby_code)
            host_name = result.get("hostName")
            if host_name and host_name == self.state.player_name:
                self.state.is_host = True
                self.state.host_player_name = host_name
            
            gameId = result.get("gameId")
            if gameId and gameId != self.state.game_id:
                self.state.game_id = gameId
                game_state = self.api.get_game(gameId)
                self._update_game_state(game_state)
            
            self.save_session()
        except APIError:
            pass

    def _refresh_lobby_status_for_host(self):
        if not self.state.lobby_code or not self.api:
            return
        try:
            result = self.api.get_lobby(self.state.lobby_code)
            gameId = result.get("gameId")
            if gameId and gameId != self.state.game_id:
                self.state.game_id = gameId
                game_state = self.api.get_game(gameId)
                self._update_game_state(game_state)
                self.save_session()
        except APIError:
            pass

    def _refresh_game_state(self):
        if not self.state.game_id or not self.api:
            return
        try:
            game = self.api.get_game(self.state.game_id)
            self._update_game_state(game, save=False)
        except APIError:
            pass

    def _update_game_state(self, game_state: dict, save: bool = True):
        new_host = game_state.get("hostId")
        if new_host and new_host != self.state.admin_id:
            self.state.admin_id = new_host
            self.state.is_host = (new_host == self.state.player_name)
        
        old_turn = self.state.current_turn
        self.state.current_turn = game_state.get("currentTurn")
        
        if old_turn != self.state.current_turn:
            self.state.has_rolled = False
            self.state.dice_value = None
            if self.state.current_turn == self.state.player_name:
                print(f"\n>>> YOUR TURN! ({self.state.player_name}) <<<")
                print("Type 'roll' to roll the dice")
            else:
                print(f"\nWaiting for {self.state.current_turn}...")
        
        if save:
            self.save_session()

    def save_session(self):
        session_data = {
            "lobby_code": self.state.lobby_code,
            "lobby_id": self.state.lobby_id,
            "admin_id": self.state.admin_id,
            "is_host": self.state.is_host,
            "host_player_name": self.state.host_player_name,
            "player_name": self.state.player_name,
            "game_id": self.state.game_id,
            "current_turn": self.state.current_turn,
            "dice_value": self.state.dice_value,
            "has_rolled": self.state.has_rolled,
        }
        get_session_path(self.state.player_name).write_text(json.dumps(session_data))

    def clear_session(self):
        session_path = get_session_path(self.state.player_name)
        if session_path.exists():
            session_path.unlink(missing_ok=True)
        self.state.lobby_code = None
        self.state.lobby_id = None
        self.state.admin_id = None
        self.state.is_host = False
        self.state.host_player_name = None
        self.state.game_id = None
        self.state.current_turn = None
        self.state.dice_value = None
        self.state.has_rolled = False

    def save_token(self, token: str):
        if not is_valid_jwt_format(token):
            print("[ERROR] Invalid token format. Token must be a valid JWT (3 base64url parts separated by dots)")
            return
        TOKEN_PATH.write_text(token)
        self.state.token = token
        self.api = LudoAPIClient(BACKEND_URL, token)
        self.state.logged_in = True

    def print_status(self):
        if not self.state.logged_in:
            return "[not logged in]"
        elif self.state.game_id:
            if self.state.current_turn and str(self.state.current_turn).lower() != "none":
                return f"[{self.state.player_name}] ({self.state.current_turn}'s turn)"
            else:
                return f"[{self.state.player_name}] (Waiting for game state...)"
        elif self.state.lobby_code:
            return f"[{self.state.player_name} @ {self.state.lobby_code}]"
        elif self.state.player_name:
            return f"[{self.state.player_name}]"
        else:
            return f"[logged in]"

    def get_hint(self) -> str:
        if not self.state.logged_in:
            return "Hint: Type 'guest <name>' to play without login, or 'login --token <jwt>'"
        elif not self.state.lobby_code:
            return "Hint: Type 'lobby create' to start a lobby, or 'lobby join <code>'"
        elif not self.state.game_id:
            return "Hint: Type 'start' when all players are ready, or 'lobby info'"
        elif self.state.current_turn == self.state.player_name:
            return "Hint: Type 'roll' to roll dice, then 'move <piece-id>'"
        else:
            return "Hint: Wait for your turn. Type 'status' or 'history'"

    def print_status_with_hint(self):
        prompt = f"{self.print_status()} > "
        if not self.state.hint_shown:
            print(self.get_hint())
            self.state.hint_shown = True
        try:
            line = input(prompt).strip()
        except EOFError:
            line = ""
        return line

    def cmd_help(self, args: list[str]):
        print("""
Ludo CLI - Accessibility Interface
===================================

Login Commands:
  guest <name>            Play as guest (no login required)
  login                   Authenticate with Keycloak (manual token entry)
  logout                  Clear session token and all session data
                          (automatically clears token when you quit)
  clear-guest             Show saved guest sessions
  clear-guest <name>      Clear specific guest session
  clear-guest --all       Clear all guest sessions

Lobby Commands:
  lobby create [--level N]  Create a new lobby (level 0-4, default 0)
  lobby join <code>         Join lobby with code (e.g., A7K9B)
  lobby info                Show current lobby info
  start                     Start the game (host only)

Bot Commands:
  bot add                 Add AI bot to current lobby
  player remove <name>    Remove player/bot from lobby (host only)

Game Commands:
  roll                    Roll the dice
  move <piece-id>         Move piece (0-3)
  skip                    Skip your turn
  refresh                 Refresh game state from server
  status                  Show game status with positions
  text                    Show accessible text state (screen reader friendly)
  history                 Show move history

Position Numbers Explained:
  BASE (0-3)      = Starting area - pieces wait here for a roll of 6 to exit
                    Each player has 4 base slots (0, 1, 2, 3)
  
  BOARD (0-51)    = Main circular track - 52 tiles shared by all players
                    Danger zone: pieces can be captured here (except on safe spaces)
                    Position 0 = Blue entry point, 13 = Red entry, 
                    26 = Green entry, 39 = Yellow entry
  
  SAFE SPACE      = Protected board tiles where capture is NOT allowed
                    Located at positions: 0, 8, 13, 21, 26, 34, 39, 47
                    Pattern: every 13th tile (entry points + star tiles)
  
  HOME (0-5)      = Safety zone column - cannot be captured once entered
                    Each player has their own home column
                    6 steps from track entry to finish
  
  FINISHED        = Piece reached the goal! (all 4 pieces must finish to win)

Important: Position numbers reuse the same range (0-51) for different areas:
  - BASE position 0 = First slot in your starting area (waiting to enter)
  - BOARD position 0 = Blue's entry tile on main track (a SAFE SPACE)
  - HOME position 0 = First step inside your home column
  
  The game shows context tags like "(BASE)", "(BOARD)", "(SAFE SPACE)", or "(HOME)"
  to clarify which area the piece is in.

Safe tiles: 0, 8, 13, 21, 26, 34, 39, 47 (marked as "SAFE SPACE" in status)

Game Levels (0-4):
  Level 0 *: Basic rules only - RECOMMENDED FOR ACCESSIBILITY
  Level 1:    + Random events (earthquake, fire, shield, lightning)
  Level 2:    + No safe spaces (all tiles can capture)
  Level 3:    + Friendly fire (can capture own pieces)
  Level 4:    + Restricted movement (use different piece each turn)

Note: Higher levels increase complexity and cognitive load.
      Level 0 provides the most accessible experience.

Other:
  help                    Show this help
  quit                    Exit the game
""")

    def cmd_guest(self, args: list[str]):
        if TOKEN_PATH.exists():
            print("[INFO] Using guest mode instead of saved token")
        
        if len(args) == 0:
            name = "Guest"
        else:
            name = " ".join(args)
        
        # Clear any existing session data BEFORE setting new player name
        self.state.lobby_code = None
        self.state.lobby_id = None
        self.state.admin_id = None
        self.state.is_host = False
        self.state.host_player_name = None
        self.state.game_id = None
        self.state.current_turn = None
        self.state.dice_value = None
        self.state.has_rolled = False
        
        # Delete old session file if it exists
        old_session_path = get_session_path(name)
        if old_session_path.exists():
            old_session_path.unlink()
        
        self.state.player_name = name
        self.state.logged_in = True
        self.state.is_guest = True
        self.state.token = None
        self.api = LudoAPIClient(BACKEND_URL, token=None)
        
        print(f"[OK] Playing as guest: {name}")
        print("  You can create or join lobbies without an account")

    def cmd_clear_guest(self, args: list[str]):
        """Clear saved guest session files."""
        if not SESSIONS_DIR.exists():
            print("[INFO] No guest sessions found")
            return
        
        if len(args) == 0:
            # Show available guest sessions
            sessions = list(SESSIONS_DIR.glob("*.json"))
            if not sessions:
                print("[INFO] No guest sessions saved")
                return
            
            print("Saved guest sessions:")
            for session_file in sessions:
                session_name = session_file.stem
                print(f"  - {session_name}")
            print()
            print("Usage: clear-guest <name>  - Clear specific guest session")
            print("       clear-guest --all   - Clear all guest sessions")
        elif args[0] == "--all":
            deleted = 0
            for session_file in SESSIONS_DIR.glob("*.json"):
                session_file.unlink()
                deleted += 1
            print(f"[OK] Cleared {deleted} guest session(s)")
        else:
            name = " ".join(args)
            session_path = get_session_path(name)
            if session_path.exists():
                session_path.unlink()
                print(f"[OK] Cleared guest session for '{name}'")
            else:
                print(f"[INFO] No guest session found for '{name}'")

    def cmd_login(self, args: list[str]):
        """Login with manual token entry."""
        # Check for --token flag first (for backward compatibility)
        token = None
        i = 0
        while i < len(args):
            if args[i] == "--token" and i + 1 < len(args):
                token = args[i + 1]
                i += 2
            else:
                i += 1

        if token:
            # Token provided via flag
            old_logged_in = self.state.logged_in
            
            # Delete old token to force fresh name extraction
            if TOKEN_PATH.exists():
                TOKEN_PATH.unlink()
            
            self.save_token(token)
            
            # Extract username from JWT claims
            player_name = extract_username_from_token(token)
            
            if self.state.logged_in:
                self.state.is_guest = False
                self.state.player_name = player_name
                print(f"[OK] Logged in successfully as '{player_name}'!")
            elif not old_logged_in:
                pass
            return

        # Interactive token entry
        print("\n" + "="*70)
        print("LUDO CLI - MANUAL LOGIN")
        print("="*70)
        print()
        print("To get your access token:")
        print()
        print("  Option 1: Quick Helper (Recommended)")
        print("    python login_helper.py")
        print("    -> Opens browser automatically")
        print()
        print("  Option 2: Manual Steps")
        print("    1. Open: http://192.168.64.131:5173")
        print("    2. Click 'Login' and authenticate")
        print("    3. Press F12 to open DevTools")
        print("    4. Go to: Application -> Cookies -> http://192.168.64.131:5173")
        print("    5. Copy the 'accessToken' value (starts with 'eyJ')")
        print()
        
        try:
            token = input("Paste your access token here: ").strip()
            
            if not token:
                print("\n[ERROR] No token provided")
                return
            
            if not token.startswith("eyJ"):
                print("\n[WARNING] Token doesn't look like a JWT (should start with 'eyJ')")
                confirm = input("Continue anyway? (y/n): ").strip().lower()
                if confirm != 'y':
                    print("\n[INFO] Login cancelled")
                    return
            
            # Delete old token to force fresh name extraction
            if TOKEN_PATH.exists():
                TOKEN_PATH.unlink()
            
            self.save_token(token)
            
            # Extract username from JWT claims
            player_name = extract_username_from_token(token)
            
            self.state.is_guest = False
            self.state.player_name = player_name
            print(f"\n[OK] Logged in successfully as '{player_name}'!")
            print("  Token will be cleared when you use 'logout' or 'quit'")
            
        except KeyboardInterrupt:
            print("\n\n[INFO] Login cancelled")
        except EOFError:
            print("\n[INFO] Login cancelled")

    def cmd_logout(self, args: list[str]):
        # Clear token file
        if TOKEN_PATH.exists():
            TOKEN_PATH.unlink()
        
        # Also clear guest session if it exists
        if self.state.player_name:
            guest_session = get_session_path(self.state.player_name)
            if guest_session.exists():
                guest_session.unlink()
                print("[INFO] Guest session cleared")
        
        self.clear_session()
        self._disconnect_websocket()
        self.state = SessionState()
        self.api = None
        print("[OK] Logged out - all session data cleared")

    def cmd_lobby(self, args: list[str]):
        if not self.state.logged_in:
            print("Not logged in. Use 'guest <name>' or 'login' first.")
            return

        if len(args) == 0:
            print("Usage: lobby <create|join|info>")
            return

        command = args[0].lower()

        if command == "create":
            self._lobby_create(args[1:])
        elif command == "join" and len(args) >= 2:
            self._lobby_join(args[1])
        elif command == "info":
            self._lobby_info()
        else:
            print("Usage: lobby <create|join <code>|info>")

    def _lobby_create(self, args: list[str] = None):
        """Create lobby with optional --level flag"""
        level = 0
        
        if args:
            i = 0
            while i < len(args):
                if args[i] == "--level" and i + 1 < len(args):
                    try:
                        level = int(args[i + 1])
                        if level < 0 or level > 4:
                            print("[ERROR] Level must be between 0 and 4")
                            return
                    except ValueError:
                        print("[ERROR] Level must be a number (0-4)")
                        return
                    i += 2
                else:
                    i += 1
        
        try:
            result = self.api.create_lobby(self.state.player_name or "Player", level)
            self.state.lobby_code = result.get("code")
            self.state.lobby_id = result.get("id")
            self.state.admin_id = result.get("hostId")
            self.state.host_player_name = self.state.player_name
            self.state.is_host = True
            self.save_session()
            print(f"[OK] Created lobby!")
            print(f"  +------------------------+")
            print(f"  |  LOBBY CODE: {self.state.lobby_code:<5}  |")
            print(f"  +------------------------+")
            print(f"  Share this code with other players")
            print(f"  Join command: lobby join {self.state.lobby_code}")
        except APIError as e:
            print(f"[ERROR] Failed to create lobby: {e}")

    def _lobby_join(self, code: str):
        try:
            result = self.api.join_lobby(code.upper(), self.state.player_name or "Player")
            self.state.lobby_code = code.upper()
            self.state.lobby_id = result.get("id")
            self.state.admin_id = result.get("hostId")
            players = result.get("players", [])
            player_list = ', '.join(p.get('name', 'Unknown') for p in players)
            game_id = result.get("gameId")
            
            print(f"[OK] Joined lobby!")
            print(f"  +------------------------+")
            print(f"  |  LOBBY CODE: {self.state.lobby_code:<5}  |")
            print(f"  +------------------------+")
            print(f"  Host: {result.get('hostName', 'Unknown')}")
            print(f"  Players: {player_list}")
            
            if game_id:
                print(f"  [INFO] Game already in progress!")
            else:
                print(f"  Waiting for host to start the game...")
            
            is_current_host = (self.state.player_name == result.get("hostName"))
            self.state.is_host = is_current_host
            self.state.host_player_name = result.get("hostName")
            
            game_id = result.get("gameId")
            if game_id:
                self.state.game_id = game_id
                try:
                    game_state = self.api.get_game(game_id)
                    self._update_game_state(game_state, save=True)
                    if not self.state.current_turn:
                        time.sleep(0.5)
                        game_state = self.api.get_game(game_id)
                        self._update_game_state(game_state, save=True)
                except Exception as e:
                    print(f"[ERROR] Failed to get game state: {e}")
                self._connect_websocket()
            else:
                print("[INFO] Monitoring lobby for game start...")
                self._start_turn_polling()
                
                lobby_info = self.api.get_lobby(code.upper())
                if lobby_info.get("gameId"):
                    self.state.game_id = lobby_info.get("gameId")
                    try:
                        game_state = self.api.get_game(self.state.game_id)
                        self._update_game_state(game_state, save=True)
                    except Exception as e:
                        print(f"[ERROR] Failed to get game state: {e}")
                    self._connect_websocket()
            
            self.save_session()
        except APIError as e:
            print(f"[ERROR] Failed to join lobby: {e}")

    def _lobby_info(self):
        if not self.state.lobby_code:
            print("Not in a lobby. Use 'lobby create' or 'lobby join <code>'")
            return

        try:
            result = self.api.get_lobby(self.state.lobby_code)
            players = result.get("players", [])
            print(f"Lobby: {self.state.lobby_code}")
            print(f"  Host: {result.get('hostName', 'Unknown')}")
            level = result.get('level', 0)
            level_names = {
                0: "Basic",
                1: "Random Events",
                2: "No Safe Spaces",
                3: "Friendly Fire",
                4: "Restricted Movement"
            }
            level_name = level_names.get(level, "Unknown")
            print(f"  Level: {level} ({level_name})")
            print(f"  Status: {result.get('status', 'WAITING')}")
            gameId = result.get("gameId")
            if gameId:
                print(f"  Game ID: {gameId}")
                self.state.game_id = gameId
                self.save_session()
            print(f"  Players ({len(players)}/4):")
            for p in players:
                name = p.get('name', 'Unknown')
                marker = "(You)" if name == self.state.player_name else ""
                host_marker = "[HOST]" if p.get("isHost") else ""
                
                if name.startswith("AI_"):
                    print(f"    - {name} (Bot) {marker} {host_marker}".strip())
                else:
                    print(f"    - {name} {marker} {host_marker}".strip())
            
            self._previous_players = players
        except APIError as e:
            print(f"[ERROR] Failed to get lobby info: {e}")

    def cmd_start(self, args: list[str]):
        if not self.state.lobby_id:
            print("Not in a lobby. Use 'lobby create' or 'lobby join' first.")
            return

        if not self.state.is_host:
            print("Only the host can start the game.")
            return

        # Refresh lobby state to get latest player count
        try:
            lobby = self.api.get_lobby(self.state.lobby_code)
            player_count = len(lobby.get("players", []))
            if player_count < 2:
                print(f"[ERROR] Need at least 2 players to start (currently {player_count})")
                print(f"  Waiting for more players to join...")
                print(f"  Share the lobby code: {self.state.lobby_code}")
                return
        except APIError as e:
            print(f"[ERROR] Could not check lobby status: {e}")
            return

        try:
            result = self.api.start_lobby(self.state.lobby_id, self.state.admin_id or "")
            self.state.game_id = result.get("id")
            print(f"[OK] Game started!")
            print(f"  Game ID: {self.state.game_id}")
            
            game_state = result
            self.state.current_turn = game_state.get("currentTurn")
            players = game_state.get("players", [])
            print(f"  Players: {', '.join(players)}")
            print(f"  First turn: {self.state.current_turn}")
            
            self._last_history_id = -1
            self._seen_event_ids = set()
            self._websocket_available = False
            self.save_session()
            self._connect_websocket()
            
            if self.state.current_turn == self.state.player_name:
                print(f"\n> Your turn! ({self.state.current_turn})")
        except APIError as e:
            error_msg = str(e)
            if "at least 2 players" in error_msg.lower():
                print(f"[ERROR] Need at least 2 players to start")
                print(f"  Run 'lobby info' to see who's joined")
            else:
                print(f"[ERROR] Failed to start game: {e}")

    def cmd_bot(self, args: list[str]):
        """Handle bot subcommands: add, player remove"""
        if not self.state.logged_in:
            print("Not logged in. Use 'guest <name>' or 'login' first.")
            return
        
        if not self.state.lobby_id:
            print("Not in a lobby. Use 'lobby create' or 'lobby join' first.")
            return
        
        if len(args) == 0:
            print("Usage: bot <add|player remove <name>>")
            print("  bot add              - Add AI bot to lobby")
            print("  player remove <name> - Remove player/bot (host only)")
            return
        
        subcommand = args[0].lower()
        
        if subcommand == "add":
            self._bot_add()
        elif subcommand == "player" and len(args) >= 3 and args[1].lower() == "remove":
            player_name = " ".join(args[2:])
            self._player_remove(player_name)
        else:
            print("Usage: bot <add|player remove <name>>")

    def _bot_add(self):
        """Add bot to current lobby (host only)"""
        if not self.state.player_name:
            print("[ERROR] Player name not found")
            return
        
        if not self.state.is_host:
            print("[ERROR] Only host can add bots")
            return
        
        try:
            result = self.api.add_bot(self.state.lobby_id, self.state.player_name)
            players = result.get("players", [])
            bot_player = None
            
            for p in players:
                name = p.get("name", "")
                if name.startswith("AI_"):
                    was_already_there = False
                    for prev in self._previous_players:
                        if prev.get("name") == name:
                            was_already_there = True
                            break
                    
                    if not was_already_there:
                        bot_player = p
                        break
            
            if bot_player:
                print(f"[OK] Bot added successfully!")
                print(f"  {bot_player['name']} (Bot) joined the lobby")
            else:
                print(f"[OK] Bot added successfully!")
            
            self._previous_players = players
            
        except APIError as e:
            error_msg = str(e)
            if "full" in error_msg.lower():
                print(f"[ERROR] Lobby is full (4 players max)")
            elif "host" in error_msg.lower():
                print(f"[ERROR] Only host can add bots")
            else:
                print(f"[ERROR] Failed to add bot: {error_msg}")

    def _player_remove(self, player_name: str):
        """Remove player/bot from lobby (confirmation required)"""
        if not self.state.is_host:
            print("[ERROR] Only host can remove players")
            return
        
        if not self.state.admin_id:
            print("[ERROR] Host ID not found. Try refreshing lobby info.")
            return
        
        confirm = input(f"Remove {player_name} from lobby? (y/n): ")
        if confirm.lower() != 'y':
            print("[INFO] Removal cancelled")
            return
        
        try:
            result = self.api.remove_player(
                self.state.lobby_id,
                player_name,
                self.state.admin_id
            )
            
            players = result.get("players", [])
            print(f"[OK] {player_name} removed from lobby")
            print(f"  Players remaining: {len(players)}/4")
            
            self._previous_players = players
            
        except APIError as e:
            error_msg = str(e)
            if "not found" in error_msg.lower():
                print(f"[ERROR] Player '{player_name}' not found in lobby")
            elif "host" in error_msg.lower():
                print(f"[ERROR] Only host can remove players")
            elif "started" in error_msg.lower() or "waiting" in error_msg.lower():
                print(f"[ERROR] Can only remove players while lobby is waiting")
            else:
                print(f"[ERROR] Failed to remove player: {error_msg}")

    def cmd_roll(self, args: list[str]):
        if self.state.lobby_code and not self.state.is_host and not self.state.game_id:
            self._refresh_lobby_status()
        
        if not self.state.game_id:
            print("No active game. Type 'status' to check game state.")
            return

        self._refresh_game_state()
        
        if not self.state.current_turn or self.state.current_turn != self.state.player_name:
            print(f"Not your turn. Current: {self.state.current_turn}")
            return
        
        if self.state.has_rolled:
            print("[USER ERROR] You already rolled this turn! Use 'move' or 'skip'.")
            return

        try:
            result = self.api.roll_dice(self.state.game_id, self.state.player_name or "Player")
            dice_value = result.get("diceValue")
            
            # Handle three consecutive sixes penalty
            if dice_value == 0:
                print(f"[PENALTY] Three consecutive sixes! Piece reset to base and turn lost.")
                self.state.dice_value = None
                self.state.has_rolled = False
            else:
                self.state.dice_value = dice_value
                self.state.has_rolled = True
            
            action_message = result.get("actionMessage")
            if action_message:
                print(action_message)
            elif dice_value != 0:
                print(f"Dice: {dice_value}")
            
            game_state = result.get("gameState")
            if game_state:
                self._update_game_state(game_state)
            self.save_session()
        except APIError as e:
            error_msg = str(e)
            if "not loaded in memory" in error_msg.lower() or "game not found" in error_msg.lower():
                print("[INFO] Game session lost. Attempting to restore...")
                self.cmd_restore([self.state.game_id])
                return
            elif "not this player's turn" in error_msg.lower():
                self._refresh_game_state()
                print(f"[USER ERROR] It's not your turn yet. Current: {self.state.current_turn}")
            elif "already rolled" in error_msg.lower():
                print("[USER ERROR] You already rolled this turn! Use 'move' or 'skip'.")
            else:
                print(f"[SYSTEM ERROR] Roll failed: {error_msg}")

    def cmd_move(self, args: list[str]):
        if self.state.lobby_code and not self.state.is_host and not self.state.game_id:
            self._refresh_lobby_status()
        
        if not self.state.game_id:
            print("No active game. Type 'status' to check game state.")
            return

        self._refresh_game_state()
        
        if not self.state.current_turn or self.state.current_turn != self.state.player_name:
            print(f"Not your turn. Current: {self.state.current_turn}")
            return

        if self.state.dice_value is None:
            print("Roll dice first. Use 'roll' command.")
            return

        if len(args) == 0:
            print("Usage: move <piece-id> (0-3)")
            return

        try:
            piece_id = int(args[0])
            if piece_id < 0 or piece_id > 3:
                print("Piece ID must be 0-3")
                return

            result = self.api.move_piece(
                self.state.game_id,
                self.state.player_name or "Player",
                piece_id,
                self.state.dice_value,
            )

            if result.get("valid"):
                # Check if capture occurred by inspecting delta
                delta = result.get("delta", {})
                captured_figure = delta.get("capturedFigure")
                
                if captured_figure:
                    # Capture occurred - construct and display capture message
                    captured_player = captured_figure.get("playerName", "unknown")
                    captured_piece_id = captured_figure.get("figureId", "?")
                    # Use movedFigure's destination tile (where capture occurred)
                    to_tile_id = delta.get("movedFigure", {}).get("toTileId", "")
                    tile_display = self._format_tile_for_display(to_tile_id)
                    print(f"{self.state.player_name} captured {captured_player}'s piece {captured_piece_id} on tile {tile_display}")
                else:
                    # No capture - show normal move message
                    action_message = result.get("actionMessage")
                    if action_message:
                        print(action_message)
                    else:
                        print(f"[OK] Moved piece {piece_id}")
                
                self.state.dice_value = None
                self.state.has_rolled = False
                
                snapshot = result.get("snapshot")
                if snapshot:
                    self._update_game_state(snapshot)
            else:
                reason = result.get('reason', 'Unknown reason')
                if reason == 'Unknown reason':
                    print(f"[USER ERROR] Invalid move: Could not determine specific reason")
                elif "MUST_ROLL_SIX_TO_EXIT_HOME" in reason:
                    print(f"[USER ERROR] Can't move: You need to roll a 6 to exit home base")
                elif "NOT_YOUR_TURN" in reason:
                    self._refresh_game_state()
                    print(f"[USER ERROR] It's not your turn. Current: {self.state.current_turn}")
                else:
                    print(f"[USER ERROR] Invalid move: {reason}")
        except ValueError:
            print("[USER ERROR] Invalid piece ID. Must be a number 0-3.")
        except APIError as e:
            error_msg = str(e)
            if "not loaded in memory" in error_msg.lower() or "game not found" in error_msg.lower():
                print("[INFO] Game session lost. Attempting to restore...")
                self.cmd_restore([self.state.game_id])
                return
            elif "not this player's turn" in error_msg.lower():
                self._refresh_game_state()
                print(f"[SYSTEM ERROR] The server says it's not your turn. Current: {self.state.current_turn}")
            else:
                print(f"[SYSTEM ERROR] Move failed: {error_msg}")

    def cmd_skip(self, args: list[str]):
        if not self.state.game_id:
            print("No active game.")
            return

        if not self.state.current_turn or self.state.current_turn != self.state.player_name:
            print(f"Not your turn. Current: {self.state.current_turn}")
            return

        try:
            result = self.api.skip_turn(self.state.game_id, self.state.player_name or "Player")
            
            action_message = result.get("actionMessage")
            if action_message:
                print(action_message)
            else:
                print("[OK] Turn skipped")
            
            self.state.dice_value = None
            self.state.has_rolled = False

            gameState = result.get("gameState")
            if not gameState:
                gameState = result
            self._update_game_state(gameState)
        except APIError as e:
            error_msg = str(e)
            if "not loaded in memory" in error_msg.lower() or "game not found" in error_msg.lower():
                print("[INFO] Game session lost. Attempting to restore...")
                self.cmd_restore([self.state.game_id])
                return
            elif "not this player's turn" in error_msg.lower():
                self._refresh_game_state()
                print(f"[USER ERROR] It's not your turn to skip. Current: {self.state.current_turn}")
            else:
                print(f"[SYSTEM ERROR] Skip failed: {error_msg}")

    def cmd_status(self, args: list[str]):
        if not self.state.game_id:
            print("No active game.")
            return

        try:
            self._refresh_game_state()
            result = self.api.get_game(self.state.game_id)
            self._print_state(result)
        except APIError as e:
            print(f"[ERROR] Failed to get status: {e}")

    def cmd_restore(self, args: list[str]):
        """Restore a game from database by ID or use current session game ID"""
        game_id = args[0] if args else self.state.game_id
        
        if not game_id:
            print("[ERROR] No game ID provided and no active game in session.")
            print("Usage: restore <game-id>")
            return
        
        try:
            print(f"[INFO] Attempting to restore game: {game_id}...")
            result = self.api.activate_game(game_id)
            
            self.state.game_id = game_id
            game_state = result.get("gameState")
            if game_state:
                self._update_game_state(game_state)
            
            print(f"[OK] Game restored successfully!")
            self._refresh_game_state()
            game = self.api.get_game(game_id)
            self._print_state(game)
        except APIError as e:
            error_msg = str(e)
            if "not found" in error_msg.lower():
                print(f"[ERROR] Game not found in database: {game_id}")
            else:
                print(f"[ERROR] Restore failed: {error_msg}")

    def _print_state(self, game: dict):
        level = game.get('level', 0)
        level_names = {
            0: "Basic",
            1: "Random Events",
            2: "No Safe Spaces",
            3: "Friendly Fire",
            4: "Restricted Movement"
        }
        level_name = level_names.get(level, "Unknown")
        print(f"Game: {game.get('id', 'N/A')} | Status: {game.get('status', 'UNKNOWN')} | Turn: {game.get('currentTurn', 'N/A')} | Level: {level} ({level_name})")

        players = game.get("players", [])
        pawn_positions = game.get("pawnPositions", {})
        pieces_on_board = set(game.get("piecesOnBoard", []))

        player_lines = []
        for player in players:
            pieces = []
            for j in range(4):
                key = f"{player}-{j}"
                pos = pawn_positions.get(key, 0)
                piece_status = self._describe_piece_position(pos, player, j, pieces_on_board)
                pieces.append(piece_status)
            marker = " (You)" if player == self.state.player_name else ""
            player_lines.append(f"{player}{marker}: {', '.join(pieces)}")

        if player_lines:
            print(f"Positions: {' | '.join(player_lines)}")

        if self.state.dice_value is not None:
            print(f"Last roll: {self.state.dice_value}")

    def _describe_piece_position(self, pos: int, player_name: str = None, piece_id: int = None, pieces_on_board: set = None) -> str:
        """
        Return position with status tag using piecesOnBoard from server.
        
        Position ranges (context-dependent):
        - BASE (0-3): Starting area slots
        - BOARD (0-51): Main track tiles (can be captured unless safe space)
        - SAFE SPACE: Protected board tiles at positions 0,8,13,21,26,34,39,47
        - HOME (0-5): Home column (safe from capture)
        - FINISHED: Piece reached goal
        
        Note: Same numeric range (0-51) is reused for BASE/BOARD/HOME, so context
        tags are essential for disambiguation.
        """

        piece_key = f"{player_name}-{piece_id}" if player_name is not None and piece_id is not None else None

        # Check if piece is on the main board (not in BASE/FINISH)
        if piece_key and pieces_on_board and piece_key in pieces_on_board:
            # Piece is on board - show BOARD/SAFE/HOME tags
            if pos <= 51:
                # Safe spaces are at indices where (pos % 13 === 0 || pos % 13 === 8)
                # This includes entry points (0, 13, 26, 39) and star tiles (8, 21, 34)
                is_safe = pos % 13 == 0 or pos % 13 == 8
                label = "SAFE SPACE" if is_safe else "BOARD"
                return f"{pos}({label})"
            elif 52 <= pos <= 998:
                return f"{pos}(HOME)"
            elif pos == 999:
                return "FINISHED"
            else:
                return str(pos)
        else:
            # Piece is in BASE or FINISH (not in piecesOnBoard)
            if pos <= 3:
                return f"{pos}(BASE)"
            elif pos == 999:
                return "FINISHED"
            elif 4 <= pos <= 51:
                is_safe = (pos % 13 == 0 or pos % 13 == 8)
                label = "SAFE SPACE" if is_safe else "BOARD"
                return f"{pos}({label})"
            elif 52 <= pos <= 998:
                return f"{pos}(HOME)"
            else:
                return str(pos)

    def cmd_history(self, args: list[str]):
        if not self.state.game_id:
            print("No active game.")
            return

        try:
            history = self.api.get_history(self.state.game_id)
            if not history:
                print("No moves yet.")
                return

            print(f"Move History ({len(history)} moves):")
            for i, move in enumerate(history[-10:], 1):
                ts = move.get("timestamp", "")[:19].replace("T", " ")
                player = move.get("playerId", "Unknown")
                event_type = move.get("eventType", "")
                
                if event_type == "PIECE_CAPTURED":
                    captured_player = move.get("capturedPlayerName", "?")
                    captured_piece = move.get("capturedPieceId", "?")
                    tile = move.get("tile", "?")
                    print(f"  {i}. [{ts}] {player}: captured {captured_player}'s piece {captured_piece} on {tile}")
                elif event_type == "DICE_ROLLED":
                    dice_value = move.get("diceValue", "?")
                    print(f"  {i}. [{ts}] {player}: rolled {dice_value}")
                else:
                    piece = move.get("pieceId", "?")
                    from_pos = move.get("from", "?")
                    to_pos = move.get("to", "?")
                    print(f"  {i}. [{ts}] {player}: piece {piece} {from_pos} -> {to_pos}")
        except APIError as e:
            print(f"[ERROR] Failed to get history: {e}")

    def cmd_text(self, args: list[str]):
        if not self.state.game_id:
            print("No active game.")
            return

        try:
            text_state = self.api.get_text_state(self.state.game_id)
            print(text_state)
        except APIError as e:
            print(f"[ERROR] Failed to get text state: {e}")

    def cmd_refresh(self, args: list[str]):
        if self.state.game_id:
            self._refresh_game_state()
            print("[OK] Game state refreshed")
            game = self.api.get_game(self.state.game_id)
            self._print_state(game)
        elif self.state.lobby_code:
            print("[INFO] Checking if game has started...")
            try:
                lobby = self.api.get_lobby(self.state.lobby_code)
                game_id = lobby.get("gameId")
                if game_id:
                    print(f"[OK] Game is active! Game ID: {game_id}")
                    self.state.game_id = game_id
                    game = self.api.get_game(game_id)
                    self._update_game_state(game, save=True)
                    self._connect_websocket()
                    self._print_state(game)
                else:
                    self._lobby_info()
                    print("\n[INFO] Game hasn't started yet. Waiting for host...")
            except APIError as e:
                self._lobby_info()
        else:
            print("Nothing to refresh")

    def _start_turn_polling(self):
        if self._polling_active:
            return
        
        self._polling_active = True
        self._poll_thread = threading.Thread(target=self._poll_for_turn_changes, daemon=True)
        self._poll_thread.start()
        print("[INFO] Turn monitoring enabled")

    def _stop_turn_polling(self):
        self._polling_active = False
        if self._poll_thread:
            self._poll_thread.join(timeout=2)

    def _poll_for_turn_changes(self):
        last_known_turn = self.state.current_turn
        last_pawn_positions = {}
        last_lobby_status = None
        consecutive_same_turn = 0
        poll_interval = 0.8
        
        while self._polling_active and (self.state.game_id or self.state.lobby_code):
            try:
                time.sleep(poll_interval)
                
                if not self.api:
                    break
                
                if self.state.lobby_code and not self.state.game_id:
                    lobby = self.api.get_lobby(self.state.lobby_code)
                    lobby_status = lobby.get("status")
                    game_id = lobby.get("gameId")
                    
                    if game_id and lobby_status == "STARTED":
                        print(f"\n[INFO] Game has started! Fetching game state...")
                        self.state.game_id = game_id
                        game = self.api.get_game(game_id)
                        self._update_game_state(game, save=True)
                        self._connect_websocket()
                        last_known_turn = self.state.current_turn
                        continue
                    
                    last_lobby_status = lobby_status
                    continue
                
                if not self.state.game_id:
                    continue
                
                game = self.api.get_game(self.state.game_id)
                current_turn = game.get("currentTurn")
                status = game.get("status")
                pawn_positions = game.get("pawnPositions", {})
                
                if status == "FINISHED":
                    winner = game.get("winner")
                    if winner:
                        print(f"\n[GAME OVER] Winner: {winner}!")
                    self._polling_active = False
                    break

                # Only check for new actions via polling when WebSocket is NOT connected
                # WebSocket handles real-time action events without polling
                if not self.state.websocket_connected:
                    self._check_for_new_actions()
                    consecutive_same_turn = 0
                    last_known_turn = current_turn
                    self.state.current_turn = current_turn
                    self.save_session()

                    # Notify about turn changes
                    # When WebSocket is disconnected: show all turn notifications via polling
                    # When WebSocket is connected: only show "YOUR TURN" notification (WebSocket shows other messages)
                    import time as time_module
                    current_time = time_module.time()
                    show_delay = 0.5
                    
                    should_notify = False
                    if not self.state.websocket_connected:
                        # WebSocket not connected - show all turn notifications
                        should_notify = True
                    elif current_turn == self.state.player_name:
                        # Turn changed to human player - must notify since backend doesn't send this event
                        should_notify = True
                    
                    if should_notify and current_time - self._last_turn_notification_time > show_delay:
                        self._last_turn_notification_time = current_time
                        if current_turn == self.state.player_name:
                            print(f"\n>>> YOUR TURN! <<<")
                        elif current_turn and str(current_turn).lower() != "none":
                            print(f"\n[{current_turn}'s turn]")
                else:
                    consecutive_same_turn += 1
                    if consecutive_same_turn >= 3:
                        consecutive_same_turn = 0
                    
                
                if pawn_positions != last_pawn_positions:
                    last_pawn_positions = pawn_positions.copy()
                        
            except Exception as e:
                pass

    def _check_for_new_actions(self):
        """Check move history for new bot actions (polling fallback when WebSocket unavailable)"""
        # Only use polling if WebSocket is not available
        if self.state.websocket_connected:
            return
        
        if not self.state.game_id or not self.api:
            return
            
        try:
            history = self.api.get_history(self.state.game_id)
            if not history or len(history) <= self._last_history_id:
                return

            for i in range(self._last_history_id + 1, len(history)):
                entry = history[i]
                player = entry.get("playerId", "")

                if player == self.state.player_name:
                    continue
                
                event_type = entry.get("eventType", "")
                
                # Use counter-based deduplication matching WebSocket handler
                if not hasattr(self, '_event_counters'):
                    self._event_counters = {}
                if not hasattr(self, '_seen_event_ids'):
                    self._seen_event_ids = set()
                
                player_key = f"{player}_{event_type}"
                if player_key not in self._event_counters:
                    self._event_counters[player_key] = 0
                
                # Generate current event key based on counter (before incrementing)
                current_counter = self._event_counters[player_key]
                event_id = f"{player}_{event_type}_{current_counter}"
                
                # If we've already seen this exact event, skip it
                if event_id in self._seen_event_ids:
                    continue
                
                # Mark as seen and increment counter for next event
                self._seen_event_ids.add(event_id)
                self._event_counters[player_key] += 1

                if event_type == "DICE_ROLLED":
                    dice_value = entry.get("diceValue")
                    print(f"{player} rolled {dice_value}")
                elif event_type == "PIECE_MOVED":
                    piece_id = entry.get("pieceId")
                    to_tile = entry.get("to", "")
                    from_tile = entry.get("from", "")
                    tile_display = self._format_tile_for_display(to_tile, from_tile)
                    print(f"{player} moved piece {piece_id} to tile {tile_display}")
                elif event_type == "PIECE_CAPTURED":
                    captured_player = entry.get("capturedPlayerName")
                    captured_piece = entry.get("capturedPieceId")
                    tile = entry.get("tile", "")
                    tile_display = self._format_tile_for_display(tile)
                    print(f"{player} captured {captured_player}'s piece {captured_piece} on tile {tile_display}")
                elif event_type == "TURN_SKIPPED":
                    print(f"{player} skipped turn")
            
            self._last_history_id = len(history)
        except Exception:
            pass

    def _format_tile_for_display(self, tile_id: str, from_tile_id: str = None, player_color: str = None) -> str:
        """Format tile ID for display (same logic as backend formatTileDisplay)"""
        if not tile_id:
            return "?"
        
        parts = tile_id.split("_")
        number = parts[-1]

        try:
            num = int(number)
        except ValueError:
            return tile_id

        if "_BASE_" in tile_id:
            return f"{num}(BASE)"
        elif "_COLUMN_" in tile_id:
            return f"{num}(HOME)"
        elif tile_id.endswith("_FINISH"):
            return f"{num}(FINISH)"
        elif tile_id.startswith("TRACK_"):
            is_safe = (num % 13 == 0 or num % 13 == 8)
            label = "SAFE SPACE" if is_safe else "BOARD"
            
            # Special case: exiting BASE onto own entry tile shows BOARD
            ENTRY_POINTS = {"Blue": 0, "Red": 13, "Green": 26, "Yellow": 39}
            if from_tile_id and "_BASE_" in from_tile_id and player_color:
                entry_tile = ENTRY_POINTS.get(player_color)
                if entry_tile is not None and num == entry_tile:
                    label = "BOARD"
            
            return f"{num}({label})"
        else:
            return str(num)

    def _schedule_turn_notification(self, player_name: str):
        """Schedule turn notification with delay to ensure action messages appear first"""
        import time as time_module

        if self._turn_notification_timer and self._turn_notification_timer.is_alive():
            self._turn_notification_timer.cancel()

        if not player_name or str(player_name).lower() == "none":
            return
        
        def notify():
            if self.state.current_turn == self.state.player_name:
                print(f"\n>>> YOUR TURN! <<<", flush=True)
            elif self.state.current_turn and str(self.state.current_turn).lower() != "none":
                print(f"\n[{self.state.current_turn}'s turn]", flush=True)
        
        delay = 0.1 if player_name == self.state.player_name else 0.3
        self._turn_notification_timer = threading.Timer(delay, notify)
        self._turn_notification_timer.start()

    def _on_game_state_update(self, state: Dict[str, Any]):
        current_turn = state.get("currentTurn")
        
        if current_turn != self.state.current_turn:
            self.state.current_turn = current_turn
            if self._turn_notification_timer and self._turn_notification_timer.is_alive():
                self._turn_notification_timer.cancel()
            self._schedule_turn_notification(current_turn)

    def _on_game_action(self, event: Dict[str, Any]):
        """Handle real-time action events from backend"""
        import time as time_module
        
        # Backend sends: {type: "DICE_ROLLED", gameId: "...", playerId: "...", ...}
        # NOT wrapped in {"event": "...", "data": {...}}
        action_type = event.get("type")
        player = event.get("playerId")
        
        if not action_type or not player:
            return

        if player == self.state.player_name:
            return
        
        # Use counter-based deduplication to prevent duplicate event messages
        # Key insight: increment counter ONLY after confirming this is a new event
        if not hasattr(self, '_event_counters'):
            self._event_counters = {}
        if not hasattr(self, '_seen_event_ids'):
            self._seen_event_ids = set()
        
        player_key = f"{player}_{action_type}"
        if player_key not in self._event_counters:
            self._event_counters[player_key] = 0
        
        # Generate current event key based on counter (before incrementing)
        current_counter = self._event_counters[player_key]
        event_key = f"{player}_{action_type}_{current_counter}"
        
        # If we've already seen this exact event, skip it
        if event_key in self._seen_event_ids:
            return
        
        # Mark as seen and increment counter for next event
        self._seen_event_ids.add(event_key)
        self._event_counters[player_key] += 1

        self._last_action_time = time_module.time()
        
        action_message = event.get("actionMessage")
        printed_message = False
        
        if action_message:
            print(action_message)
            printed_message = True
        elif action_type == "DICE_ROLLED":
            dice_value = event.get("diceValue")
            print(f"{player} rolled {dice_value}")
            printed_message = True
        elif action_type == "PIECE_MOVED":
            piece_id = event.get("pieceId")
            to_tile = event.get("to")
            from_tile = event.get("from")
            tile_display = self._format_tile_for_display(to_tile, from_tile, event.get("playerColor"))
            print(f"{player} moved piece {piece_id} to tile {tile_display}")
            printed_message = True
        elif action_type == "PIECE_CAPTURED":
            captured_player = event.get("capturedPlayerName")
            captured_piece = event.get("capturedPieceId")
            tile = event.get("tile")
            tile_display = self._format_tile_for_display(tile)
            capture_msg = f"{player} captured {captured_player}'s piece {captured_piece} on tile {tile_display}"
            print(capture_msg)
            printed_message = True
        elif action_type == "TURN_SKIPPED":
            print(f"{player} skipped turn")
            printed_message = True
        
        # State update will arrive shortly after action event via WebSocket
        # _on_game_state_update will handle turn notifications

    def _connect_websocket(self):
        if not self.state.game_id:
            return
        
        if self.state.websocket_connected:
            return
        
        started_any = False
        
        try:
            self.ws = SocketIOClient(BACKEND_URL)
            if self.ws.connect():
                self.state.websocket_connected = True
                self._websocket_available = True
                self.ws.set_state_callback(self._on_game_state_update)
                self.ws.set_event_callback(self._on_game_action)
                self.ws.join_game(self.state.game_id, self.state.player_name or "Player")
                
                print("[INFO] Real-time updates enabled via WebSocket")
                started_any = True
            else:
                print("[INFO] WebSocket connection failed - using polling fallback for bot actions")
                self._websocket_available = False
        except Exception as e:
            print(f"[INFO] WebSocket connection error: {e} - using polling fallback for bot actions")
            self._websocket_available = False

        print("[INFO] Polling mode enabled (checking for turn changes)")
        self._start_turn_polling()
        
        if self.state.current_turn and self.state.game_id:
            print(f"[INFO] Current turn: {self.state.current_turn}")

    def _disconnect_websocket(self):
        if self.ws:
            self.ws.disconnect()
        self._stop_turn_polling()
        self.state.websocket_connected = False

    def _cleanup_token(self):
        """Delete saved token file on exit."""
        if TOKEN_PATH.exists():
            TOKEN_PATH.unlink()
    
    def cmd_quit(self, args: list[str], clear_token: bool = True):
        self._disconnect_websocket()
        
        # Clear token on quit (ephemeral authentication)
        if clear_token:
            self._cleanup_token()
        
        if not self.state.lobby_code and not self.state.game_id:
            self.clear_session()
        else:
            self.save_session()
        
        if clear_token and TOKEN_PATH.exists() is False:
            print("[INFO] Session token cleared")
        
        print("Goodbye!")
        sys.exit(0)

    def run(self):
        print("Ludo CLI - Accessibility Interface")
        print("Use 'help' for available commands")
        print()
        
        # Show login hint
        print("Quick Start:")
        print("  guest <name>   - Play without login (no account needed)")
        print("  login          - Authenticate with Keycloak")
        print("  logout         - Clear session token and exit")
        print()
        print("Note: Tokens are cleared when you use 'logout' or 'quit'")
        print()

        loaded_token = self.load_token()
        if loaded_token:
            # Extract username from saved token
            player_name = extract_username_from_token(loaded_token)
            print(f"[INFO] Logged in as '{player_name}'")
            print("  Type 'logout' to clear token and logout")
        
        print()

        while True:
            try:
                line = self.print_status_with_hint()

                if not line:
                    continue

                parts = line.split()
                command = parts[0].lower()
                args = parts[1:]

                if command == "help":
                    self.cmd_help(args)
                    self.state.hint_shown = True
                elif command == "guest":
                    self.cmd_guest(args)
                    self.state.hint_shown = True
                elif command == "clear-guest" or command == "clearguest":
                    self.cmd_clear_guest(args)
                elif command == "login":
                    self.cmd_login(args)
                    self.state.hint_shown = True
                elif command == "logout":
                    self.cmd_logout(args)
                elif command == "lobby":
                    self.cmd_lobby(args)
                elif command == "bot":
                    self.cmd_bot(args)
                elif command == "start":
                    self.cmd_start(args)
                elif command == "roll":
                    self.cmd_roll(args)
                elif command == "move":
                    self.cmd_move(args)
                elif command == "skip":
                    self.cmd_skip(args)
                elif command == "status":
                    self.cmd_status(args)
                elif command == "text":
                    self.cmd_text(args)
                elif command == "history":
                    self.cmd_history(args)
                elif command == "refresh":
                    self.cmd_refresh(args)
                elif command == "quit" or command == "exit":
                    self.cmd_quit(args)
                else:
                    print(f"Unknown command: {command}. Type 'help' for commands.")
                    self.hint_shown = True

            except KeyboardInterrupt:
                print("\n[INFO] Session token cleared on exit")
                self._cleanup_token()
                print("Goodbye!")
                sys.exit(0)
            except EOFError:
                print()
                self.cmd_quit([], clear_token=True)


if __name__ == "__main__":
    cli = LudoCLI()
    cli.run()

