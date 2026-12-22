from pathlib import Path
from localweb import serve
from orders import api

if __name__ == "__main__":
    serve(api, 18311, Path(__file__).resolve().parent)
