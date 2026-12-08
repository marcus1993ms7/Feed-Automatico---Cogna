
import urllib.request
import re

def get_count(url):
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
    }
    try:
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req) as response:
            html = response.read().decode('utf-8')
            # Look for total count in JSON blobs or text
            matches = re.findall(r'"total":(\d+)', html)
            if matches:
                return matches
            matches = re.findall(r'(\d+)\s+cursos', html, re.IGNORECASE)
            return matches
    except Exception as e:
        return [str(e)]

print("Anhanguera Pós:", get_count("https://www.anhanguera.com/cursos/pos-graduacao/"))
print("Unopar Pós:", get_count("https://www.unopar.com.br/cursos/pos-graduacao/"))
