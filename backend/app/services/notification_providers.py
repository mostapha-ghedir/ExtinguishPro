from abc import ABC, abstractmethod
from typing import Optional

try:
    import aiohttp
except ImportError:
    aiohttp = None

class BaseProvider(ABC):
    @abstractmethod
    async def send(self, to: str, message: str) -> dict:
        pass
    
    @abstractmethod
    async def validate(self) -> bool:
        pass

_session = None

async def get_session():
    global _session
    if aiohttp is None:
        raise RuntimeError("aiohttp is not installed")
    if _session is None or _session.closed:
        _session = aiohttp.ClientSession(
            timeout=aiohttp.ClientTimeout(total=30, connect=10, sock_read=20)
        )
    return _session

async def close_session():
    global _session
    if _session and not _session.closed:
        await _session.close()
    _session = None

class SMSGatewayProvider(BaseProvider):
    def __init__(self, server_url: str, username: str, password: str):
        self.server_url = server_url.rstrip('/')
        self.username = username
        self.password = password
    
    async def send(self, to: str, message: str) -> dict:
        if aiohttp is None:
            return {"success": False, "error": "aiohttp not installed"}
        try:
            session = await get_session()
            url = f"{self.server_url}/message"
            headers = {"Content-Type": "application/json"}
            payload = {
                "textMessage": {
                    "text": message
                },
                "phoneNumbers": [to]
            }
            async with session.post(
                url,
                json=payload,
                headers=headers,
                auth=aiohttp.BasicAuth(self.username, self.password)
            ) as resp:
                try:
                    result = await resp.json()
                except Exception:
                    result = {}
                if resp.status in (200, 201, 202):
                    state = result.get("state", "").lower()
                    recipient_states = [r.get("state", "").lower() for r in result.get("recipients", [])]
                    if state in ("sent", "delivered") or any(s in ("sent", "delivered") for s in recipient_states):
                        return {"success": True, "message_id": result.get("id"), "provider_response": result, "delivery_status": "delivered"}
                    elif state == "pending" or all(s == "pending" for s in recipient_states):
                        return {"success": True, "message_id": result.get("id"), "provider_response": result, "delivery_status": "pending", "awaiting_confirmation": True}
                    return {"success": True, "message_id": result.get("id"), "provider_response": result, "delivery_status": "unknown"}
                return {"success": False, "error": str(result)}
        except Exception as e:
            return {"success": False, "error": str(e)}
    
    async def check_delivery_status(self, message_id: str) -> dict:
        """Check delivery status of a sent message."""
        if aiohttp is None:
            return {"success": False, "error": "aiohttp not installed"}
        try:
            session = await get_session()
            url = f"{self.server_url}/messages/{message_id}"
            auth = aiohttp.BasicAuth(self.username, self.password)
            async with session.get(url, auth=auth) as resp:
                try:
                    result = await resp.json()
                except Exception:
                    result = {}
                if resp.status == 200:
                    return {"success": True, "data": result}
                return {"success": False, "error": str(result)}
        except Exception as e:
            return {"success": False, "error": str(e)}
    
    async def validate(self) -> bool:
        if aiohttp is None:
            return False
        try:
            session = await get_session()
            url = f"{self.server_url}/health"
            auth = aiohttp.BasicAuth(self.username, self.password)
            async with session.get(url, auth=auth) as resp:
                return resp.status == 200
        except:
            return False

class TelegramProvider(BaseProvider):
    def __init__(self, bot_token: str, chat_id: str):
        self.bot_token = bot_token
        self.chat_id = chat_id
        self.server_url = f"https://api.telegram.org/bot{bot_token}"
    
    async def send(self, to: str, message: str) -> dict:
        try:
            session = await get_session()
            url = f"{self.server_url}/sendMessage"
            payload = {"chat_id": self.chat_id or to, "text": message}
            async with session.post(url, json=payload) as resp:
                try:
                    result = await resp.json()
                except Exception:
                    result = {}
                if resp.status == 200 and result.get("ok"):
                    return {"success": True, "message_id": result.get("result", {}).get("message_id")}
                return {"success": False, "error": str(result)}
        except Exception as e:
            return {"success": False, "error": str(e)}
    
    async def validate(self) -> bool:
        try:
            session = await get_session()
            url = f"{self.server_url}/getMe"
            async with session.get(url) as resp:
                data = await resp.json()
                return resp.status == 200 and data.get("ok", False)
        except:
            return False

class WhatsAppProvider(BaseProvider):
    def __init__(self, api_key: str, phone_number: str, server_url: str = "https://api.whatsapp.com"):
        self.api_key = api_key
        self.phone_number = phone_number
        self.server_url = server_url.rstrip('/')
    
    async def send(self, to: str, message: str) -> dict:
        try:
            session = await get_session()
            url = f"{self.server_url}/v1/messages/send"
            headers = {"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"}
            payload = {"to": to, "message": message, "from": self.phone_number}
            async with session.post(url, json=payload, headers=headers) as resp:
                try:
                    result = await resp.json()
                except Exception:
                    result = {}
                if resp.status == 200 or resp.status == 201:
                    return {"success": True, "message_id": result}
                return {"success": False, "error": str(result)}
        except Exception as e:
            return {"success": False, "error": str(e)}
    
    async def validate(self) -> bool:
        return False

class TestProvider(BaseProvider):
    """Simulates SMS sending for testing without a real gateway."""
    def __init__(self, *args, **kwargs):
        pass
    
    async def send(self, to: str, message: str) -> dict:
        return {
            "success": True,
            "message_id": f"test_{hash(to + message)}",
            "delivery_status": "delivered",
            "provider_response": {
                "state": "sent",
                "recipients": [{"phoneNumber": to, "state": "sent"}]
            }
        }
    
    async def validate(self) -> bool:
        return True

def get_sms_provider_by_name(settings, provider_name):
    provider_map = {
        "sms_gateway": SMSGatewayProvider(
            server_url=settings.get("sms_gateway_url", "http://localhost:8080"),
            username=settings.get("sms_gateway_username", ""),
            password=settings.get("sms_gateway_password", "")
        ),
        "test": TestProvider()
    }
    return provider_map.get(provider_name, provider_map["sms_gateway"])

async def send_notification(provider_name: str, to: str, message: str, settings: dict) -> dict:
    """Route notification to sms_gateway provider."""
    provider = get_sms_provider_by_name(settings, provider_name or "sms_gateway")
    return await provider.send(to, message)

async def send_notification_with_confirmation(providers, to, message, settings):
    results = []
    success = False
    awaiting_confirmation = False
    for pname in providers:
        provider = get_sms_provider_by_name({**settings, "default_provider": pname}, pname)
        if provider:
            result = await provider.send(to, message)
            results.append({
                "provider": pname,
                "success": result["success"],
                "error": result.get("error"),
                "awaiting_confirmation": result.get("awaiting_confirmation", False)
            })
            if result.get("awaiting_confirmation"):
                awaiting_confirmation = True
            if result["success"]:
                success = True
    return {"success": success, "awaiting_confirmation": awaiting_confirmation, "results": results}
