"""Juv Trading - petit serveur local.

- Sert la plateforme sur http://localhost:<port>.
- Garde TOUTES les données dans le dossier du projet : donnees/store.json et donnees/captures/*.jpg
  (l'ordinateur et le téléphone voient donc le même journal).
- Range les vidéos d'étude dans donnees/etudes/ (elles ne sont pas dans la copie de sauvegarde).
- Copie de sauvegarde automatique chaque semaine dans sauvegardes/ (les 8 dernières sont gardées).
- Va chercher le calendrier économique public de Forex Factory (cache 30 min) : on ne fait que télécharger
  un fichier public, rien n'est envoyé.

Lancement :
  « Lancer Juv Trading.bat »                 -> cet ordinateur seulement (127.0.0.1)
  « Lancer Juv Trading (téléphone).bat »     -> aussi sur ton Wi-Fi, pour ouvrir la plateforme sur ton téléphone
                                                (un code est demandé une fois sur chaque appareil)
"""
import base64
import datetime
import hmac
import ipaddress
import http.server
import json
import os
import re
import secrets
import shutil
import socket
import sys
import threading
import time
import urllib.parse
import urllib.request


ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
PORT = int(ARGS[0]) if ARGS else 8777
LAN = "--reseau" in sys.argv
ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "donnees")
CAPS = os.path.join(DATA, "captures")
VIDS = os.path.join(DATA, "etudes")
BACK = os.path.join(ROOT, "sauvegardes")
STORE = os.path.join(DATA, "store.json")
ACCES = os.path.join(DATA, "acces.json")  # code du Wi-Fi ; supprimer ce fichier et relancer déconnecte tous les appareils
FEED = "https://nfs.faireconomy.media/ff_calendar_thisweek.json"
LOCK = threading.Lock()
ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
KEY_RE = re.compile(r"^[A-Za-z0-9_.-]{1,64}$")
VID_EXT = {"webm": "video/webm", "mp4": "video/mp4", "m4v": "video/mp4", "mov": "video/quicktime", "mkv": "video/x-matroska"}
CHUNK = 25 * 1024 * 1024
FREE_MIN = 2 * 1024 ** 3  # on garde toujours 2 Go libres sur le disque
_cache = {"at": 0.0, "data": None}

os.makedirs(CAPS, exist_ok=True)
os.makedirs(VIDS, exist_ok=True)
os.makedirs(BACK, exist_ok=True)


# ── données ──
def load_store():
    try:
        with open(STORE, "r", encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def save_store(d):
    tmp = STORE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False)
    os.replace(tmp, STORE)  # écriture atomique : jamais de fichier à moitié écrit


def weekly_backup():
    """Une copie par semaine (lundi), on garde les 8 dernières."""
    if not os.path.exists(STORE):
        return
    monday = datetime.date.today() - datetime.timedelta(days=datetime.date.today().weekday())
    dest = os.path.join(BACK, f"juv-sauvegarde-{monday.isoformat()}.json")
    if not os.path.exists(dest):
        shutil.copyfile(STORE, dest)
    files = sorted(f for f in os.listdir(BACK) if f.startswith("juv-sauvegarde-"))
    for old in files[:-8]:
        os.remove(os.path.join(BACK, old))


def last_backup():
    files = sorted(f for f in os.listdir(BACK) if f.startswith("juv-sauvegarde-"))
    return files[-1][15:25] if files else None


def img_path(i):
    return os.path.join(CAPS, i + ".jpg")


def read_img(i):
    with open(img_path(i), "rb") as f:
        return "data:image/jpeg;base64," + base64.b64encode(f.read()).decode("ascii")


# ── vidéos d'étude ──
def vid_path(i):
    for e in VID_EXT:
        p = os.path.join(VIDS, f"{i}.{e}")
        if os.path.exists(p):
            return p
    return None


def list_vids():
    return {f.rsplit(".", 1)[0]: os.path.getsize(os.path.join(VIDS, f)) for f in os.listdir(VIDS) if f.rsplit(".", 1)[-1] in VID_EXT}


def private_path(p):
    """Données, sauvegardes, serveur et lanceurs : jamais servis comme de simples fichiers, même écrits autrement."""
    parts = [x.strip(" .") for x in urllib.parse.unquote(p).lower().replace("\\", "/").split("/")]
    return any(x in ("donnees", "sauvegardes") or "~" in x or ":" in x or x.endswith((".py", ".bat", ".md")) for x in parts) or "/." in urllib.parse.unquote(p)


# ── accès depuis le Wi-Fi ──
def load_access():
    try:
        with open(ACCES, "r", encoding="utf-8") as f:
            d = json.load(f)
        if re.fullmatch(r"\d{6}", d["code"]) and len(d["jeton"]) >= 32:
            return d
    except (OSError, ValueError, KeyError, TypeError):
        pass
    d = {"code": f"{secrets.randbelow(10 ** 6):06d}", "jeton": secrets.token_urlsafe(32)}
    with open(ACCES, "w", encoding="utf-8") as f:
        json.dump(d, f)
    return d


ACCESS = load_access() if LAN else None
_essais = []  # heures des codes faux : 5 au plus en 10 minutes, tous appareils confondus


def local_host(h):
    """L'adresse demandée doit être localhost ou une adresse en chiffres : un site piégé qui pointe son nom vers ce PC est refusé."""
    h = (h or "").strip().lower()
    name = h[1:].split("]")[0] if h.startswith("[") else h.rsplit(":", 1)[0] if ":" in h else h
    if name == "localhost":
        return True
    try:
        ipaddress.ip_address(name)
        return True
    except ValueError:
        return False


CODE_PAGE = """<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Juv Trading</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#070708;color:#f4f4f5;font:16px system-ui,sans-serif}form{width:min(320px,86vw)}h1{font-size:24px;margin:0 0 8px}p{color:#b4b4bb;line-height:1.5}
input,button{box-sizing:border-box;width:100%;min-height:52px;border-radius:12px;font:inherit}input{background:#131316;border:1px solid #3a3a40;color:#fff;text-align:center;font-size:24px;letter-spacing:6px}button{margin-top:12px;border:0;background:#d81f30;color:#fff;font-weight:700}.e{color:#ff8a94}</style>
<form method="post" action="/acces"><h1>Juv Trading</h1><p><label for="c">Tape le code à 6 chiffres affiché dans la fenêtre du serveur, sur l'ordinateur.</label></p><!--msg--><input id="c" name="code" inputmode="numeric" autocomplete="off" maxlength="6" required autofocus><button>Entrer</button></form></html>"""


# ── calendrier ──
def get_calendar():
    now = time.time()
    if _cache["data"] is not None and now - _cache["at"] < 30 * 60:
        return _cache["data"], _cache["at"], None
    try:
        req = urllib.request.Request(FEED, headers={"User-Agent": "Mozilla/5.0 (JuvTrading local)"})
        with urllib.request.urlopen(req, timeout=15) as r:
            data = json.loads(r.read().decode("utf-8"))
        _cache.update(at=now, data=data)
        return data, now, None
    except Exception as e:
        return _cache["data"], _cache["at"], str(e)


def lan_urls():
    ips = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))  # aucune donnée envoyée : sert seulement à connaître l'adresse locale
        ips.add(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    return [f"http://{ip}:{PORT}" for ip in sorted(ips) if not ip.startswith("127.")]


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass

    def send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > 25 * 1024 * 1024:
            raise ValueError("trop gros")
        return self.rfile.read(n).decode("utf-8")

    def is_here(self):
        return ipaddress.ip_address(self.client_address[0]).is_loopback

    def code_page(self, code, msg=""):
        body = CODE_PAGE.replace("<!--msg-->", f'<p class="e" role="alert">{msg}</p>' if msg else "").encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def allowed(self, write=False):
        """Vrai si la demande peut continuer ; sinon la réponse est déjà partie."""
        host, org = self.headers.get("Host"), self.headers.get("Origin")
        if not local_host(host) or (write and org and org != "http://" + host) or self.headers.get("Sec-Fetch-Site") == "cross-site" and self.headers.get("Sec-Fetch-Mode") != "navigate":
            self.send_error(403)
            return False
        if self.is_here():
            return True
        p = self.path.split("?")[0]
        if p == "/manifest.json" or re.fullmatch(r"/icons/[a-z0-9-]+\.png", p):
            return True  # demandés sans cookie par le téléphone ; rien de personnel
        m = re.search(r"(?:^|;\s*)juvacces=([A-Za-z0-9_-]+)", self.headers.get("Cookie") or "")
        if ACCESS and m and hmac.compare_digest(m.group(1), ACCESS["jeton"]):
            return True
        if p == "/acces" and write:
            return True
        if p.startswith("/api/") or write:
            self.send_json({"ok": False, "error": "code demandé"}, 401)
        else:
            self.code_page(401)
        return False

    def do_HEAD(self):
        if not self.allowed():
            return
        if private_path(self.path.split("?")[0]):
            self.send_error(404)
            return
        super().do_HEAD()

    def do_POST(self):
        if not self.allowed(True):
            return
        n = int(self.headers.get("Content-Length") or 0)
        if self.path != "/acces" or not ACCESS or not 0 < n <= 200:
            self.send_error(404)
            return
        code = urllib.parse.parse_qs(self.rfile.read(n).decode("utf-8", "replace")).get("code", [""])[0].strip()
        with LOCK:
            now = time.time()
            _essais[:] = [t for t in _essais if now - t < 600]
            full = len(_essais) >= 5
            good = not full and hmac.compare_digest(code.encode("utf-8"), ACCESS["code"].encode("utf-8"))
            if not full and not good:
                _essais.append(now)
        if full:
            return self.code_page(429, "Trop d'essais. Attends 10 minutes.")
        if not good:
            return self.code_page(401, "Ce n'est pas le bon code.")
        self.send_response(303)
        self.send_header("Set-Cookie", f"juvacces={ACCESS['jeton']}; Path=/; Max-Age=15552000; HttpOnly; SameSite=Strict")
        self.send_header("Location", "/")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        if not self.allowed():
            return
        p = self.path.split("?")[0]
        # jamais servir les données brutes, le serveur ou les lanceurs comme de simples fichiers
        if private_path(p):
            self.send_error(404)
            return
        if p == "/api/calendrier":
            data, at, err = get_calendar()
            self.send_json({"ok": data is not None, "fetched": at, "error": err, "events": data or []})
        elif p == "/api/store":
            with LOCK:
                self.send_json(load_store())
        elif p == "/api/info":
            self.send_json({"lan": LAN, "urls": lan_urls() if LAN else [], "backup": last_backup(), "dossier": DATA, "code": ACCESS["code"] if ACCESS and self.is_here() else ""})
        elif p == "/api/videos":
            self.send_json({"ok": True, "videos": list_vids(), "libre": shutil.disk_usage(VIDS).free})
        elif p.startswith("/api/video/"):
            self.send_video(p[11:])
        elif p == "/api/img-all":
            out = {}
            for f in os.listdir(CAPS):
                if f.endswith(".jpg"):
                    out[f[:-4]] = read_img(f[:-4])
            self.send_json(out)
        elif p.startswith("/api/img/"):
            i = p[9:]
            if ID_RE.match(i) and os.path.exists(img_path(i)):
                body = read_img(i).encode("ascii")
                self.send_response(200)
                self.send_header("Content-Type", "text/plain")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            else:
                self.send_error(404)
        else:
            super().do_GET()

    def send_video(self, i):
        """Envoie la vidéo, ou seulement le morceau demandé (Range) : c'est ce qui permet d'avancer dedans."""
        path = vid_path(i) if ID_RE.match(i) else None
        if not path:
            return self.send_error(404)
        size = os.path.getsize(path)
        a, b, code = 0, size - 1, 200
        m = re.match(r"^bytes=(\d*)-(\d*)$", self.headers.get("Range") or "")
        if m and (m.group(1) or m.group(2)) and size:
            if m.group(1):
                a = int(m.group(1))
                b = min(size - 1, int(m.group(2))) if m.group(2) else size - 1
            else:
                a = max(0, size - int(m.group(2)))
            if a > b:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            code = 206
        self.send_response(code)
        self.send_header("Content-Type", VID_EXT[path.rsplit(".", 1)[-1]])
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(b - a + 1))
        if code == 206:
            self.send_header("Content-Range", f"bytes {a}-{b}/{size}")
        self.end_headers()
        try:
            with open(path, "rb") as f:
                f.seek(a)
                left = b - a + 1
                while left > 0:
                    d = f.read(min(262144, left))
                    if not d:
                        break
                    self.wfile.write(d)
                    left -= len(d)
        except ConnectionError:
            pass  # le lecteur a changé d'endroit dans la vidéo : normal

    def put_video(self, i):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        ext, at, n = q.get("ext", [""])[0], int(q.get("at", ["0"])[0]), int(self.headers.get("Content-Length") or 0)
        if not ID_RE.match(i) or ext not in VID_EXT or at < 0 or n <= 0 or n > CHUNK:
            return self.send_json({"ok": False, "error": "demande refusée"}, 400)
        raw = self.rfile.read(n)
        if len(raw) != n:
            return self.send_json({"ok": False, "error": "morceau incomplet"}, 400)
        if shutil.disk_usage(VIDS).free < FREE_MIN:
            return self.send_json({"ok": False, "error": "disque presque plein"}, 507)
        path = os.path.join(VIDS, f"{i}.{ext}")
        with LOCK:
            size = os.path.getsize(path) if os.path.exists(path) else 0
            if at > size:
                return self.send_json({"ok": False, "error": "il manque un morceau"}, 409)
            with open(path, "r+b" if size else "wb") as f:
                f.seek(at)
                f.write(raw)
                f.truncate()  # un morceau renvoyé remplace le précédent
        return self.send_json({"ok": True, "size": at + n})

    def do_PUT(self):
        if not self.allowed(True):
            return
        p = self.path.split("?")[0]
        try:
            if p.startswith("/api/video/"):
                return self.put_video(p[11:])
            if p.startswith("/api/store/"):
                k = p[11:]
                if not KEY_RE.match(k):
                    return self.send_json({"ok": False}, 400)
                val = json.loads(self.body())
                with LOCK:
                    d = load_store()
                    d[k] = val
                    save_store(d)
                    weekly_backup()
                return self.send_json({"ok": True})
            if p.startswith("/api/img/"):
                i = p[9:]
                txt = self.body()
                if not ID_RE.match(i) or "," not in txt:
                    return self.send_json({"ok": False}, 400)
                raw = base64.b64decode(txt.split(",", 1)[1])
                with open(img_path(i), "wb") as f:
                    f.write(raw)
                return self.send_json({"ok": True})
        except Exception as e:
            return self.send_json({"ok": False, "error": str(e)}, 400)
        self.send_error(404)

    def do_DELETE(self):
        if not self.allowed(True):
            return
        p = self.path.split("?")[0]
        if p.startswith("/api/video/"):
            path = vid_path(p[11:]) if ID_RE.match(p[11:]) else None
            try:
                if path:
                    os.remove(path)
            except OSError as e:
                return self.send_json({"ok": False, "error": str(e)}, 409)
            return self.send_json({"ok": True})
        if p.startswith("/api/img/"):
            i = p[9:]
            if ID_RE.match(i) and os.path.exists(img_path(i)):
                os.remove(img_path(i))
            return self.send_json({"ok": True})
        self.send_error(404)


if __name__ == "__main__":
    host = "0.0.0.0" if LAN else "127.0.0.1"
    try:
        srv = http.server.ThreadingHTTPServer((host, PORT), Handler)
    except OSError:
        print(f"Le port {PORT} est deja utilise : Juv Trading tourne sans doute deja dans une autre fenetre.")
        print("Ferme l'autre fenetre « Juv Trading - serveur », puis relance ce fichier.")
        sys.exit(1)
    print(f"Juv Trading tourne sur http://localhost:{PORT}")
    if LAN:
        for u in lan_urls():
            print(f"Sur ton téléphone (même Wi-Fi) : {u}")
        print(f"Code à taper une fois sur le téléphone : {ACCESS['code']}")
    print("Tes données : " + DATA)
    print("Ferme cette fenêtre pour arrêter la plateforme.")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
