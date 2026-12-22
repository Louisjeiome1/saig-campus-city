"""Compatibility entry point for the original run.py --open launcher."""
import sys

if __name__ == "__main__":
    sys.dont_write_bytecode = True
    from app import main
    main(open_browser=True)
