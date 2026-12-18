"""Local server for the IT equipment app: http://localhost:5180/
Sends no-cache headers so the browser always loads the latest index.html."""
import http.server
import os
import socketserver
import sys
import webbrowser

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5180
os.chdir(os.path.dirname(os.path.abspath(__file__)))


class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True


try:
    httpd = Server(("127.0.0.1", PORT), NoCache)
except OSError:
    print(f"Порт {PORT} занят. Закройте другое окно сервера или запустите: python serve.py 5190")
    input("Нажмите Enter...")
    sys.exit(1)

url = f"http://localhost:{PORT}/"
print(f"IT-оборудование: {url}")
print("Не закрывайте это окно, пока работаете с приложением.")
webbrowser.open(url)
httpd.serve_forever()
