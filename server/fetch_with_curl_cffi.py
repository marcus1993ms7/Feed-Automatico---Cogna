import sys

try:
    from curl_cffi import requests
    
    def fetch(url):
        try:
            # Impersonate chrome110 mimicking Google Chrome TLS JA3 fingerprint and HTTP/2
            headers = {
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
                "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
                "Cache-Control": "no-cache",
                "Pragma": "no-cache"
            }
            response = requests.get(url, headers=headers, impersonate="chrome110", timeout=30)
            if response.status_code == 200:
                print(response.text)
                sys.exit(0)
            else:
                print(f"Error: HTTP {response.status_code}", file=sys.stderr)
                sys.exit(1)
        except Exception as e:
            fallback_urllib(url, f"curl_cffi error: {str(e)}")
            
except ImportError:
    # Fallback to standard urllib when curl_cffi is not installed
    def fetch(url):
        fallback_urllib(url, "curl_cffi not installed")


def fallback_urllib(url, original_reason):
    print(f"Warning: Falling back to urllib. Reason: {original_reason}", file=sys.stderr)
    import urllib.request
    import urllib.error
    
    try:
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
            "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
        }
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=20) as response:
            html = response.read().decode('utf-8', errors='ignore')
            print(html)
            sys.exit(0)
    except Exception as e:
        fallback_curl_shell(url, f"urllib error: {str(e)}")


def fallback_curl_shell(url, original_reason):
    print(f"Warning: Falling back to curl shell command. Reason: {original_reason}", file=sys.stderr)
    import subprocess
    try:
        result = subprocess.run(
            ["curl", "-s", "-L", "-A", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Safari/537.36", url],
            capture_output=True,
            text=True,
            timeout=20
        )
        if result.returncode == 0 and len(result.stdout) > 100:
            print(result.stdout)
            sys.exit(0)
        else:
            print(f"Exception: All fallbacks failed. curl exit code: {result.returncode}", file=sys.stderr)
            sys.exit(2)
    except Exception as curl_err:
        print(f"Exception: curl execution failed: {str(curl_err)}", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python3 fetch_with_curl_cffi.py <url>", file=sys.stderr)
        sys.exit(1)
    fetch(sys.argv[1])
