import os
import sys

# Tests must never touch the production/cloud database.
os.environ["DATABASE_URL"] = "sqlite:///./test.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
