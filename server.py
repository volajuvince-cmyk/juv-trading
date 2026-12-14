"""Juv Trading - petit serveur local.

- Sert la plateforme sur http://localhost:<port>.
- Garde TOUTES les données dans le dossier du projet : donnees/store.json et donnees/captures/*.jpg
  (l'ordinateur et le téléphone voient donc le même journal).
- Copie de sauvegarde automatique chaque semaine dans sauvegardes/ (les 8 dernières sont gardées).
- Va chercher le calendrier économique public de Forex Factory (cache 30 min) : on ne fait que télécharger
  un fichier public, rien n'est envoyé.

Lancement :
  « Lancer Juv Trading.bat »                 -> cet ordinateur seulement (127.0.0.1)
  « Lancer Juv Trading (téléphone).bat »     -> aussi sur ton Wi-Fi, pour ouvrir la plateforme sur ton téléphone
"""
import base64
import datetime
import http.server
import json
import os
import re
import shutil
import socket
import sys
import threading
import time
import urllib.request


ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
PORT = int(ARGS[0]) if ARGS else 8777
LAN = "--reseau" in sys.argv
ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "donnees")
CAPS = os.path.join(DATA, "captures")
BACK = os.path.join(ROOT, "sauvegardes")
STORE = os.path.join(DATA, "store.json")
FEED = "https://nfs.faireconomy.media/ff_calendar_thisweek.json"
LOCK = threading.Lock()
ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
KEY_RE = re.compile(r"^[A-Za-z0-9_.-]{1,64}$")
_cache = {"at": 0.0, "data": None}

os.makedirs(CAPS, exist_ok=True)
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

    def do_GET(self):
        p = self.path.split("?")[0]
        # jamais servir les données brutes, le serveur ou les lanceurs comme de simples fichiers
        if p.startswith("/donnees") or p.startswith("/sauvegardes") or p.endswith((".py", ".bat", ".md")) or "/." in p:
            self.send_error(404)
            return
        if p == "/api/calendrier":
            data, at, err = get_calendar()
            self.send_json({"ok": data is not None, "fetched": at, "error": err, "events": data or []})
        elif p == "/api/store":
            with LOCK:
                self.send_json(load_store())
        elif p == "/api/info":
            self.send_json({"lan": LAN, "urls": lan_urls() if LAN else [], "backup": last_backup(), "dossier": DATA})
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

    def do_PUT(self):
        p = self.path.split("?")[0]
        try:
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
        p = self.path.split("?")[0]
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
    print("Tes données : " + DATA)
    print("Ferme cette fenêtre pour arrêter la plateforme.")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
